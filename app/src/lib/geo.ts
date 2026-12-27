// Filling in the location you share from the phone's GPS or an address.
// The phone is asked for its position only when you tap the button.
import * as Location from 'expo-location';

import { t } from '@/text';

import { AppError } from './errors';
import { formatAddress, placeLabel, roundCoordinate } from './places.ts';
import { bestReading } from './reading.ts';
import type { Place } from './types';

const LIMITS = { exact: 50, settle: 8000, end: 25_000 };

async function readPosition(exact: number): Promise<Location.LocationObject> {
  if (!(await Location.hasServicesEnabledAsync())) {
    await Location.enableNetworkProviderAsync().catch(() => undefined); // Android offers to turn it on
    if (!(await Location.hasServicesEnabledAsync())) {
      throw new AppError('location_off', t.setLocation.turnedOff);
    }
  }
  // GPS, Wi-Fi and mobile networks together: any one of them will do. Nothing
  // asks to turn on Google's more accurate location where it is off.
  const position = await bestReading<Location.LocationObject>(
    (take) =>
      Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, timeInterval: 1000, distanceInterval: 0, mayShowUserSettingsDialog: false },
        take,
      ),
    { ...LIMITS, exact },
  ).catch(() => null);
  if (!position) {
    throw new AppError('location_unavailable', t.setLocation.positionNotFound);
  }
  return position;
}

// Android's address lookup has no time limit of its own.
async function lookup<T>(work: Promise<T>): Promise<T> {
  return Promise.race([
    work,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('The address lookup did not answer.')), 10_000)),
  ]);
}

export async function currentPlace(): Promise<Place> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) {
    throw new AppError('location_permission', t.setLocation.notPermitted);
  }
  // Who allows only the approximate location gets one good to a few kilometers.
  const position = await readPosition(permission.android?.accuracy === 'coarse' ? Infinity : LIMITS.exact);
  const latitude = roundCoordinate(position.coords.latitude);
  const longitude = roundCoordinate(position.coords.longitude);
  try {
    const [address] = await lookup(Location.reverseGeocodeAsync({ latitude, longitude }));
    if (address) return { label: placeLabel(address), address: formatAddress(address), latitude, longitude };
  } catch {
    // No address lookup available: keep the coordinates.
  }
  return { label: t.setLocation.currentPosition, address: null, latitude, longitude };
}

export async function findCoordinates(address: string): Promise<{ latitude: number; longitude: number }> {
  let results: Location.LocationGeocodedLocation[] = [];
  try {
    results = await lookup(Location.geocodeAsync(address));
  } catch {
    throw new AppError('geocode_unavailable', t.setLocation.noLookup);
  }
  if (!results.length) throw new AppError('not_found', t.setLocation.addressNotFound);
  return { latitude: roundCoordinate(results[0].latitude), longitude: roundCoordinate(results[0].longitude) };
}
