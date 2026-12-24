// Filling in the location you share from the phone's GPS or an address.
// The phone is asked for its position only when you tap the button.
import * as Location from 'expo-location';

import { AppError } from './errors';
import { formatAddress, placeLabel, roundCoordinate } from './places.ts';
import type { Place } from './types';

async function readPosition(): Promise<Location.LocationObject> {
  const { locationServicesEnabled, networkAvailable } = await Location.getProviderStatusAsync();
  try {
    // GPS alone will do, without asking to turn on Google's more accurate location as well.
    // If location is off altogether, Android offers to turn it on.
    return await Location.getCurrentPositionAsync(
      locationServicesEnabled && !networkAvailable
        ? { accuracy: Location.Accuracy.High, mayShowUserSettingsDialog: false }
        : { accuracy: Location.Accuracy.Balanced },
    );
  } catch {
    throw (await Location.hasServicesEnabledAsync())
      ? new AppError('location_unavailable', 'Your position could not be found. Try again near a window, or type the place.')
      : new AppError('location_off', 'Location is turned off on this phone. Turn it on, then try again.');
  }
}

export async function currentPlace(): Promise<Place> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) {
    throw new AppError('location_permission', 'Allow location access for Pizzicato to use your current position.');
  }
  const position = await readPosition();
  const latitude = roundCoordinate(position.coords.latitude);
  const longitude = roundCoordinate(position.coords.longitude);
  try {
    const [address] = await Location.reverseGeocodeAsync({ latitude, longitude });
    if (address) return { label: placeLabel(address), address: formatAddress(address), latitude, longitude };
  } catch {
    // No address lookup available: keep the coordinates.
  }
  return { label: 'Current position', address: null, latitude, longitude };
}

export async function findCoordinates(address: string): Promise<{ latitude: number; longitude: number }> {
  let results: Location.LocationGeocodedLocation[] = [];
  try {
    results = await Location.geocodeAsync(address);
  } catch {
    throw new AppError('geocode_unavailable', 'Address lookup is not available on this phone.');
  }
  if (!results.length) throw new AppError('not_found', 'No place was found for this address.');
  return { latitude: roundCoordinate(results[0].latitude), longitude: roundCoordinate(results[0].longitude) };
}
