// Keeps the app locked until you confirm that it is you: at every start, and when you were away for a while.
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { t } from '@/text';

import { CAN_CHECK, checkPerson, type PhoneAnswer } from './phone-check';
import { deleteSaved, readSaved, writeSaved } from './store';

const NAME = 'unlocked';
const MAX_AWAY = 60_000;

// A clock that was set back proves nothing, so that does not count as recent.
const isRecent = (time: number, ms: number) => Date.now() >= time && Date.now() - time < ms;

let locked = CAN_CHECK && !startedItself();
let leftAt: number | null = null;
let asking = false;
let answeredAt = 0;
const listeners = new Set<() => void>();

// The app starts again by itself when the language or the time zone has changed. That does not lock it.
function startedItself(): boolean {
  const unlockedAt = readSaved(NAME);
  if (unlockedAt === null) return false;
  deleteSaved(NAME);
  return typeof unlockedAt === 'number' && isRecent(unlockedAt, 30_000);
}

export function keepUnlocked(): void {
  if (!locked && (leftAt === null || isRecent(leftAt, MAX_AWAY))) writeSaved(NAME, Date.now());
}

function set(next: boolean): void {
  if (locked === next) return;
  locked = next;
  for (const listener of listeners) listener();
}

function lock(): void {
  set(CAN_CHECK);
}

// Android can close the app without ending it. Opening it is a new start all the same. But right after an answer,
// only an old window closes: Android has built a new one while it asked.
export function windowClosed(): void {
  if (!isRecent(answeredAt, 3000)) lock();
}

export function unlock(): void {
  leftAt = null; // before Android 11, the PIN has a page of its own, which leaves the app
  set(false);
}

AppState.addEventListener('change', (state) => {
  if (state !== 'active') {
    leftAt ??= Date.now();
    return;
  }
  if (leftAt !== null && !isRecent(leftAt, MAX_AWAY)) lock();
  leftAt = null;
});

export async function askPerson(): Promise<PhoneAnswer> {
  asking = true;
  const answer = await checkPerson(t.lock.question).catch(() => 'failed' as const);
  asking = false;
  answeredAt = Date.now();
  if (answer === 'passed') unlock();
  return answer;
}

// Whether the app may ask without being told to. Not right after an answer: closing Android's page for the PIN
// brings the app back, and it would open that page again and again.
export const mayAsk = () => AppState.currentState === 'active' && !asking && !isRecent(answeredAt, 3000);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const useLocked = () => useSyncExternalStore(subscribe, () => locked, () => locked);
