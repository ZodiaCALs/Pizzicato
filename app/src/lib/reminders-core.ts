// Which reminders this phone should have planned for the meetings that are booked (see reminders.ts).
import { t } from '../text/index.ts';
import { fmtMinutes } from './format.ts';
import type { RequestRow, Role } from './types.ts';

/** How long before a meeting somebody can be reminded, in minutes. */
export const LEADS = [0, 5, 10, 15, 30, 60, 120, 1440];
export const USUAL_LEADS = [15]; // to begin with

const MARK = 'meeting-reminder:';
// While such an alarm is set, Android shows an alarm clock at the top of the screen. So only shortly before.
const ALARM_FROM = 3 * 3_600_000;

export interface Reminder {
  id: string; // stays the same when the meeting is moved
  at: number;
  title: string;
  body: string;
  /** Planned like an alarm clock, which no phone puts off to save its battery. */
  isAlarm: boolean;
  requestId: string;
}

export const isReminder = (id: string) => id.startsWith(MARK);

export const leadText = (minutes: number) => (minutes ? t.reminders.before(fmtMinutes(minutes)) : t.reminders.atStart);

/** "15 min before, 1 h before" */
export const leadsText = (leads: number[]) => (leads.length ? t.kit.list(leads.map(leadText)) : t.reminders.none);

/** Puts one in, or takes it out again. */
export function toggled(leads: number[], minutes: number): number[] {
  return leads.includes(minutes) ? leads.filter((m) => m !== minutes) : [...leads, minutes].sort((a, b) => a - b);
}

export interface Planning {
  role: Role;
  now: number;
  leadsOf: (requestId: string) => number[];
  /** With whom a meeting is, and when: in the language of the app, on the phone's clock. */
  write: (name: string | null, from: number, until: number) => string;
}

export function remindersFor(requests: RequestRow[], { role, now, leadsOf, write }: Planning): Reminder[] {
  return requests.flatMap((r) => {
    if (r.status !== 'approved' || !r.meeting) return [];
    const from = Date.parse(r.meeting.starts_at);
    const until = Date.parse(r.meeting.ends_at);
    const who = (role === 'owner' ? r.requester?.display_name : r.meeting.there?.name) ?? null;
    return leadsOf(r.id)
      .map((minutes) => ({ minutes, at: from - minutes * 60_000 }))
      .filter(({ at }) => at > now)
      .map(({ minutes, at }) => ({
        id: `${MARK}${r.id}:${minutes}`,
        at,
        title: minutes ? t.reminders.startsIn(fmtMinutes(minutes)) : t.reminders.startsNow,
        body: write(who, from, until),
        isAlarm: at - now < ALARM_FROM,
        requestId: r.id,
      }));
  });
}

/** Everything about a reminder that can change. */
export const signature = ({ at, title, body, isAlarm }: Reminder) => JSON.stringify([at, title, body, isAlarm]);

/** What to take back and what to plan. `noted`: the signatures of those that the phone has, according to its notes. */
export function difference(
  wanted: Reminder[],
  noted: Map<string, string>,
  isSure: boolean, // that Android has them as well
): { remove: string[]; add: Reminder[] } {
  const ids = new Set(wanted.map((r) => r.id));
  return {
    remove: [...noted.keys()].filter((id) => !ids.has(id)),
    // Planning one again takes the place of the one with the same id.
    add: isSure ? wanted.filter((r) => noted.get(r.id) !== signature(r)) : wanted,
  };
}
