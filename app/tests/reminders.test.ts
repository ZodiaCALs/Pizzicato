import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  difference,
  isReminder,
  leadsText,
  leadText,
  remindersFor,
  signature,
  toggled,
  type Planning,
  type Reminder,
} from '../src/lib/reminders-core.ts';
import type { RequestRow } from '../src/lib/types.ts';

const now = Date.parse('2026-12-23T10:00:00Z');
const inMinutes = (minutes: number) => new Date(now + minutes * 60_000).toISOString();

function meeting(id: string, startsIn: number, more: Partial<RequestRow> = {}): RequestRow {
  return {
    id,
    kind: 'meeting',
    requester_id: 'u1',
    status: 'approved',
    waits_for: null,
    purpose: null,
    response: null,
    decided_at: null,
    cancelled_at: null,
    completed_at: null,
    completed_by: null,
    created_at: inMinutes(-60),
    updated_at: inMinutes(-60),
    requester: { display_name: 'Mei', username: 'mei' },
    room: null,
    location: null,
    rental: null,
    meeting: {
      starts_at: inMinutes(startsIn),
      ends_at: inMinutes(startsIn + 30),
      meet_by: 'video',
      details: null,
      asked_for: null,
      there: { name: 'Olivia', timezone: 'America/New_York', starts_at: '2026-12-23T09:00', ends_at: '2026-12-23T09:30' },
    },
    changes: [],
    ...more,
  };
}

const planning = (leads: number[], more: Partial<Planning> = {}): Planning => ({
  role: 'member',
  now,
  leadsOf: () => leads,
  write: (name, from, until) => `${name} ${(from - now) / 60_000} ${(until - now) / 60_000}`,
  ...more,
});

describe('how long before', () => {
  it('is put into words', () => {
    assert.equal(leadText(0), 'At the start');
    assert.equal(leadText(90), '1 h 30 min before');
    assert.equal(leadsText([0, 15, 1440]), 'At the start, 15 min before, 1 day before');
    assert.equal(leadsText([]), 'None');
  });

  it('is switched on and off, and stays in order', () => {
    assert.deepEqual(toggled([15], 60), [15, 60]);
    assert.deepEqual(toggled([15, 60], 5), [5, 15, 60]);
    assert.deepEqual(toggled([5, 15, 60], 15), [5, 60]);
    assert.deepEqual(toggled([5], 5), []);
  });
});

describe('the reminders that a phone should have', () => {
  it('are there for each meeting that is booked, with the other person and the time', () => {
    const list = remindersFor([meeting('m1', 120), meeting('m2', 600)], planning([0, 15]));
    assert.deepEqual(
      list.map(({ id, at, title, body, requestId }) => [id, (at - now) / 60_000, title, body, requestId]),
      [
        ['meeting-reminder:m1:0', 120, 'Meeting now', 'Olivia 120 150', 'm1'],
        ['meeting-reminder:m1:15', 105, 'Meeting in 15 min', 'Olivia 120 150', 'm1'],
        ['meeting-reminder:m2:0', 600, 'Meeting now', 'Olivia 600 630', 'm2'],
        ['meeting-reminder:m2:15', 585, 'Meeting in 15 min', 'Olivia 600 630', 'm2'],
      ],
    );
    assert.ok(list.every(({ id }) => isReminder(id)));
    const [ofOwner] = remindersFor([meeting('m1', 120)], planning([5], { role: 'owner' }));
    assert.equal(ofOwner.body, 'Mei 120 150');
  });

  it('are not there for one that is not booked, or for a time that has passed', () => {
    const others = [meeting('m1', 120, { status: 'pending' }), meeting('m2', 120, { status: 'cancelled' }), meeting('m3', 120, { meeting: null })];
    assert.deepEqual(remindersFor(others, planning([15])), []);
    assert.deepEqual(
      remindersFor([meeting('m1', 10)], planning([0, 5, 10, 15, 60])).map(({ id }) => id),
      ['meeting-reminder:m1:0', 'meeting-reminder:m1:5'],
    );
  });

  it('can be other ones for a single meeting', () => {
    const leadsOf = (id: string) => (id === 'm2' ? [60] : []);
    assert.deepEqual(remindersFor([meeting('m1', 120), meeting('m2', 120)], planning([], { leadsOf })).map(({ id }) => id), ['meeting-reminder:m2:60']);
  });

  it('ring like an alarm clock when they are close, so that no phone puts them off', () => {
    const near = remindersFor([meeting('m1', 200)], planning([15, 30]));
    assert.deepEqual(near.map(({ isAlarm }) => isAlarm), [false, true]); // in 185 and in 170 minutes
  });
});

describe('what has to be done about them', () => {
  const planned = (list: Reminder[]) => new Map(list.map((r) => [r.id, signature(r)]));

  it('is nothing while everything is the same', () => {
    const list = remindersFor([meeting('m1', 120)], planning([5, 15]));
    assert.deepEqual(difference(list, planned(list), true), { remove: [], add: [] });
  });

  it('takes the place of one whose meeting was moved, and takes back one that is off', () => {
    const before = remindersFor([meeting('m1', 120), meeting('m2', 120)], planning([15]));
    const after = remindersFor([meeting('m1', 180)], planning([15, 60]));
    const { remove, add } = difference(after, planned(before), true);
    assert.deepEqual(remove, ['meeting-reminder:m2:15']);
    assert.deepEqual(add.map(({ id }) => id), ['meeting-reminder:m1:15', 'meeting-reminder:m1:60']);
  });

  it('plans it again when it is close by now, or in another language', () => {
    const [far] = remindersFor([meeting('m1', 300)], planning([15]));
    assert.deepEqual(difference([{ ...far, isAlarm: true }], planned([far]), true).add.length, 1);
    assert.deepEqual(difference([{ ...far, title: 'Reunión en 15 min' }], planned([far]), true).add.length, 1);
  });

  it('is everything after a start, because Android may have forgotten what the phone has noted', () => {
    const list = remindersFor([meeting('m1', 120)], planning([5, 15]));
    assert.deepEqual(difference(list, planned([...list, ...remindersFor([meeting('m2', 120)], planning([15]))]), false), {
      remove: ['meeting-reminder:m2:15'],
      add: list,
    });
  });
});
