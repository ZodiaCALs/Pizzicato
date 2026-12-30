import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  addMinutes,
  fmtAgo,
  fmtBytes,
  fmtDateTime,
  fmtDay,
  fmtDistance,
  fmtMinutes,
  fmtRange,
  fmtRangeAndLength,
  fmtTimeLeft,
  nextFullHour,
  overlaps,
  parseInputValue,
  toInputValue,
  unbroken,
} from '../src/lib/format.ts';

const now = new Date(2026, 11, 23, 10, 0); // Wed 23 Dec 2026, 10:00 local time

describe('dates', () => {
  it('shows the year only when it is not this year', () => {
    assert.equal(fmtDay(new Date(2026, 11, 24), now), 'Thu 24 Dec');
    assert.equal(fmtDay(new Date(2027, 0, 2), now), 'Sat 2 Jan 2027');
  });

  it('formats date and time', () => {
    assert.equal(fmtDateTime(new Date(2026, 11, 24, 9, 5), now), 'Thu 24 Dec, 09:05');
  });

  it('shortens a range within one day', () => {
    assert.equal(fmtRange(new Date(2026, 11, 24, 14, 0), new Date(2026, 11, 24, 16, 30), now), 'Thu 24 Dec, 14:00–16:30');
    assert.equal(
      fmtRange(new Date(2026, 11, 24, 22, 0), new Date(2026, 11, 25, 1, 0), now),
      'Thu 24 Dec, 22:00 – Fri 25 Dec, 01:00',
    );
  });

  it('gives each day of a range its own line, and says how long it is', () => {
    const [evening, year] = [new Date(2026, 11, 24, 23, 30), new Date().getFullYear() === 2026 ? '' : ' 2026'];
    assert.equal(fmtRangeAndLength(evening, addMinutes(evening, 25)), `Thu 24 Dec${year}, 23:30–23:55 (25\u00a0min)`);
    assert.equal(
      fmtRangeAndLength(evening, addMinutes(evening, 90)),
      `Thu 24 Dec${year}, 23:30 –\nFri 25 Dec${year}, 01:00 (1\u00a0h\u00a030\u00a0min)`,
    );
  });

  it('describes how long ago', () => {
    assert.equal(fmtAgo(addMinutes(now, -0.5), now), 'just now');
    assert.equal(fmtAgo(addMinutes(now, -5), now), '5 min ago');
    assert.equal(fmtAgo(addMinutes(now, -180), now), '3 h ago');
    assert.equal(fmtAgo(addMinutes(now, -1500), now), 'yesterday');
    assert.equal(fmtAgo(addMinutes(now, -3 * 1440), now), '3 days ago');
    assert.equal(fmtAgo(new Date(2026, 10, 1), now), 'Sun 1 Nov');
  });

  it('counts the time left', () => {
    assert.equal(fmtTimeLeft(addMinutes(now, 45), now), '45 min left');
    assert.equal(fmtTimeLeft(addMinutes(now, -1), now), 'ended');
  });

  it('picks the next full hour at least 10 minutes away', () => {
    assert.deepEqual(nextFullHour(new Date(2026, 11, 23, 10, 0)), new Date(2026, 11, 23, 11, 0));
    assert.deepEqual(nextFullHour(new Date(2026, 11, 23, 10, 55)), new Date(2026, 11, 23, 12, 0));
    assert.deepEqual(nextFullHour(new Date(2026, 11, 31, 23, 30)), new Date(2027, 0, 1, 0, 0));
  });

  it('reads and writes typed dates', () => {
    const d = new Date(2026, 11, 24, 14, 30);
    assert.equal(toInputValue(d), '2026-12-24 14:30');
    assert.deepEqual(parseInputValue('2026-12-24 14:30'), d);
    assert.deepEqual(parseInputValue(' 2026-12-24 '), new Date(2026, 11, 24, 0, 0));
    assert.equal(parseInputValue('2026-02-30 10:00'), null);
    assert.equal(parseInputValue('24/12/2026'), null);
    assert.equal(parseInputValue('2026-12-24 25:00'), null);
  });

  it('finds overlapping times', () => {
    const a = new Date(2026, 11, 24, 10);
    const b = new Date(2026, 11, 24, 12);
    assert.equal(overlaps(a, b, new Date(2026, 11, 24, 11), new Date(2026, 11, 24, 13)), true);
    assert.equal(overlaps(a, b, b, new Date(2026, 11, 24, 13)), false);
  });
});

describe('durations and sizes', () => {
  it('matches fmt_minutes() in the database', () => {
    assert.equal(fmtMinutes(5), '5 min');
    assert.equal(fmtMinutes(60), '1 h');
    assert.equal(fmtMinutes(90), '1 h 30 min');
    assert.equal(fmtMinutes(1440), '1 day');
    assert.equal(fmtMinutes(4320), '3 days');
    assert.equal(fmtMinutes(1500), '25 h');
  });

  it('formats sizes', () => {
    assert.equal(fmtBytes(500), '500 B');
    assert.equal(fmtBytes(1536), '1.5 KB');
    assert.equal(fmtBytes(1363149), '1.3 MB');
    assert.equal(fmtBytes(26214400), '25 MB');
  });
});

describe('words that stay together', () => {
  it('have no place where a line could end', () => {
    assert.equal(unbroken('1 h 30 min'), '1\u00a0h\u00a030\u00a0min');
    assert.equal(unbroken('45分'), '45\u2060分');
    assert.equal(unbroken('2 小时'), '2\u00a0小\u2060时');
    assert.equal(unbroken('1시간'), '1\u2060시\u2060간');
  });
});

describe('distances', () => {
  it('are as exact as people say them', () => {
    const written = [0, 4, 348, 994, 995, 1049, 2400, 9940, 9960, 120_300].map(fmtDistance);
    assert.deepEqual(written, ['10 m', '10 m', '350 m', '990 m', '1.0 km', '1.0 km', '2.4 km', '9.9 km', '10 km', '120 km']);
  });
});
