// Signing in and staying signed in on one device.
//
// After signing in, the app registers this phone as the account's device.
// The newest sign-in wins: when the account signs in on another phone, this
// phone loses access at once and is signed out at the next check (every
// minute while the app is open, and whenever it comes back to the screen).
import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { stopBackgroundChecks } from './background';
import { normalizeUsername, USERNAME_PATTERN, usernameToEmail } from './config';
import { getDeviceId, getDeviceName } from './device';
import { AppError, NETWORK_MESSAGE, toAppError } from './errors';
import { clearFileCache } from './files';
import { clearWatermark, resetWatermark } from './inbox-sync';
import { clearShownNotifications } from './notify';
import { queryClient } from './query';
import { supabase } from './supabase';
import type { Profile } from './types';

export type SessionState =
  | { status: 'loading' }
  | { status: 'signed_out'; notice: string | null }
  | { status: 'offline'; message: string }
  | { status: 'signed_in'; profile: Profile };

interface SessionValue {
  state: SessionState;
  // The signed-in profile, kept for a moment while signing out.
  profile: Profile | null;
  signIn(username: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  retry(): void;
  checkNow(): void;
}

const REPLACED = 'Your account was signed in on another phone, so you were signed out here.';
const BY_OWNER = 'The owner signed you out. Please sign in again.';
const DISABLED = 'This account has been disabled. Please contact the owner.';
const ENDED =
  'You were signed out. This happens when your account signs in on another phone or the owner signs you out.';

const NOTICES: Record<string, string> = {
  session_replaced: REPLACED,
  replaced: REPLACED,
  session_revoked: BY_OWNER,
  signed_out_by_owner: BY_OWNER,
  account_disabled: DISABLED,
  disabled: DISABLED,
  no_profile: 'This account is not set up for Pizzicato.',
  signed_out: ENDED,
};

function timezone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

async function registerDevice(): Promise<Profile> {
  const { data, error } = await supabase.rpc('register_device', {
    p_device_id: await getDeviceId(),
    p_device_name: getDeviceName(),
    p_timezone: timezone(),
  });
  if (error) throw toAppError(error);
  return data as Profile;
}

async function clearLocalData(): Promise<void> {
  queryClient.clear();
  await Promise.allSettled([clearFileCache(), clearWatermark(), clearShownNotifications(), stopBackgroundChecks()]);
}

type SavedSession = Awaited<ReturnType<typeof supabase.auth.getSession>>;

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'loading' });
  const [profile, setProfile] = useState<Profile | null>(null);
  const stateRef = useRef<SessionState>(state);
  const endingRef = useRef(false);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const signedIn = useCallback((next: Profile) => {
    setProfile(next);
    setState((prev) =>
      prev.status === 'signed_in' && JSON.stringify(prev.profile) === JSON.stringify(next)
        ? prev
        : { status: 'signed_in', profile: next },
    );
  }, []);

  const end = useCallback(async (notice: string | null, releaseDevice: boolean) => {
    if (endingRef.current) return;
    endingRef.current = true;
    try {
      if (releaseDevice) await supabase.rpc('release_device');
    } catch {
      // Signing out works without the server.
    }
    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch {
      // Already signed out.
    }
    await clearLocalData();
    endingRef.current = false;
    setState({ status: 'signed_out', notice });
  }, []);

  // Decides what to show from the sign-in saved on this phone.
  const resume = useCallback(async ({ data, error }: SavedSession) => {
    if (!data.session) {
      if (error && toAppError(error).code === 'network') setState({ status: 'offline', message: NETWORK_MESSAGE });
      else setState({ status: 'signed_out', notice: null });
      return;
    }
    try {
      signedIn(await registerDevice());
    } catch (e) {
      const err = toAppError(e);
      if (err.code === 'network') setState({ status: 'offline', message: err.message });
      else await end(NOTICES[err.code] ?? err.message, false);
    }
  }, [end, signedIn]);

  const load = useCallback(() => {
    void supabase.auth.getSession().then(resume, () => setState({ status: 'offline', message: NETWORK_MESSAGE }));
  }, [resume]);

  useEffect(load, [load]);

  // The sign-in service ended the session (another phone signed in).
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event !== 'SIGNED_OUT' || endingRef.current || stateRef.current.status !== 'signed_in') return;
      setTimeout(() => void end(ENDED, false), 0);
    });
    return () => data.subscription.unsubscribe();
  }, [end]);

  const check = useCallback(async () => {
    if (stateRef.current.status !== 'signed_in' || endingRef.current) return;
    const { data, error } = await supabase.rpc('whoami');
    if (error) return; // offline: check again later
    const result = data as { status: string; profile?: Profile; device_name?: string | null };
    if (result.status === 'ok' && result.profile) {
      signedIn(result.profile);
      return;
    }
    if (result.status === 'unregistered') {
      try {
        signedIn(await registerDevice());
      } catch (e) {
        const err = toAppError(e);
        if (err.code !== 'network') await end(NOTICES[err.code] ?? err.message, false);
      }
      return;
    }
    if (result.status === 'replaced' && result.device_name) {
      await end(`Your account was signed in on another phone (${result.device_name}), so you were signed out here.`, false);
      return;
    }
    await end(NOTICES[result.status] ?? ENDED, false);
  }, [end, signedIn]);

  useEffect(() => {
    if (state.status !== 'signed_in') return;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void check();
    }, 60_000);
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') void check();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [state.status, check]);

  const signIn = useCallback(
    async (username: string, password: string) => {
      const name = normalizeUsername(username);
      if (!USERNAME_PATTERN.test(name)) {
        throw new AppError('invalid_username', 'Enter your username: 3-32 letters, digits, dots, dashes or underscores.');
      }
      if (!password) throw new AppError('invalid_password', 'Enter your password.');
      const { error } = await supabase.auth.signInWithPassword({ email: usernameToEmail(name), password });
      if (error) throw toAppError(error);
      try {
        const next = await registerDevice();
        await resetWatermark();
        signedIn(next);
      } catch (e) {
        endingRef.current = true;
        await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
        endingRef.current = false;
        throw toAppError(e);
      }
    },
    [signedIn],
  );

  const value: SessionValue = {
    state,
    profile: state.status === 'signed_in' ? state.profile : profile,
    signIn,
    signOut: () => end(null, true),
    retry: () => {
      setState({ status: 'loading' });
      load();
    },
    checkNow: () => void check(),
  };

  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession(): SessionValue {
  const value = use(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}

// For screens that are only shown when signed in.
export function useProfile(): Profile {
  const { profile } = useSession();
  if (!profile) throw new Error('Not signed in');
  return profile;
}
