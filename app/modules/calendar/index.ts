import { requireOptionalNativeModule } from 'expo';

export interface CalendarEvent {
  title: string;
  begins: number; // in milliseconds
  ends: number;
  place: string | null;
  notes: string | null;
}

export interface CalendarModule {
  /** Opens the phone's calendar with a new event filled in, for the person to save. False when the phone has none. */
  add(event: CalendarEvent): Promise<boolean>;
}

// Null where the app runs without its own Android code.
export default requireOptionalNativeModule<CalendarModule>('PizzicatoCalendar');
