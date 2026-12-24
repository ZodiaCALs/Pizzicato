// Finds notifications that arrived since the phone last showed one, so each
// is shown once, whether found by live updates, the 1-minute check while the
// app is open, or the background check every 15 minutes.
import AsyncStorage from '@react-native-async-storage/async-storage';

import { supabase } from './supabase';
import type { AppNotification } from './types';

const WATERMARK_KEY = 'pizzicato.notified_until';
const EPOCH = '1970-01-01T00:00:00Z';

export async function resetWatermark(): Promise<void> {
  const { data, error } = await supabase
    .from('notifications')
    .select('created_at')
    .order('created_at', { ascending: false })
    .limit(1);
  if (error) return;
  await AsyncStorage.setItem(WATERMARK_KEY, (data?.[0]?.created_at as string | undefined) ?? EPOCH);
}

export async function clearWatermark(): Promise<void> {
  await AsyncStorage.removeItem(WATERMARK_KEY);
}

let running: Promise<AppNotification[]> | null = null;

export function takeNewNotifications(): Promise<AppNotification[]> {
  running ??= take().finally(() => {
    running = null;
  });
  return running;
}

async function take(): Promise<AppNotification[]> {
  const { data: auth, error: noSignIn } = await supabase.auth.getSession();
  if (noSignIn) throw noSignIn;
  if (!auth.session) return [];
  const since = await AsyncStorage.getItem(WATERMARK_KEY);
  if (!since) {
    await resetWatermark();
    return [];
  }
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .is('read_at', null)
    .gt('created_at', since)
    .order('created_at', { ascending: true })
    .limit(20);
  if (error) throw error;
  if (!data.length) return [];
  await AsyncStorage.setItem(WATERMARK_KEY, data[data.length - 1].created_at as string);
  return data as AppNotification[];
}
