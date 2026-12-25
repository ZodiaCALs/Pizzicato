import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { QueryClient } from '@tanstack/react-query';

import { packLists, refreshLists, rowInLists, unpackLists, type PackedList } from '../src/lib/cached.ts';
import { keys } from '../src/lib/keys.ts';

const client = () => new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, retry: false } } });
// Through JSON, as on the phone.
const stored = (lists: PackedList[]) => JSON.parse(JSON.stringify(lists)) as PackedList[];

describe('lists kept for the next start', () => {
  it('come back with their rows, marked as outdated', () => {
    const before = client();
    before.setQueryData(keys.rooms, [{ id: 'a', name: 'Studio' }]);
    before.setQueryData(keys.unread, 3);
    const after = client();
    unpackLists(after, stored(packLists(before)));
    assert.deepEqual(after.getQueryData(keys.rooms), [{ id: 'a', name: 'Studio' }]);
    assert.equal(after.getQueryData(keys.unread), 3);
    assert.equal(after.getQueryState(keys.rooms)?.dataUpdatedAt, 0);
  });

  it("include the owner's meetings and hours", () => {
    const before = client();
    before.setQueryData(keys.active('meeting'), [{ id: 'm' }]);
    before.setQueryData(keys.meetingSettings, { hours: [] });
    assert.deepEqual(packLists(before).map((list) => list.key), [keys.active('meeting'), keys.meetingSettings]);
  });

  it('never include the location, places, photos or single pages', () => {
    const before = client();
    before.setQueryData(keys.location, { status: 'ok', location: { label: 'Studio' } });
    before.setQueryData(keys.places, [{ id: 'p' }]);
    before.setQueryData(keys.photo('i', '2026', 'thumb'), 'file:///photo.jpg');
    before.setQueryData(keys.request('r'), { id: 'r' });
    before.setQueryData(keys.inbox('all'), [{ id: 'r' }]);
    before.setQueryData(keys.folder('f'), { folders: [], files: [] });
    assert.deepEqual(packLists(before), []);
  });

  it('include a list that could not be refreshed', async () => {
    const before = client();
    before.setQueryData(keys.items, [{ id: 'i' }], { updatedAt: 1 });
    await before.fetchQuery({ queryKey: keys.items, queryFn: () => Promise.reject(new Error('offline')) }).catch(() => undefined);
    assert.equal(before.getQueryState(keys.items)?.status, 'error');
    assert.deepEqual(packLists(before), [{ key: keys.items, data: [{ id: 'i' }] }]);
  });

  it('are loaded once more if they have changed behind another page', async () => {
    const c = client();
    let loads = 0;
    const queryFn = () => Promise.resolve([{ id: `r${(loads += 1)}` }]);
    await c.fetchQuery({ queryKey: keys.myRequests, queryFn });
    await c.fetchQuery({ queryKey: keys.request('r1'), queryFn });
    c.setQueryData(keys.rooms, ['from the last start']);
    assert.equal(await refreshLists(c), false);
    await c.invalidateQueries();
    assert.equal(await refreshLists(c), true);
    assert.deepEqual(packLists(c), [
      { key: keys.myRequests, data: [{ id: 'r3' }] },
      { key: keys.rooms, data: ['from the last start'] },
    ]);
    assert.equal(loads, 3);
    assert.equal(await refreshLists(c), false);
  });

  it('stay as they were if that does not work', async () => {
    const c = client();
    let online = true;
    const queryFn = () => (online ? Promise.resolve(['old']) : Promise.reject(new Error('offline')));
    await c.fetchQuery({ queryKey: keys.myRequests, queryFn });
    online = false;
    await c.invalidateQueries();
    assert.equal(await refreshLists(c), true);
    assert.deepEqual(packLists(c), [{ key: keys.myRequests, data: ['old'] }]);
  });

  it('do not replace what is already loaded', () => {
    const now = client();
    now.setQueryData(keys.rooms, ['new']);
    unpackLists(now, [{ key: keys.rooms, data: ['old'] }]);
    assert.deepEqual(now.getQueryData(keys.rooms), ['new']);
  });
});

describe('what depends on the requests', () => {
  it('is outdated once one of them changes, such as the free times for meetings', async () => {
    const c = client();
    const times = [keys.meetingTimes(30), keys.meetingCheck('r', 'from', 30), keys.conflicts('r', 'from', 'until')];
    for (const key of times) c.setQueryData(key, []);
    await c.invalidateQueries({ queryKey: keys.requests });
    assert.deepEqual(times.map((key) => c.getQueryState(key)?.isInvalidated), [true, true, true]);
  });
});

describe('a row that a list already has', () => {
  it('is the newest copy', () => {
    const c = client();
    c.setQueryData(keys.inbox('pending'), [{ id: 'r', status: 'pending' }], { updatedAt: 1000 });
    c.setQueryData(keys.inbox('all'), [{ id: 'r', status: 'approved' }], { updatedAt: 2000 });
    assert.deepEqual(rowInLists(c, keys.requests, 'r'), { row: { id: 'r', status: 'approved' }, at: 2000 });
  });

  it('counts as outdated when its list is', async () => {
    const c = client();
    c.setQueryData(keys.myRequests, [{ id: 'r' }]);
    await c.invalidateQueries({ queryKey: keys.requests });
    assert.equal(rowInLists(c, keys.requests, 'r')?.at, 0);
  });

  it('is not found in numbers, single rows or other lists', () => {
    const c = client();
    c.setQueryData(keys.availability('i', 'a', 'b'), 2);
    c.setQueryData(keys.item('i'), { id: 'i' });
    c.setQueryData(keys.rooms, [{ id: 'i' }]);
    assert.equal(rowInLists(c, keys.items, 'i'), null);
  });
});
