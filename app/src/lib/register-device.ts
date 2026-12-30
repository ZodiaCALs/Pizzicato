// Tells the server which phone uses the account, with which version of the app, and which time zone the phone is in.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';

import { rpc } from './api';
import { getDeviceId, getDeviceName } from './device';
import { phoneZone } from './phone-zone';
import { supabase } from './supabase';
import type { Profile } from './types';

const ZONE_KEY = 'pizzicato.known_zone'; // the one the server knows

export async function registerDevice(): Promise<Profile> {
  const zone = phoneZone();
  const profile = await rpc<Profile>('register_device', {
    p_device_id: await getDeviceId(),
    p_device_name: getDeviceName(),
    p_timezone: zone,
    p_app_version: Application.nativeApplicationVersion,
  });
  if (zone) await AsyncStorage.setItem(ZONE_KEY, zone).catch(() => undefined);
  return profile;
}

// The other side sees this phone's clock next to a meeting, so the server should know soon when it has moved.
export async function reportMove(): Promise<void> {
  const known = await AsyncStorage.getItem(ZONE_KEY);
  if (!known || known === phoneZone()) return;
  const { data } = await supabase.auth.getSession();
  if (data.session) await registerDevice();
}
