// Signing in and staying signed in on one device.
//
// After signing in, the app registers this phone as the account's device.
// The newest sign-in wins: when the account signs in on another phone, this
// phone loses access at once and is signed out at the next check (every
// minute while the app is open, and whenever it comes back to the screen).
//
// The app opens with what it showed last and asks the server at the same time,
// so opening it does not wait for the network.
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { t } from '@/text';

import { withRetry } from './api';
import { stopBackgroundChecks } from './background';
import { refreshLists } from './cached';
import { normalizeUsername, USERNAME_PATTERN, usernameToEmail } from './config';
import { AppError, errorMessage, toAppError } from './errors';
import { clearFileCache } from './files';
import { clearWatermark, resetWatermark } from './inbox-sync';
import { forgetVisit, saveVisit, takeVisit } from './last-visit';
import { unlock } from './lock';
import { forgetMessages } from './messages';
import { clearShownNotifications } from './notify';
import { clearPhotoCache } from './photo-cache';
import { keepArea } from './pick-place';
import { queryClient } from './query';
import { registerDevice } from './register-device';
import { forgetReminders } from './reminders';
import { forgetSignIn, supabase } from './supabase';
import type { Profile } from './types';

export type SessionState =
  | { status: 'loading' }
  | { status: 'signed_out'; notice: string | null }
  | { status: 'offline'; message: string }
  // checked: the server has confirmed it since the app was opened.
  | { status: 'signed_in'; profile: Profile; checked: boolean };

interface SessionValue {
  state: SessionState;
  // The signed-in profile, kept for a moment while signing out.
  profile: Profile | null;
  signIn(username: string, password: string): Promise<void>;
  // The owner's own. Members get a new one from the owner.
  changePassword(current: string, next: string): Promise<void>;
  signOut(): Promise<void>;
  retry(): void;
  checkNow(): void;
  // Saves what is on the screen for the next start.
  keep(): void;
}

// The answers that end the sign-in on this phone, and what the sign-in page says then.
const ENDS: Record<string, 'replaced' | 'byOwner' | 'disabled' | 'noProfile' | 'ended' | 'expired'> = {
  session_replaced: 'replaced',
  replaced: 'replaced',
  session_revoked: 'byOwner',
  signed_out_by_owner: 'byOwner',
  account_disabled: 'disabled',
  disabled: 'disabled',
  no_profile: 'noProfile',
  signed_out: 'ended',
  not_signed_in: 'ended',
  session_expired: 'expired',
};

async function clearLocalData(): Promise<void> {
  queryClient.clear();
  forgetVisit();
  forgetMessages();
  keepArea(null);
  clearShownNotifications();
  void forgetReminders();
  await Promise.allSettled([clearFileCache(), clearPhotoCache(), clearWatermark(), stopBackgroundChecks()]);
}

const SessionContext = createContext<SessionValue | null>(null);

const same = (a: Profile, b: Profile) => JSON.stringify(a) === JSON.stringify(b);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function opening(): SessionState {
  const profile = takeVisit();
  return profile ? { status: 'signed_in', profile, checked: false } : { status: 'loading' };
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>(opening);
  const [profile, setProfile] = useState<Profile | null>(state.status === 'signed_in' ? state.profile : null);
  const stateRef = useRef<SessionState>(state);
  const endingRef = useRef(false);
  // Counts sign-outs: an answer that arrives after one is too late to matter.
  const endsRef = useRef(0);
  const offlineRef = useRef(false);
  // The server has not heard from this phone since the app was opened, so it may not know that it has moved.
  const unknownRef = useRef(false);

  const show = useCallback((next: SessionState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const keep = useCallback(() => {
    const now = stateRef.current;
    if (now.status === 'signed_in' && !endingRef.current) saveVisit(now.profile);
  }, []);

  const signedIn = useCallback(
    (next: Profile) => {
      const now = stateRef.current;
      const known = now.status === 'signed_in' && same(now.profile, next) ? now.profile : next;
      setProfile(known);
      if (now.status !== 'signed_in' || !now.checked || now.profile !== known) {
        show({ status: 'signed_in', profile: known, checked: true });
      }
      // The next start goes by what the owner has changed, such as the lock, however this one ends.
      if (now.status === 'signed_in' && now.profile !== known) keep();
      // The connection is back: load what could not be loaded before.
      if (offlineRef.current) void queryClient.invalidateQueries();
      offlineRef.current = false;
    },
    [keep, show],
  );

  const end = useCallback(
    async (notice: string | null, releaseDevice: boolean) => {
      if (endingRef.current) return;
      endingRef.current = true;
      endsRef.current += 1;
      // Signing out works without the server, so it does not wait long for it.
      // A call that is still waiting then must not release the next sign-in.
      if (releaseDevice) {
        const release = supabase.rpc('release_device').abortSignal(AbortSignal.timeout(3000));
        await Promise.race([release, wait(3000)]).catch(() => undefined);
      }
      await forgetSignIn().catch(() => undefined);
      await clearLocalData();
      endingRef.current = false;
      show({ status: 'signed_out', notice });
    },
    [show],
  );

  // Without the server, what was saved stays on the screen.
  const offline = useCallback(
    (message = t.errors.network) => {
      offlineRef.current = true;
      if (stateRef.current.status !== 'signed_in') show({ status: 'offline', message });
    },
    [show],
  );

  // Only a clear refusal ends the sign-in. Anything else may be over in a minute.
  const failed = useCallback(
    async ({ code, message }: AppError) => {
      if (ENDS[code]) await end(t.signIn[ENDS[code]], false);
      else offline(message);
    },
    [end, offline],
  );

  // Makes this phone the account's device, or signs out if it no longer is.
  const register = useCallback(async () => {
    const ends = endsRef.current;
    try {
      const next = await withRetry(registerDevice);
      unknownRef.current = false;
      if (endsRef.current === ends) signedIn(next);
    } catch (e) {
      unknownRef.current = true;
      if (endsRef.current === ends) await failed(toAppError(e));
    }
  }, [failed, signedIn]);

  // Continues with the sign-in saved on this phone.
  const load = useCallback(async () => {
    const ends = endsRef.current;
    const saved = await supabase.auth.getSession().catch(() => null);
    if (endsRef.current !== ends) return;
    if (saved?.data.session) await register();
    else if (!saved) offline();
    // Still signed in, but the sign-in could not be renewed.
    else if (isAuthRetryableFetchError(saved.error)) offline(errorMessage(saved.error));
    else if (saved.error || stateRef.current.status === 'signed_in') await end(t.signIn.ended, false);
    else {
      void forgetReminders(); // of somebody whose sign-in ended while the app was closed
      show({ status: 'signed_out', notice: null });
    }
  }, [end, offline, register, show]);

  useEffect(() => void load(), [load]);

  // An empty screen does not wait as long as a request may take.
  useEffect(() => {
    if (state.status !== 'loading') return;
    const timer = setTimeout(offline, 8000);
    return () => clearTimeout(timer);
  }, [state, offline]);

  // The sign-in service ended the session (another phone signed in).
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event !== 'SIGNED_OUT' || endingRef.current || stateRef.current.status !== 'signed_in') return;
      setTimeout(() => void end(t.signIn.ended, false), 0);
    });
    return () => data.subscription.unsubscribe();
  }, [end]);

  const check = useCallback(async () => {
    if (stateRef.current.status !== 'signed_in' || endingRef.current) return;
    if (unknownRef.current) return register();
    const ends = endsRef.current;
    const { data, error, status } = await supabase.rpc('whoami');
    if (endsRef.current !== ends) return;
    if (error) return failed(toAppError(error, status));
    const result = data as { status: string; profile?: Profile; device_name?: string | null };
    if (result.status === 'ok' && result.profile) signedIn(result.profile);
    else if (result.status === 'unregistered') await register();
    else if (result.status === 'replaced' && result.device_name) {
      await end(t.signIn.replacedBy(result.device_name), false);
    } else await end(t.signIn[ENDS[result.status] ?? 'ended'], false);
  }, [end, failed, register, signedIn]);

  // Every minute, and every 15 seconds while there is no connection.
  useEffect(() => {
    const again = { signed_in: check, offline: load, loading: null, signed_out: null }[state.status];
    if (!again) return;
    let turns = 0;
    const timer = setInterval(() => {
      turns += 1;
      if (AppState.currentState === 'active' && (offlineRef.current || turns % 4 === 0)) void again();
    }, 15_000);
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') void again();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [state.status, check, load]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') return;
      keep();
      void refreshLists(queryClient).then((changed) => changed && keep());
    });
    return () => subscription.remove();
  }, [keep]);

  const signIn = useCallback(
    async (username: string, password: string) => {
      const name = normalizeUsername(username);
      if (!USERNAME_PATTERN.test(name)) throw new AppError('invalid_username', t.signIn.enterUsername);
      if (!password) throw new AppError('invalid_password', t.signIn.enterPassword);
      const { error } = await supabase.auth.signInWithPassword({ email: usernameToEmail(name), password });
      if (error) throw toAppError(error);
      try {
        const next = await registerDevice();
        await resetWatermark();
        unlock(); // the password says who it is
        signedIn(next);
      } catch (e) {
        endingRef.current = true;
        await forgetSignIn().catch(() => undefined);
        endingRef.current = false;
        throw toAppError(e);
      }
    },
    [signedIn],
  );

  const changePassword = useCallback(
    async (current: string, next: string) => {
      const now = stateRef.current;
      if (now.status !== 'signed_in') return;
      // The current password makes a new sign-in, which takes the place of this phone's. Only that proves who it is,
      // and the server may want a fresh one before it changes a password. Should the connection break in between, the
      // next check has to tell the server about it, or the server would take this for another phone.
      const wasUnknown = unknownRef.current;
      unknownRef.current = true;
      const { error } = await supabase.auth.signInWithPassword({
        email: usernameToEmail(now.profile.username),
        password: current,
      });
      if (error) {
        unknownRef.current = wasUnknown;
        const problem = toAppError(error);
        throw problem.code === 'invalid_credentials' ? new AppError(problem.code, t.password.wrongCurrent) : problem;
      }
      const known = await registerDevice();
      unknownRef.current = false;
      signedIn(known);
      const { error: refused } = await supabase.auth.updateUser({ password: next });
      if (refused) throw toAppError(refused);
    },
    [signedIn],
  );

  const value: SessionValue = {
    state,
    profile: state.status === 'signed_in' ? state.profile : profile,
    signIn,
    changePassword,
    signOut: () => end(null, true),
    retry: () => {
      show({ status: 'loading' });
      void load();
    },
    checkNow: () => void check(),
    keep,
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
