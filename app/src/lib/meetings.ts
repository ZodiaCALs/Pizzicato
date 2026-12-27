// Words and rules for meetings: how people meet, and the hours in which they can.
import { t } from '../text/index.ts';
import { fmtMinutes } from './format.ts';
import type { HoursBlock, MeetBy } from './types.ts';

export const MEETING_LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240, 480];
export const MEETING_LENGTH = 30; // to begin with

export const MEET_BY: MeetBy[] = ['in_person', 'phone', 'video'];

// How long before a meeting members must ask for it, in minutes.
export const NOTICES = [0, 60, 120, 240, 720, 1440, 2880, 10080];

export const noticeText = (minutes: number) => (minutes ? fmtMinutes(minutes) : t.meetings.noNotice);

// "Mon–Fri", "Mon, Wed" or "Every day".
export function daysText(weekdays: number[]): string {
  if (weekdays.length === 7) return t.dates.everyDay;
  const runs: number[][] = [];
  for (const day of [...weekdays].sort()) {
    const run = runs[runs.length - 1];
    if (run && run[run.length - 1] === day - 1) run.push(day);
    else runs.push([day]);
  }
  return t.kit.list(
    runs.flatMap((run) => {
      const names = run.map((day) => t.dates.weekdays[day - 1]);
      return names.length > 2 ? [t.dates.weekdayRange(names[0], names[names.length - 1])] : names;
    }),
  );
}

type Hours = Pick<HoursBlock, 'starts' | 'ends'>;

export const isAllDay = ({ starts, ends }: Hours) => starts === '00:00' && ends === '00:00';

// "09:00–17:00", "22:00–02:00 the next day" or "All day".
export function hoursText(hours: Hours): string {
  const { starts, ends } = hours;
  if (isAllDay(hours)) return t.dates.allDay;
  const range = `${starts}${t.dates.toTime}${ends === '00:00' ? '24:00' : ends}`;
  return ends === '00:00' || ends > starts ? range : t.dates.nextDay(range);
}

const minuteOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const timeOf = (minute: number) => {
  const m = ((minute % 1440) + 1440) % 1440;
  return [Math.floor(m / 60), m % 60].map((n) => String(n).padStart(2, '0')).join(':');
};

// The same hours on a clock that is some minutes ahead, or behind if negative.
export function hoursElsewhere({ starts, ends }: Hours, minutes: number): string {
  const from = minuteOf(starts) + minutes;
  const range = `${timeOf(from)}${t.dates.toTime}${timeOf(minuteOf(ends) + minutes)}`;
  if (from < 0) return t.dates.dayBefore(range);
  return from < 1440 ? range : t.dates.nextDay(range);
}

// The first link in a text. People often leave out the https:// in front.
export function findLink(text: string | null | undefined): string | null {
  const found = /\b(https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?\/[^\s<>"]*/i.exec(text ?? '');
  if (!found) return null;
  const link = found[0].replace(/[.,;:!?)\]]+$/, '');
  return found[1] ? link : `https://${link}`;
}

// The first phone number in a text, as a link that opens the phone app.
export function findPhone(text: string | null | undefined): string | null {
  // "030/1234567" is one number, "555 0123 / 555 0199" are two.
  const found = /\+?\d(?:[\d().-]|\s(?!\/)|\/(?!\s)){4,}\d/.exec(text ?? '');
  if (!found) return null;
  // The 0 of "+49 (0)30" is only for calls within the country.
  const number = found[0].replace(/^((?:\+|00)[\d\s]+)\(0\)/, '$1').replace(/[^\d+]/g, '');
  return number.length <= 17 ? `tel:${number}` : null; // no number in the world is longer
}
