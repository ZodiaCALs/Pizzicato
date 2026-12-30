// New versions of the app. They come from the page of releases on GitHub, as the app is in no store. The person decides
// whether the app looks for them by itself, and installs them with a tap.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { t } from '@/text';

import { RELEASES_URL } from './config';
import { AppError, errorCode, errorMessage, toAppError } from './errors';
import { tellAboutUpdate } from './notify';
import { EVERY, isDue, isNewer, readRelease, SOON, type Update } from './update-core';
import { deleteUpdates, installUpdate, loadedPart, loadUpdate, UNFIT } from './update-file';
import { CURRENT } from './version';

const KEY = 'pizzicato.update';
const PATIENCE = 20_000;

interface Kept {
  isAuto: boolean; // the app looks for them by itself
  checkedAt: number | null; // when GitHub answered last
  nextAt: number | null; // when the app looks again by itself
  found: Update | null;
  coming: string | null; // a version that has no APK yet
  told: string | null; // the version that a notification was about
}

export interface UpdateState extends Kept {
  step: 'none' | 'checking' | 'loading' | 'ready';
  fraction: number; // of the APK that is here
  isUnfit: boolean; // it is here, but this phone cannot install it
  problem: string | null;
}

let state: UpdateState = {
  isAuto: true,
  checkedAt: null,
  nextAt: null,
  found: null,
  coming: null,
  told: null,
  step: 'none',
  fraction: 0,
  isUnfit: false,
  problem: null,
};
const listeners = new Set<() => void>();

function set(next: Partial<UpdateState>): void {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

function keep(next: Partial<Kept>): void {
  set(next);
  const { isAuto, checkedAt, nextAt, found, coming, told } = state;
  const kept: Kept = { isAuto, checkedAt, nextAt, found, coming, told };
  void AsyncStorage.setItem(KEY, JSON.stringify(kept)).catch(() => undefined);
}

const loaded: Promise<void> = AsyncStorage.getItem(KEY)
  .then((text) => {
    const kept = text ? (JSON.parse(text) as Kept) : null;
    if (!kept) return;
    // This app may be the new version by now.
    const found = kept.found && isNewer(kept.found.version, CURRENT) ? kept.found : null;
    const coming = kept.coming && isNewer(kept.coming, CURRENT) ? kept.coming : null;
    set({ ...kept, found, coming, fraction: found ? loadedPart(found) : 0, step: 'none' });
    deleteUpdates(found); // the one that this app was installed from
  })
  .catch(() => undefined);

export function useUpdate(): UpdateState {
  const get = () => state;
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    get,
    get,
  );
}

async function ask(): Promise<void> {
  const response = await fetch(RELEASES_URL, {
    headers: { Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(PATIENCE),
  });
  if (!response.ok) throw new AppError('network', t.update.noAnswer);
  const { update: found, coming } = readRelease(await response.json(), CURRENT);
  if (state.step === 'loading') return; // somebody has started that in the meantime
  const isAnother = found?.sha256 !== state.found?.sha256 || found?.version !== state.found?.version;
  if (isAnother) deleteUpdates(found);
  const now = Date.now();
  set({ problem: null });
  keep({ found, coming, checkedAt: now, nextAt: now + (coming ? SOON : EVERY) });
  if (isAnother) set({ fraction: found ? loadedPart(found) : 0, isUnfit: false, step: 'none' });
}

/** Because somebody has asked for it. */
export async function lookForUpdate(): Promise<void> {
  await loaded;
  const { step } = state;
  if (step === 'checking' || step === 'loading') return;
  set({ step: 'checking', problem: null });
  try {
    await ask();
  } catch (error) {
    set({ problem: toAppError(error).code === 'network' ? t.update.noAnswer : errorMessage(error) });
  }
  if (state.step === 'checking') set({ step }); // otherwise it has found another version
}

let looking: Promise<void> | null = null;

/** Twice a day, if that is wanted. Says so once when there is a new version. */
export function lookByItself(): Promise<void> {
  looking ??= lookIfDue().finally(() => (looking = null)); // the app may ask for it again before the first answer
  return looking;
}

async function lookIfDue(): Promise<void> {
  await loaded;
  if (!state.isAuto || !isDue(state.nextAt, Date.now()) || state.step !== 'none') return;
  try {
    await ask();
  } catch {
    return keep({ nextAt: Date.now() + SOON });
  }
  const { found, told } = state;
  if (!found || told === found.version) return;
  if (await tellAboutUpdate(found.version, false)) keep({ told: found.version });
}

export const setAuto = (isAuto: boolean) => keep({ isAuto });

let stop = new AbortController();

/** Loads the new version, and then opens Android's installer. It goes on while another page of the app is open. */
export async function startLoading(): Promise<void> {
  const update = state.found;
  if (!update || state.step === 'loading' || state.step === 'checking') return;
  stop = new AbortController();
  const { signal } = stop;
  set({ step: 'loading', problem: null });
  try {
    await loadUpdate(update, (fraction) => set({ fraction }), signal);
    if (signal.aborted) return set({ step: 'none', fraction: loadedPart(update) });
    set({ step: 'ready', fraction: 1 });
    // Android lets no app open anything while the person is in another one.
    if (AppState.currentState === 'active') await install();
    else await tellAboutUpdate(update.version, true);
  } catch (error) {
    const isUnfit = UNFIT.includes(errorCode(error));
    set({ step: 'none', fraction: loadedPart(update), isUnfit, problem: errorMessage(error) });
  }
}

export const stopLoading = () => stop.abort();

export async function install(): Promise<void> {
  const { found } = state;
  if (!found) return;
  if (loadedPart(found) < 1) return startLoading(); // Android has made room on the phone
  const isOpen = await installUpdate(found).catch(() => false);
  if (!isOpen) set({ problem: t.update.cannotInstall });
}
