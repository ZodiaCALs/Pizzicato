// Time zones. A phone knows its own clock, but what it knows about clocks in the rest
// of the world can be years old. So the server works those times out, and sends what
// the clock there shows: "2026-12-25T23:00".
import { t, type Day } from '../text/index.ts';
import { fmtMinutes, toInputValue, type DateInput } from './format.ts';
import type { ClockTime } from './types.ts';

// Older names that phones still use.
const RENAMED: Record<string, string> = {
  Calcutta: 'Kolkata',
  Katmandu: 'Kathmandu',
  Kiev: 'Kyiv',
  Rangoon: 'Yangon',
  Saigon: 'Ho Chi Minh',
};

// Finds what a city is called in the app's language. Without it, cities keep their English names.
type CityNames = (timezone: string) => string | null;
let cityNames: CityNames | null = null;
const found = new Map<string, string | null>();

// Android knows the names (language.ts asks it). It takes a moment to look one up, so each is asked for once.
export function nameCities(names: CityNames | null): void {
  cityNames = names;
  found.clear();
}

function translatedCity(timezone: string): string | null {
  if (!cityNames) return null;
  if (!found.has(timezone)) found.set(timezone, cityNames(timezone));
  return found.get(timezone) ?? null;
}

// "America/New_York" is "New York" for people.
export function zoneName(timezone: string): string {
  if (/^(Etc\/)?(UTC|UCT|GMT|Universal|Zulu|Greenwich)$/.test(timezone)) return 'UTC';
  const offset = /^Etc\/GMT([+-])(\d+)$/.exec(timezone);
  if (offset) return `GMT${offset[1] === '+' ? '-' : '+'}${offset[2]}`; // in these names, + means behind
  const city = timezone.slice(timezone.lastIndexOf('/') + 1);
  return translatedCity(timezone) ?? RENAMED[city] ?? city.replace(/_/g, ' ');
}

// "New York time", but only "UTC".
export function zoneTime(timezone: string): string {
  const name = zoneName(timezone);
  return /^(UTC|GMT)/.test(name) ? name : t.zones.time(name);
}

// Whether the clocks of two time zones show the same now. For this, what the phone knows is enough.
export function sameClock(a: string, b: string, now: Date = new Date()): boolean {
  if (a === b) return true;
  try {
    const [first, second] = [a, b].map((timeZone) =>
      new Intl.DateTimeFormat('en-US', { timeZone, day: 'numeric', hour: 'numeric', minute: 'numeric' }).format(now),
    );
    return first === second;
  } catch {
    return false;
  }
}

// What this phone's clock shows at a moment.
export function clockHere(value: DateInput): ClockTime {
  return toInputValue(value).replace(' ', 'T');
}

// A clock time belongs to no moment on this phone, so it is only ever read as UTC.
const read = (clock: ClockTime) => new Date(`${clock}:00Z`);
const day = (clock: ClockTime) => clock.slice(0, 10);
const time = (clock: ClockTime) => clock.slice(11, 16);

function dayOn(clock: ClockTime): Day {
  const d = read(clock);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth(), day: d.getUTCDate(), weekday: d.getUTCDay() };
}

function fmtClock(clock: ClockTime, now: Date): string {
  const there = dayOn(clock);
  return t.dates.dayAndTime(t.dates.day(there, there.year !== now.getFullYear()), time(clock));
}

// Like fmtRange(), for times on another clock.
export function fmtClockRange(from: ClockTime, until: ClockTime, now: Date = new Date()): string {
  return day(from) === day(until)
    ? `${fmtClock(from, now)}${t.dates.toTime}${time(until)}`
    : `${fmtClock(from, now)}${t.dates.toDay}${fmtClock(until, now)}`;
}

// The time on the other clock, with the weekday if it is another day there. Null if both show the same, or if nobody
// knows the other one.
export function otherTime(here: ClockTime, there: ClockTime | null): string | null {
  if (!there || here === there) return null;
  return day(here) === day(there) ? time(there) : t.dates.weekdayAndTime(dayOn(there).weekday, time(there));
}

// How far the other clock is from this one: "14 h behind you". Null if both show the same.
export function clockDifference(here: ClockTime, there: ClockTime): string | null {
  const minutes = (read(there).getTime() - read(here).getTime()) / 60000;
  if (!minutes) return null;
  const difference = fmtMinutes(Math.abs(minutes));
  return minutes < 0 ? t.zones.behind(difference) : t.zones.ahead(difference);
}

// The server only marks the times in its texts, with the moment, often the end, and another clock:
//   {time 1798209000 1798210800 2026-12-25T09:30}             where the meeting hours count
//   {time 1798209000 1798210800 2026-12-25T23:30 Asia/Tokyo}  in the place that is named
const MARK = /\{time (\d{1,11})(?: (\d{1,11}))?(?: (\d{4}-\d\d-\d\dT\d\d:\d\d)(?: ([\w/+-]+))?)?\}/g;

// Writes them on this phone's clock. Where the other clock shows another time, the text names this one,
// "Fri 25 Dec, 23:30, Tokyo time", or gives the time there, "Fri 25 Dec, 09:30 (23:30 in Tokyo)".
export function fillTimes(
  text: string,
  zone: string | null,
  clock: (ms: number) => ClockTime = clockHere,
  now: Date = new Date(),
): string {
  let named = false; // once is enough
  return text.replace(MARK, (_, from: string, until?: string, there?: ClockTime, place?: string) => {
    const here = clock(Number(from) * 1000);
    const written = until ? fmtClockRange(here, clock(Number(until) * 1000), now) : fmtClock(here, now);
    const other = there && otherTime(here, there);
    if (!other) return written;
    if (place) return t.zones.withOther(written, t.zones.timeIn(other, zoneName(place)));
    if (named || !zone) return written;
    named = true;
    return t.zones.named(written, zoneTime(zone));
  });
}
