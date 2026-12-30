// What a request means right now, for labels, colors and buttons.
import { t, type Texts } from '../text/index.ts';
import { fmtDateTime, fmtMinutes, fmtRange, toDate, type DateInput } from './format.ts';
import type { MeetingDetails, OwnerLocationResult, RequestChange, RequestRow, Side } from './types.ts';
import { clockHere, otherTime, zoneName } from './zones.ts';

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

export interface RequestState {
  label: string;
  tone: Tone;
  // Still needs attention or is in effect (not finished).
  active: boolean;
}

type RequestLike = Pick<
  RequestRow,
  'kind' | 'status' | 'waits_for' | 'completed_at' | 'room' | 'location' | 'rental' | 'meeting' | 'changes'
>;

function time(value: string | null | undefined): number {
  return value ? Date.parse(value) : NaN;
}

// What one side has suggested and the other one has not answered yet.
export const openChange = (r: Pick<RequestLike, 'changes'>): RequestChange | null => r.changes.find((c) => !c.answer) ?? null;

// When a meeting is, or for as long as it is not booked, the last time that somebody has suggested for it.
export function meetingTime(r: RequestLike): Pick<MeetingDetails, 'starts_at' | 'ends_at' | 'there'> | null {
  const change = r.status === 'pending' ? openChange(r) : null;
  return change?.starts_at ? { ...change, starts_at: change.starts_at } : r.meeting;
}

// now: in a screen, the time of useNow(), so that it goes with the time. side: who is looking at it.
export function requestState(r: RequestLike, now: DateInput, side: Side): RequestState {
  const { status } = t;
  const at = toDate(now).getTime();
  switch (r.status) {
    case 'pending':
      if (r.meeting && at >= time(meetingTime(r)?.starts_at)) return { label: status.notAnswered, tone: 'warning', active: true };
      if (r.waits_for === 'member') {
        return { label: side === 'member' ? status.yourAnswer : status.theirAnswer, tone: 'warning', active: true };
      }
      return { label: status.waiting, tone: 'warning', active: true };
    case 'rejected':
      return { label: status.declined, tone: 'danger', active: false };
    case 'cancelled':
      return { label: status.cancelled, tone: 'neutral', active: false };
  }
  const state = approvedState(r, at);
  // Something about it is still to be agreed on.
  if (!state.active || !openChange(r)) return state;
  return { label: r.kind === 'meeting' ? status.newTime : status.moreTime, tone: 'warning', active: true };
}

function approvedState(r: RequestLike, at: number): RequestState {
  const { status } = t;
  if (r.kind === 'room' && r.room) {
    if (r.completed_at) return { label: status.completed, tone: 'neutral', active: false };
    const from = time(r.room.unlock_from);
    const until = time(r.room.unlock_until);
    if (at < from) return { label: status.upcoming, tone: 'info', active: true };
    if (at < until) return { label: status.unlocked, tone: 'success', active: true };
    return { label: status.visitOver, tone: 'neutral', active: false };
  }
  if (r.kind === 'meeting' && r.meeting) {
    if (at < time(r.meeting.starts_at)) return { label: status.upcoming, tone: 'info', active: true };
    if (at < time(r.meeting.ends_at)) return { label: status.happening, tone: 'success', active: true };
    return { label: status.meetingOver, tone: 'neutral', active: false };
  }
  if (r.kind === 'location' && r.location) {
    if (r.location.revoked_at) return { label: status.sharingStopped, tone: 'neutral', active: false };
    if (at < time(r.location.access_until)) return { label: status.sharing, tone: 'success', active: true };
    return { label: status.sharingEnded, tone: 'neutral', active: false };
  }
  if (r.kind === 'rental' && r.rental) {
    if (r.rental.returned_at) return { label: status.returned, tone: 'neutral', active: false };
    if (r.rental.picked_up_at) {
      return at >= time(r.rental.return_at)
        ? { label: status.overdue, tone: 'danger', active: true }
        : { label: status.borrowed, tone: 'success', active: true };
    }
    return { label: status.toPickUp, tone: 'info', active: true };
  }
  return { label: status.approved, tone: 'success', active: true };
}

// How a member can take this back now, if at all. A visit that has begun is completed instead (canComplete).
export function cancelAction(r: RequestLike, now: DateInput): Texts['cancel']['request'] | null {
  const { cancel } = t;
  const at = toDate(now).getTime();
  if (r.status === 'pending') return cancel.request;
  if (r.status !== 'approved') return null;
  if (r.kind === 'room' && r.room && at < time(r.room.unlock_from)) return cancel.visit;
  if (r.kind === 'meeting' && r.meeting && at < time(r.meeting.ends_at)) return cancel.meeting;
  if (r.kind === 'rental' && r.rental && !r.rental.picked_up_at) return cancel.rental;
  if (r.kind === 'location' && r.location && at < time(r.location.access_until)) return cancel.location;
  return null;
}

// Whether this is something that goes on right now and can be over before its time, as in complete_request().
export function canComplete(r: RequestLike, now: DateInput): boolean {
  const at = toDate(now).getTime();
  if (r.status !== 'approved' || r.completed_at) return false;
  if (r.room) return at >= time(r.room.unlock_from) && at < time(r.room.unlock_until);
  if (r.rental) return !r.rental.returned_at && (r.rental.picked_up_at !== null || at >= time(r.rental.pickup_at));
  return false;
}

// Until when a visit or a rental lasts, if a member can still ask for more time, as in ask_for_more_time().
export function endToExtend(r: RequestLike, now: DateInput): string | null {
  if (r.status !== 'approved' || r.completed_at) return null;
  if (r.room) return toDate(now).getTime() < time(r.room.unlock_until) ? r.room.unlock_until : null;
  return r.rental && !r.rental.returned_at ? r.rental.return_at : null;
}

export function requestTitle(r: RequestLike): string {
  const { request, meetBy } = t;
  if (r.room) return r.room.room_name;
  if (r.meeting) return meetBy[r.meeting.meet_by].title;
  if (r.rental) return request.quantity(r.rental.quantity, r.rental.item_name);
  if (r.location) return request.locationFor(fmtMinutes(r.location.requested_minutes));
  return request.kinds[r.kind];
}

export function requestWhen(r: RequestLike, now: Date = new Date()): string | null {
  if (r.kind === 'room' && r.room) {
    return fmtRange(r.room.unlock_from ?? r.room.starts_at, r.room.unlock_until ?? r.room.ends_at, now);
  }
  const meeting = meetingTime(r);
  if (meeting) return fmtRange(meeting.starts_at, meeting.ends_at, now);
  if (r.kind === 'rental' && r.rental) return fmtRange(r.rental.pickup_at, r.rental.return_at, now);
  if (r.kind === 'location' && r.location?.access_until && r.status === 'approved') {
    return t.request.until(fmtDateTime(r.location.access_until, now));
  }
  return null;
}

// When a meeting starts on the other person's clock, if that shows another time: "23:00 in Tokyo".
export function requestElsewhere(r: RequestLike): string | null {
  const meeting = meetingTime(r);
  const other = meeting?.there && otherTime(clockHere(meeting.starts_at), meeting.there.starts_at);
  return other ? t.zones.timeIn(other, zoneName(meeting.there!.timezone)) : null;
}

// What a member may see of the owner's location at this moment. An answer kept
// from before counts as no access once its time is over.
export function accessNow(answer: OwnerLocationResult, now: number): OwnerLocationResult {
  const over = 'access_until' in answer && answer.access_until !== undefined && Date.parse(answer.access_until) <= now;
  return over ? { status: 'no_access', pending: false } : answer;
}
