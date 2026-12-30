// Where the phone is. It is asked for its position only when somebody taps the button for that.
import * as Location from 'expo-location';

import { t } from '@/text';

import { AppError } from './errors';
import { bestReading } from './reading.ts';
import type { MapPoint } from './types';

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

export async function currentPoint(): Promise<MapPoint> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) {
    throw new AppError('location_permission', t.setLocation.notPermitted);
  }
  // Who allows only the approximate location gets one good to a few kilometers.
  const { coords } = await readPosition(permission.android?.accuracy === 'coarse' ? Infinity : LIMITS.exact);
  return { latitude: coords.latitude, longitude: coords.longitude };
}

// Where the phone was last, for a map that has to begin somewhere. Asks for nothing.
export async function lastPoint(): Promise<MapPoint | null> {
  try {
    if (!(await Location.getForegroundPermissionsAsync()).granted) return null;
    const last = await Location.getLastKnownPositionAsync();
    return last ? { latitude: last.coords.latitude, longitude: last.coords.longitude } : null;
  } catch {
    return null;
  }
}
