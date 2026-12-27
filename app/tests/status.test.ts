import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { accessNow, cancelAction, requestElsewhere, requestState, requestTitle, requestWhen } from '../src/lib/status.ts';
import type { RequestRow } from '../src/lib/types.ts';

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
    cancelled_at: null,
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

describe('request state', () => {
  it('labels pending, declined and cancelled requests', () => {
    assert.equal(requestState(room('pending'), now).label, 'Waiting for approval');
    assert.equal(requestState(room('rejected'), now).active, false);
    assert.equal(requestState(room('cancelled'), now).label, 'Cancelled');
  });

  it('follows a room visit through time', () => {
    assert.equal(requestState(room('approved', [1, 3]), now).label, 'Approved · upcoming');
    assert.equal(requestState(room('approved', [-1, 1]), now).label, 'Unlocked now');
    const over = requestState(room('approved', [-3, -1]), now);
    assert.equal(over.label, 'Visit over');
    assert.equal(over.active, false);
  });

  it('follows a meeting through time', () => {
    assert.equal(requestState(meeting('approved', 2), now).label, 'Approved · upcoming');
    assert.equal(requestState(meeting('approved', 0), now).label, 'Happening now');
    const over = requestState(meeting('approved', -1), now); // it lasts an hour
    assert.equal(over.label, 'Meeting over');
    assert.equal(over.active, false);
  });

  it('says when a meeting was not answered in time', () => {
    assert.equal(requestState(meeting('pending', 2), now).label, 'Waiting for approval');
    const late = requestState(meeting('pending', 0), now);
    assert.equal(late.label, 'Not answered in time');
    assert.equal(late.active, true); // the owner can still choose another time
  });

  it('follows a rental from pickup to return', () => {
    assert.equal(requestState(rental(false, false, 24), now).label, 'Approved · to pick up');
    assert.equal(requestState(rental(true, false, 24), now).label, 'Borrowed');
    assert.equal(requestState(rental(true, false, -2), now).label, 'Overdue');
    assert.equal(requestState(rental(true, true, -2), now).label, 'Returned');
  });

  it('follows location access', () => {
    assert.equal(requestState(location('approved', 1), now).label, 'Sharing now');
    assert.equal(requestState(location('approved', -1), now).label, 'Sharing ended');
    assert.equal(requestState(location('approved', -0.5, true), now).label, 'Sharing stopped');
  });
});

describe('cancelling (same rules as cancel_request)', () => {
  it('allows withdrawing a pending request', () => {
    assert.equal(cancelAction(room('pending'), now)?.label, 'Withdraw Request');
  });

  it('allows cancelling an approved visit until it ends', () => {
    assert.equal(cancelAction(room('approved', [-1, 1]), now)?.label, 'Cancel Visit');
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

  it('is shown once if both clocks are the same, or the other one is not known', () => {
    assert.equal(requestElsewhere(meeting('approved', 4, '2026-12-23T09:00')), null);
    assert.equal(requestElsewhere(meeting('approved', 4)), null);
    assert.equal(requestElsewhere(room('pending')), null);
    // A list that an older version of the app has saved.
    const { meeting: _, ...old } = room('pending');
    assert.equal(requestElsewhere(old as RequestRow), null);
    assert.equal(requestState(old as RequestRow, now).label, 'Waiting for approval');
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
