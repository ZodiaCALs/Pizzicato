import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';

import {
  accessNow,
  canComplete,
  cancelAction,
  endToExtend,
  meetingTime,
  requestElsewhere,
  requestState,
  requestTitle,
  requestWhen,
} from '../src/lib/status.ts';
import type { RequestChange, RequestRow } from '../src/lib/types.ts';

const now = new Date('2026-12-23T10:00:00Z');
const at = (hours: number) => new Date(now.getTime() + hours * 3600000).toISOString();

function room(status: RequestRow['status'], unlock?: [number, number]): RequestRow {
  return {
    id: 'r1',
    kind: 'room',
    requester_id: 'u1',
    status,
    purpose: 'Practice',
    response: null,
    decided_at: null,
    waits_for: status === 'pending' ? 'owner' : null,
    cancelled_at: null,
    completed_at: null,
    completed_by: null,
    changes: [],
    created_at: at(-24),
    updated_at: at(-24),
    requester: null,
    room: {
      room_id: 'room1',
      room_name: 'Studio',
      starts_at: at(1),
      ends_at: at(3),
      visitor_count: 2,
      visitor_names: null,
      items_moved: [],
      unlock_from: unlock ? at(unlock[0]) : null,
      unlock_until: unlock ? at(unlock[1]) : null,
      booked_until: null,
    },
    meeting: null,
    location: null,
    rental: null,
  };
}

function meeting(status: RequestRow['status'], startsIn: number, clock?: string): RequestRow {
  return {
    ...room(status),
    kind: 'meeting',
    room: null,
    meeting: {
      starts_at: at(startsIn),
      ends_at: at(startsIn + 1),
      meet_by: 'video',
      details: null,
      asked_for: null,
      there: clock ? { name: 'Mei', timezone: 'Asia/Tokyo', starts_at: clock, ends_at: clock } : null,
    },
  };
}

function rental(picked: boolean, returned: boolean, returnIn: number): RequestRow {
  return {
    ...room('approved'),
    kind: 'rental',
    room: null,
    rental: {
      item_id: 'i1',
      item_name: 'Projector',
      quantity: 2,
      pickup_at: at(-48),
      return_at: at(returnIn),
      agreed_to_rules: true,
      picked_up_at: picked ? at(-47) : null,
      returned_at: returned ? at(-1) : null,
      return_note: null,
    },
  };
}

function location(status: RequestRow['status'], untilIn: number | null, revoked = false): RequestRow {
  return {
    ...room(status),
    kind: 'location',
    room: null,
    location: {
      requested_minutes: 120,
      access_from: untilIn === null ? null : at(-1),
      access_until: untilIn === null ? null : at(untilIn),
      revoked_at: revoked ? at(-0.5) : null,
    },
  };
}

// What one side would like to change: another time for a meeting, or another end.
function change(by_owner: boolean, startsIn: number | null, endsIn: number, more: Partial<RequestChange> = {}): RequestChange {
  return {
    id: 'c1',
    by_owner,
    starts_at: startsIn === null ? null : at(startsIn),
    ends_at: at(endsIn),
    instead_of: at(0),
    note: null,
    created_at: at(-2),
    answer: null,
    answer_note: null,
    agreed_until: null,
    there: startsIn === null ? null : { name: 'Mei', timezone: 'Asia/Tokyo', starts_at: '2026-12-24T03:00', ends_at: '2026-12-24T04:00' },
    ...more,
  };
}

const label = (r: RequestRow, side: 'owner' | 'member' = 'owner') => requestState(r, now, side).label;

describe('request state', () => {
  it('labels pending, declined and cancelled requests', () => {
    assert.equal(label(room('pending')), 'Waiting for approval');
    assert.equal(requestState(room('rejected'), now, 'owner').active, false);
    assert.equal(label(room('cancelled')), 'Cancelled');
  });

  it('follows a room visit through time', () => {
    assert.equal(label(room('approved', [1, 3])), 'Approved · upcoming');
    assert.equal(label(room('approved', [-1, 1])), 'Unlocked now');
    const over = requestState(room('approved', [-3, -1]), now, 'owner');
    assert.equal(over.label, 'Visit over');
    assert.equal(over.active, false);
  });

  it('follows a meeting through time', () => {
    assert.equal(label(meeting('approved', 2)), 'Approved · upcoming');
    assert.equal(label(meeting('approved', 0)), 'Happening now');
    const over = requestState(meeting('approved', -1), now, 'owner'); // it lasts an hour
    assert.equal(over.label, 'Meeting over');
    assert.equal(over.active, false);
  });

  it('says when a meeting was not answered in time', () => {
    assert.equal(label(meeting('pending', 2)), 'Waiting for approval');
    const late = requestState(meeting('pending', 0), now, 'owner');
    assert.equal(late.label, 'Not answered in time');
    assert.equal(late.active, true); // both can still suggest another time
  });

  it('says who has to answer when another time was suggested', () => {
    const suggested = { ...meeting('pending', 2), waits_for: 'member' as const, changes: [change(true, 5, 6)] };
    assert.equal(label(suggested), 'Waiting for the member');
    assert.equal(label(suggested, 'member'), 'Waiting for your answer');
    const back = { ...suggested, waits_for: 'owner' as const, changes: [change(true, 5, 6, { answer: 'replaced' }), change(false, 7, 8)] };
    assert.equal(label(back, 'member'), 'Waiting for approval');
    // The time that is on the table counts, not the one from before.
    assert.equal(label({ ...back, meeting: { ...back.meeting!, starts_at: at(-1) } }), 'Waiting for approval');
    assert.equal(label({ ...suggested, changes: [change(true, -1, 0)] }), 'Not answered in time');
  });

  it('says when something that is approved is still to be agreed on', () => {
    assert.equal(label({ ...meeting('approved', 2), changes: [change(true, 5, 6)] }), 'Another time suggested');
    assert.equal(label({ ...room('approved', [-1, 1]), changes: [change(false, null, 2)] }), 'More time requested');
    assert.equal(label({ ...room('approved', [-1, 1]), changes: [change(false, null, 2, { answer: 'declined' })] }), 'Unlocked now');
    assert.equal(label({ ...room('approved', [-3, -1]), changes: [change(false, null, 2)] }), 'Visit over');
  });

  it('knows a visit that was completed before its end', () => {
    const completed = requestState({ ...room('approved', [-1, 0]), completed_at: at(0) }, now, 'owner');
    assert.deepEqual([completed.label, completed.active], ['Completed', false]);
  });

  it('follows a rental from pickup to return', () => {
    assert.equal(label(rental(false, false, 24)), 'Approved · to pick up');
    assert.equal(label(rental(true, false, 24)), 'Borrowed');
    assert.equal(label(rental(true, false, -2)), 'Overdue');
    assert.equal(label(rental(true, true, -2)), 'Returned');
  });

  it('follows location access', () => {
    assert.equal(label(location('approved', 1)), 'Sharing now');
    assert.equal(label(location('approved', -1)), 'Sharing ended');
    assert.equal(label(location('approved', -0.5, true)), 'Sharing stopped');
  });
});

describe('cancelling (same rules as cancel_request)', () => {
  it('allows withdrawing a pending request', () => {
    assert.equal(cancelAction(room('pending'), now)?.label, 'Withdraw Request');
  });

  it('allows cancelling an approved visit until it begins', () => {
    assert.equal(cancelAction(room('approved', [1, 3]), now)?.label, 'Cancel Visit');
    assert.equal(cancelAction(room('approved', [-1, 1]), now), null); // it can be completed now
    assert.equal(cancelAction(room('approved', [-3, -1]), now), null);
  });

  it('allows cancelling an approved meeting until it ends', () => {
    assert.equal(cancelAction(meeting('approved', -0.5), now)?.label, 'Cancel Meeting');
    assert.equal(cancelAction(meeting('approved', -1), now), null);
  });

  it('allows cancelling a rental only before pickup', () => {
    assert.equal(cancelAction(rental(false, false, 24), now)?.label, 'Cancel Rental');
    assert.equal(cancelAction(rental(true, false, 24), now), null);
  });

  it('allows ending location access early', () => {
    assert.equal(cancelAction(location('approved', 1), now)?.label, 'Stop Viewing Location');
    assert.equal(cancelAction(location('approved', -1), now), null);
    assert.equal(cancelAction(location('rejected', null), now), null);
  });
});

describe('ending early and asking for more time (same rules as on the server)', () => {
  it('goes for a visit while the room is unlocked', () => {
    assert.equal(canComplete(room('approved', [1, 3]), now), false);
    assert.equal(canComplete(room('approved', [-1, 1]), now), true);
    assert.equal(canComplete(room('approved', [-3, -1]), now), false);
    assert.equal(canComplete({ ...room('approved', [-1, 1]), completed_at: at(-0.5) }, now), false);
    assert.equal(canComplete(room('pending'), now), false);
    assert.equal(endToExtend(room('approved', [1, 3]), now), at(3)); // also before it begins
    assert.equal(endToExtend(room('approved', [-3, -1]), now), null);
    assert.equal(endToExtend({ ...room('approved', [-1, 1]), completed_at: at(-0.5) }, now), null);
    assert.equal(endToExtend(room('pending'), now), null);
  });

  it('goes for an item until it is back, also when it is overdue', () => {
    for (const r of [rental(true, false, 24), rental(true, false, -2), rental(false, false, 24)]) {
      assert.equal(canComplete(r, now), true);
      assert.equal(endToExtend(r, now), r.rental!.return_at);
    }
    const later = rental(false, false, 24);
    assert.equal(canComplete({ ...later, rental: { ...later.rental!, pickup_at: at(1) } }, now), false); // nobody has it yet
    assert.equal(canComplete(rental(true, true, 24), now), false);
    assert.equal(endToExtend(rental(true, true, 24), now), null);
  });

  it('does not go for the others', () => {
    for (const r of [meeting('approved', -0.5), location('approved', 1)]) {
      assert.equal(canComplete(r, now), false);
      assert.equal(endToExtend(r, now), null);
    }
  });
});

describe('titles', () => {
  it('names each kind of request', () => {
    assert.equal(requestTitle(room('pending')), 'Studio');
    assert.equal(requestTitle(meeting('pending', 2)), 'Video Call');
    assert.equal(requestTitle(rental(false, false, 1)), '2 × Projector');
    assert.equal(requestTitle(location('pending', null)), 'Location for 2 h');
  });

  it('shows the unlock window once approved', () => {
    const approved = room('approved', [2, 4]);
    assert.equal(requestWhen(approved, now), requestWhen({ ...approved, room: { ...approved.room!, starts_at: approved.room!.unlock_from!, ends_at: approved.room!.unlock_until! } }, now));
    assert.equal(requestWhen(location('pending', null), now), null);
  });
});

describe('a meeting on two clocks', () => {
  const before = process.env.TZ;
  beforeEach(() => {
    process.env.TZ = 'America/New_York'; // it is 05:00 here now
  });
  afterEach(() => {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  });

  it('is shown on both', () => {
    const r = meeting('approved', 4, '2026-12-23T23:00');
    assert.equal(requestWhen(r, now), 'Wed 23 Dec, 09:00–10:00');
    assert.equal(requestElsewhere(r), '23:00 in Tokyo');
    assert.equal(requestElsewhere(meeting('approved', 8, '2026-12-24T03:00')), 'Thu 03:00 in Tokyo');
  });

  it('has the last time that somebody has suggested, until it is booked', () => {
    const suggested = { ...meeting('pending', 4, '2026-12-23T23:00'), changes: [change(true, 8, 9)] };
    assert.equal(meetingTime(suggested)?.starts_at, at(8));
    assert.equal(requestWhen(suggested, now), 'Wed 23 Dec, 13:00–14:00');
    assert.equal(requestElsewhere(suggested), 'Thu 03:00 in Tokyo');
    // A booked meeting stays where it is while something else is suggested.
    const booked = { ...suggested, status: 'approved' as const };
    assert.equal(requestWhen(booked, now), 'Wed 23 Dec, 09:00–10:00');
    assert.equal(requestElsewhere(booked), '23:00 in Tokyo');
  });

  it('is shown once if both clocks are the same, or the other one is not known', () => {
    assert.equal(requestElsewhere(meeting('approved', 4, '2026-12-23T09:00')), null);
    assert.equal(requestElsewhere(meeting('approved', 4)), null);
    assert.equal(requestElsewhere(room('pending')), null);
    const nowhere = meeting('approved', 4, '2026-12-23T23:00');
    Object.assign(nowhere.meeting!.there!, { timezone: null, starts_at: null, ends_at: null });
    assert.equal(requestElsewhere(nowhere), null);
    // A list that an older version of the app has saved.
    const { meeting: _, ...old } = room('pending');
    assert.equal(requestElsewhere(old as RequestRow), null);
    assert.equal(label(old as RequestRow), 'Waiting for approval');
  });
});

describe('access to the location', () => {
  const place = { label: 'Studio', address: null, latitude: null, longitude: null, note: null, updated_at: at(-1) };

  it('ends on time, even if the answer is older', () => {
    const answer = { status: 'ok', access_until: at(1), location: place } as const;
    assert.equal(accessNow(answer, now.getTime()), answer);
    assert.deepEqual(accessNow(answer, now.getTime() + 2 * 3600000), { status: 'no_access', pending: false });
  });

  it('leaves other answers alone', () => {
    const asked = { status: 'no_access', pending: true } as const;
    assert.equal(accessNow(asked, now.getTime()), asked);
    const own = { status: 'ok', location: place } as const; // the owner's own view
    assert.equal(accessNow(own, now.getTime()), own);
  });
});
