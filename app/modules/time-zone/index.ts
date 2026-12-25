import { requireOptionalNativeModule } from 'expo';

export interface TimeZoneModule {
  /** Where the phone is now, such as "America/New_York". */
  current(): string;
  /** How many minutes its clock is ahead of UTC at a moment. */
  offset(ms: number): number;
}

// Null where the app runs without its own Android code.
export default requireOptionalNativeModule<TimeZoneModule>('PizzicatoTimeZone');
