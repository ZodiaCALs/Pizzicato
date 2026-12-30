// Puts a booked meeting into the phone's own calendar.
import calendar from '../../modules/calendar';
import { t } from '../text';

import type { RequestRow } from './types';

/** Opens the calendar app with everything filled in. False when the phone has none. Null where that is not possible. */
export const addToCalendar = calendar
  ? (r: RequestRow, name: string | null): Promise<boolean> => {
      const { starts_at, ends_at, meet_by, details } = r.meeting!;
      return calendar!.add({
        title: t.calendar.event(name),
        begins: Date.parse(starts_at),
        ends: Date.parse(ends_at),
        place: details,
        notes: [t.meetBy[meet_by].title, r.purpose, r.response].filter(Boolean).join('\n\n'),
      });
    }
  : null;
