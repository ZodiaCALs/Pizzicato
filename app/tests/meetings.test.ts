import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { daysText, findLink, findPhone, hoursElsewhere, hoursText, isAllDay, noticeText } from '../src/lib/meetings.ts';

describe('meeting hours', () => {
  it('names the days', () => {
    assert.equal(daysText([1, 2, 3, 4, 5]), 'Mon–Fri');
    assert.equal(daysText([6, 7]), 'Sat, Sun');
    assert.equal(daysText([5, 1, 3, 2]), 'Mon–Wed, Fri');
    assert.equal(daysText([1, 2, 3, 4, 5, 6, 7]), 'Every day');
    assert.equal(daysText([]), '');
  });

  it('reads hours that end at midnight or later', () => {
    assert.equal(hoursText({ starts: '09:00', ends: '17:00' }), '09:00–17:00');
    assert.equal(hoursText({ starts: '18:00', ends: '00:00' }), '18:00–24:00');
    assert.equal(hoursText({ starts: '22:00', ends: '02:00' }), '22:00–02:00 the next day');
    assert.equal(hoursText({ starts: '00:00', ends: '00:00' }), 'All day');
    assert.ok(!isAllDay({ starts: '00:00', ends: '08:00' }));
  });

  it('shows what they are on another clock', () => {
    const hours = { starts: '09:00', ends: '17:00' };
    assert.equal(hoursElsewhere(hours, 14 * 60), '23:00–07:00');
    assert.equal(hoursElsewhere(hours, -5 * 60), '04:00–12:00');
    assert.equal(hoursElsewhere(hours, 5 * 60 + 45), '14:45–22:45');
    assert.equal(hoursElsewhere({ starts: '18:00', ends: '20:00' }, 14 * 60), '08:00–10:00 the next day');
    assert.equal(hoursElsewhere({ starts: '08:00', ends: '10:00' }, -14 * 60), '18:00–20:00 the day before');
    // Midnight belongs to the day that begins.
    assert.equal(hoursElsewhere({ starts: '10:00', ends: '12:00' }, 14 * 60), '00:00–02:00 the next day');
    assert.equal(hoursElsewhere({ starts: '14:00', ends: '16:00' }, -14 * 60), '00:00–02:00');
  });

  it('names the notice', () => {
    assert.equal(noticeText(0), 'None');
    assert.equal(noticeText(120), '2 h');
    assert.equal(noticeText(1440), '1 day');
  });
});

describe('getting into a meeting', () => {
  it('finds the link in a text', () => {
    assert.equal(findLink('Join: https://meet.example.com/abc-def.'), 'https://meet.example.com/abc-def');
    assert.equal(findLink('meet.google.com/abc-defg-hij'), 'https://meet.google.com/abc-defg-hij');
    assert.equal(findLink('(https://zoom.us/j/123?pwd=a.b)'), 'https://zoom.us/j/123?pwd=a.b');
    assert.equal(findLink('See you at 10. Bring the score/notes'), null);
    assert.equal(findLink('javascript:alert(1)'), null);
    assert.equal(findLink(null), null);
  });

  it('finds the number in a text', () => {
    assert.equal(findPhone('+81 90-1234-5678'), 'tel:+819012345678');
    assert.equal(findPhone('Call (617) 555-0123, please'), 'tel:6175550123');
    assert.equal(findPhone('+49 (0)30 1234567'), 'tel:+49301234567'); // that 0 is only for calls within Germany
    assert.equal(findPhone('0049(0)30/1234567'), 'tel:0049301234567');
    assert.equal(findPhone('030/1234567'), 'tel:0301234567');
    assert.equal(findPhone('555 0123 / 555 0199'), 'tel:5550123');
    assert.equal(findPhone('4111 1111 1111 1111 11'), null); // too long for a number
    assert.equal(findPhone('Room 12'), null);
    assert.equal(findPhone(undefined), null);
  });
});
