import assert from 'node:assert/strict';
import { beforeEach, describe, it, mock } from 'node:test';

import { bestReading } from '../src/lib/reading.ts';

type Reading = { coords: { accuracy: number | null }; from: string };
const LIMITS = { exact: 50, settle: 8000, end: 25_000 };

// A phone that finds its position. `tell` is what Android calls with a reading.
function phone(start: Promise<void> = Promise.resolve()) {
  const state = { tell: (_: Reading) => {}, watching: false, removed: 0 };
  const watch = async (take: (reading: Reading) => void) => {
    state.tell = take;
    state.watching = true;
    await start;
    return {
      remove: () => {
        state.watching = false;
        state.removed += 1;
      },
    };
  };
  return { state, watch };
}

const reading = (accuracy: number | null, from: string): Reading => ({ coords: { accuracy }, from });
const soon = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

describe('the position of the phone', () => {
  beforeEach(() => {
    mock.timers.reset();
    mock.timers.enable({ apis: ['setTimeout'] });
  });

  it('takes the first exact reading at once', async () => {
    const { state, watch } = phone();
    const found = bestReading(watch, LIMITS);
    await soon();
    state.tell(reading(1200, 'the mobile network'));
    state.tell(reading(18, 'Wi-Fi'));
    assert.equal((await found)?.from, 'Wi-Fi');
    assert.deepEqual([state.watching, state.removed], [false, 1]);
  });

  it('is content with the best rough one after a while', async () => {
    const { state, watch } = phone();
    const found = bestReading(watch, LIMITS);
    await soon();
    state.tell(reading(1200, 'the mobile network'));
    state.tell(reading(300, 'another mast'));
    state.tell(reading(2000, 'a mast far away'));
    mock.timers.tick(7999);
    assert.equal(state.watching, true);
    mock.timers.tick(1);
    assert.equal((await found)?.from, 'another mast');
    assert.equal(state.removed, 1);
  });

  it('takes whatever comes later than that', async () => {
    const { state, watch } = phone();
    const found = bestReading(watch, LIMITS);
    await soon();
    mock.timers.tick(12_000);
    state.tell(reading(null, 'GPS'));
    assert.equal((await found)?.from, 'GPS');
  });

  it('gives up in the end, and stops looking', async () => {
    const { state, watch } = phone();
    const found = bestReading(watch, LIMITS);
    await soon();
    mock.timers.tick(25_000);
    assert.equal(await found, null);
    assert.deepEqual([state.watching, state.removed], [false, 1]);
    state.tell(reading(5, 'too late'));
    assert.equal(state.removed, 1);
  });

  it('stops looking even when the answer came before the start was confirmed', async () => {
    let confirm = () => {};
    const { state, watch } = phone(new Promise((resolve) => (confirm = resolve)));
    const found = bestReading(watch, LIMITS);
    await soon();
    state.tell(reading(10, 'GPS'));
    assert.equal((await found)?.from, 'GPS');
    assert.equal(state.removed, 0);
    confirm();
    await soon();
    assert.deepEqual([state.watching, state.removed], [false, 1]);
  });

  it('passes on that the phone refuses', async () => {
    await assert.rejects(bestReading<Reading>(() => Promise.reject(new Error('refused')), LIMITS), /refused/);
  });
});
