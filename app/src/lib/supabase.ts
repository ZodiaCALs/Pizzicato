import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

import { SUPABASE_KEY, SUPABASE_URL } from './config';
import { request } from './request';

const SIGN_IN = 'pizzicato.sign-in';

export const supabase = createClient(SUPABASE_URL || 'http://127.0.0.1:54321', SUPABASE_KEY || 'not-configured', {
  auth: {
    storage: AsyncStorage,
    storageKey: SIGN_IN,
    // Started below. As an option, everything the library does waits for it when
    // the app opens, even signing out.
    autoRefreshToken: false,
    persistSession: true,
    detectSessionInUrl: false,
  },
  db: { retry: false }, // the app decides what is tried again (see query.ts)
  global: { fetch: request },
});

// Forgets the sign-in saved on this phone. With nothing saved, the library has
// nothing to ask the server, so this is quick without a connection too.
export async function forgetSignIn(): Promise<void> {
  await AsyncStorage.removeItem(SIGN_IN);
  await supabase.auth.signOut({ scope: 'local' });
}

// Keeps the sign-in fresh, only while the app is on screen.
const refreshWhen = (active: boolean) =>
  void (active ? supabase.auth.startAutoRefresh() : supabase.auth.stopAutoRefresh());
if (AppState.currentState === 'active') refreshWhen(true);
AppState.addEventListener('change', (state) => refreshWhen(state === 'active'));
