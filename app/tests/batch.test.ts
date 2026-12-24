import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { batched } from '../src/lib/batch.ts';

describe('batched lookups', () => {
  it('sends lookups of the same moment as one request', async () => {
    const calls: string[][] = [];
    const get = batched(async (keys) => {
      calls.push(keys);
      return new Map(keys.filter((k) => k !== 'none').map((k) => [k, k.toUpperCase()]));
    });
    assert.deepEqual(await Promise.all([get('a'), get('b'), get('a'), get('none')]), ['A', 'B', 'A', null]);
    assert.deepEqual(calls, [['a', 'b', 'none']]);
    assert.equal(await get('c'), 'C');
    assert.equal(calls.length, 2);
  });

  it('splits long lists', async () => {
    const sizes: number[] = [];
    const get = batched(async (keys) => {
      sizes.push(keys.length);
      return new Map(keys.map((k) => [k, k]));
    }, 100);
    const all = await Promise.all(Array.from({ length: 230 }, (_, i) => get(String(i))));
    assert.equal(all[229], '229');
    assert.deepEqual(sizes, [100, 100, 30]);
  });

  it('passes on a failed request to everyone waiting, then starts afresh', async () => {
    let fail = true;
    const get = batched(async (keys) => {
      if (fail) throw new Error('offline');
      return new Map(keys.map((k) => [k, 1]));
    });
    const results = await Promise.allSettled([get('a'), get('b')]);
    assert.ok(results.every((r) => r.status === 'rejected'));
    fail = false;
    assert.equal(await get('a'), 1);
  });
});
