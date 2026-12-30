import { requireOptionalNativeModule } from 'expo';

export interface PhoneAddress {
  name: string | null;
  streetNumber: string | null;
  street: string | null;
  district: string | null;
  city: string | null;
  subregion: string | null;
  region: string | null;
  postalCode: string | null;
  country: string | null;
  countryCode: string | null; // such as "CN"
  latitude: number;
  longitude: number;
}

export interface PlaceLookupModule {
  /** Places with this name or address. Empty where the phone cannot look them up. */
  search(text: string, language: string): Promise<PhoneAddress[]>;
  /** What is at this position. */
  at(latitude: number, longitude: number, language: string): Promise<PhoneAddress[]>;
}

// Null where the app runs without its own Android code.
export default requireOptionalNativeModule<PlaceLookupModule>('PizzicatoPlaceLookup');
