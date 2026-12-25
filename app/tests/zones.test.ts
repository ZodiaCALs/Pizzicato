import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import {
  clockDifference,
  clockHere,
  fillTimes,
  fmtClockRange,
  otherTime,
  sameClock,
  zoneName,
  zoneTime,
} from '../src/lib/zones.ts';

const before = process.env.TZ;
// What a phone in this place would show.
const inZone = (timezone: string) => {
  process.env.TZ = timezone;
};
afterEach(() => {
  if (before === undefined) delete process.env.TZ;
  else process.env.TZ = before;
});

const now = new Date('2026-12-23T10:00:00Z');

describe('names of time zones', () => {
  it('are the city, in its newest spelling', () => {
    assert.equal(zoneName('America/New_York'), 'New York');
    assert.equal(zoneName('America/Argentina/Buenos_Aires'), 'Buenos Aires');
    assert.equal(zoneName('Asia/Calcutta'), 'Kolkata');
    assert.equal(zoneTime('Asia/Tokyo'), 'Tokyo time');
  });

  it('are short for zones without a city', () => {
    assert.equal(zoneName('Etc/UTC'), 'UTC');
    assert.equal(zoneName('GMT'), 'UTC');
    assert.equal(zoneTime('UTC'), 'UTC');
    assert.equal(zoneName('Etc/GMT+5'), 'GMT-5'); // five hours behind, whatever the name says
    assert.equal(zoneTime('Etc/GMT-9'), 'GMT+9');
  });
});

describe('the clock of this phone', () => {
  it('follows the place it is in', () => {
    inZone('Asia/Tokyo');
    assert.equal(clockHere('2026-12-24T14:00:00Z'), '2026-12-24T23:00');
    inZone('America/New_York');
    assert.equal(clockHere('2026-12-24T14:00:00Z'), '2026-12-24T09:00');
    assert.equal(clockHere('2026-07-01T14:00:00Z'), '2026-07-01T10:00'); // daylight saving time
  });

  it('can show the same as in another zone', () => {
    assert.ok(sameClock('America/New_York', 'America/Toronto', now));
    assert.ok(!sameClock('America/New_York', 'Asia/Tokyo', now));
    assert.ok(!sameClock('Asia/Karachi', 'Asia/Kolkata', now)); // half an hour
    // A whole day apart, even though both say 10 o'clock.
    assert.ok(!sameClock('Pacific/Kiritimati', 'Pacific/Honolulu', now));
    // Phoenix has no daylight saving time.
    assert.ok(sameClock('America/Phoenix', 'America/Denver', now));
    assert.ok(!sameClock('America/Phoenix', 'America/Denver', new Date('2026-07-01T13:00:00Z')));
    assert.ok(!sameClock('Nowhere/Land', 'Asia/Tokyo', now));
  });
});

describe('the clock of the other person', () => {
  // Nothing here may depend on where this phone is, or on hours that its own clock skips.
  for (const zone of ['America/New_York', 'Asia/Tokyo', 'Asia/Kathmandu', 'Pacific/Kiritimati']) {
    it(`reads the same in ${zone}`, () => {
      inZone(zone);
      assert.equal(fmtClockRange('2026-12-24T23:00', '2026-12-24T23:30', now), 'Thu 24 Dec, 23:00–23:30');
      assert.equal(fmtClockRange('2026-12-24T23:30', '2026-12-25T00:15', now), 'Thu 24 Dec, 23:30 – Fri 25 Dec, 00:15');
      assert.equal(fmtClockRange('2027-03-14T02:30', '2027-03-14T03:00', now), 'Sun 14 Mar 2027, 02:30–03:00');
    });
  }

  it('is named with the weekday when it is another day there', () => {
    assert.equal(otherTime('2026-12-24T14:00', '2026-12-24T23:00'), '23:00');
    assert.equal(otherTime('2026-12-24T20:00', '2026-12-25T10:00'), 'Fri 10:00');
    assert.equal(otherTime('2026-12-24T09:00', '2026-12-24T09:00'), null);
  });

  it('is ahead or behind', () => {
    assert.equal(clockDifference('2026-12-24T23:00', '2026-12-24T09:00'), '14 h behind you');
    assert.equal(clockDifference('2026-12-24T09:00', '2026-12-24T23:00'), '14 h ahead of you');
    assert.equal(clockDifference('2026-12-24T09:00', '2026-12-24T19:45'), '10 h 45 min ahead of you');
    assert.equal(clockDifference('2026-12-24T09:00', '2026-12-24T09:00'), null);
  });
});

describe('the times in a text from the server', () => {
  const start = Date.parse('2026-12-24T14:00:00Z') / 1000;
  const end = start + 1800;
  const write = (text: string, zone: string) => {
    inZone(zone);
    return fillTimes(text, zone, undefined, now);
  };

  it('are written on the clock of this phone', () => {
    assert.equal(write(`It was {time ${start}}.`, 'Asia/Tokyo'), 'It was Thu 24 Dec, 23:00.');
    assert.equal(write(`(until {time ${start}})`, 'America/New_York'), '(until Thu 24 Dec, 09:00)');
    assert.equal(write(`Studio: {time ${start} ${end}}`, 'Europe/Berlin'), 'Studio: Thu 24 Dec, 15:00–15:30');
    assert.equal(write(`{time ${start} ${end + 36000}}`, 'Europe/Berlin'), 'Thu 24 Dec, 15:00 – Fri 25 Dec, 01:30');
  });

  it('say whose time it is where the meeting hours are on another clock, once', () => {
    const text = `{time ${start} ${end} 2026-12-24T09:00}. You asked for {time ${end} 2026-12-24T09:30}.`;
    assert.equal(write(text, 'Asia/Tokyo'), 'Thu 24 Dec, 23:00–23:30, Tokyo time. You asked for Thu 24 Dec, 23:30.');
    assert.equal(write(text, 'America/New_York'), 'Thu 24 Dec, 09:00–09:30. You asked for Thu 24 Dec, 09:30.');
    assert.equal(write(text, 'America/Toronto'), 'Thu 24 Dec, 09:00–09:30. You asked for Thu 24 Dec, 09:30.');
  });

  it('give the time in the place that is named', () => {
    const text = `Mei: {time ${start} ${end} 2026-12-24T23:00 Asia/Tokyo}`;
    assert.equal(write(text, 'America/New_York'), 'Mei: Thu 24 Dec, 09:00–09:30 (23:00 in Tokyo)');
    assert.equal(write(text, 'Asia/Seoul'), 'Mei: Thu 24 Dec, 23:00–23:30');
    assert.equal(
      write(`{time ${start} 2026-12-25T04:00 Pacific/Kiritimati}`, 'Pacific/Honolulu'),
      'Thu 24 Dec, 04:00 (Fri 04:00 in Kiritimati)',
    );
  });

  it('leave everything else as it is', () => {
    const typed = 'Bring {time} and {time soon}, $& and {time 12 13 14}.';
    assert.equal(write(typed, 'Asia/Tokyo'), typed);
    assert.equal(fillTimes('', null), '');
  });
});
