// What a request means right now, for labels, colors and buttons.
import { fmtDateTime, fmtMinutes, fmtRange, toDate, type DateInput } from './format.ts';
import { MEET_BY } from './meetings.ts';
import type { OwnerLocationResult, RequestRow } from './types.ts';
import { clockHere, otherTime, zoneName } from './zones.ts';

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

export interface RequestState {
  label: string;
  tone: Tone;
  // Still needs attention or is in effect (not finished).
  active: boolean;
}

type RequestLike = Pick<RequestRow, 'kind' | 'status' | 'room' | 'location' | 'rental' | 'meeting'>;

function time(value: string | null | undefined): number {
  return value ? Date.parse(value) : NaN;
}

// now: in a screen, the time of useNow(), so that it goes with the time.
export function requestState(r: RequestLike, now: DateInput): RequestState {
  const t = toDate(now).getTime();
  switch (r.status) {
    case 'pending':
      if (r.meeting && t >= time(r.meeting.starts_at)) return { label: 'Not answered in time', tone: 'warning', active: true };
      return { label: 'Waiting for approval', tone: 'warning', active: true };
    case 'rejected':
      return { label: 'Declined', tone: 'danger', active: false };
    case 'cancelled':
      return { label: 'Cancelled', tone: 'neutral', active: false };
  }
  if (r.kind === 'room' && r.room) {
    const from = time(r.room.unlock_from);
    const until = time(r.room.unlock_until);
    if (t < from) return { label: 'Approved · upcoming', tone: 'info', active: true };
    if (t < until) return { label: 'Unlocked now', tone: 'success', active: true };
    return { label: 'Visit over', tone: 'neutral', active: false };
  }
  if (r.kind === 'meeting' && r.meeting) {
    if (t < time(r.meeting.starts_at)) return { label: 'Approved · upcoming', tone: 'info', active: true };
    if (t < time(r.meeting.ends_at)) return { label: 'Happening now', tone: 'success', active: true };
    return { label: 'Meeting over', tone: 'neutral', active: false };
  }
  if (r.kind === 'location' && r.location) {
    if (r.location.revoked_at) return { label: 'Sharing stopped', tone: 'neutral', active: false };
    if (t < time(r.location.access_until)) return { label: 'Sharing now', tone: 'success', active: true };
    return { label: 'Sharing ended', tone: 'neutral', active: false };
  }
  if (r.kind === 'rental' && r.rental) {
    if (r.rental.returned_at) return { label: 'Returned', tone: 'neutral', active: false };
    if (r.rental.picked_up_at) {
      return t >= time(r.rental.return_at)
        ? { label: 'Overdue', tone: 'danger', active: true }
        : { label: 'Borrowed', tone: 'success', active: true };
    }
    return { label: 'Approved · to pick up', tone: 'info', active: true };
  }
  return { label: 'Approved', tone: 'success', active: true };
}

// Mirrors cancel_request() in the database.
export function cancelAction(r: RequestLike, now: DateInput): string | null {
  const t = toDate(now).getTime();
  if (r.status === 'pending') return 'Withdraw Request';
  if (r.status !== 'approved') return null;
  if (r.kind === 'room' && r.room && t < time(r.room.unlock_until)) return 'Cancel Visit';
  if (r.kind === 'meeting' && r.meeting && t < time(r.meeting.ends_at)) return 'Cancel Meeting';
  if (r.kind === 'rental' && r.rental && !r.rental.picked_up_at) return 'Cancel Rental';
  if (r.kind === 'location' && r.location && t < time(r.location.access_until)) return 'Stop Viewing Location';
  return null;
}

export function requestTitle(r: RequestLike): string {
  if (r.kind === 'room') return r.room?.room_name ?? 'Room';
  if (r.kind === 'meeting') return r.meeting ? MEET_BY[r.meeting.meet_by].title : 'Meeting';
  if (r.kind === 'rental') return r.rental ? `${r.rental.quantity} × ${r.rental.item_name}` : 'Rental';
  return r.location ? `Location for ${fmtMinutes(r.location.requested_minutes)}` : 'Location';
}

export function requestWhen(r: RequestLike, now: Date = new Date()): string | null {
  if (r.kind === 'room' && r.room) {
    return fmtRange(r.room.unlock_from ?? r.room.starts_at, r.room.unlock_until ?? r.room.ends_at, now);
  }
  if (r.kind === 'meeting' && r.meeting) return fmtRange(r.meeting.starts_at, r.meeting.ends_at, now);
  if (r.kind === 'rental' && r.rental) return fmtRange(r.rental.pickup_at, r.rental.return_at, now);
  if (r.kind === 'location' && r.location?.access_until && r.status === 'approved') {
    return `Until ${fmtDateTime(r.location.access_until, now)}`;
  }
  return null;
}

// When a meeting starts on the other person's clock, if that shows another time: "23:00 in Tokyo".
export function requestElsewhere({ meeting }: RequestLike): string | null {
  const other = meeting?.there && otherTime(clockHere(meeting.starts_at), meeting.there.starts_at);
  return other ? `${other} in ${zoneName(meeting.there!.timezone)}` : null;
}

export const KIND_LABEL: Record<RequestRow['kind'], string> = {
  room: 'Room',
  meeting: 'Meeting',
  rental: 'Rental',
  location: 'Location',
};

// What a member may see of the owner's location at this moment. An answer kept
// from before counts as no access once its time is over.
export function accessNow(answer: OwnerLocationResult, now: number): OwnerLocationResult {
  const over = 'access_until' in answer && answer.access_until !== undefined && Date.parse(answer.access_until) <= now;
  return over ? { status: 'no_access', pending: false } : answer;
}
