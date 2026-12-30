// How long before a meeting this phone reminds its person: usually, and for single meetings.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import { LEADS, USUAL_LEADS } from './reminders-core';

const KEY = 'pizzicato.reminders';
const KEPT = 200;

interface Choices {
  usual: number[];
  own: Record<string, number[]>; // the meetings with other ones
}

let choices: Choices = { usual: USUAL_LEADS, own: {} };
const listeners = new Set<() => void>();

const isLeads = (value: unknown): value is number[] => Array.isArray(value) && value.every((m) => LEADS.includes(m as number));

function change(next: Choices): void {
  choices = next;
  for (const listener of listeners) listener();
}

/** Until this is done, only the usual ones are known. */
export const choicesLoaded: Promise<void> = AsyncStorage.getItem(KEY)
  .then((text) => {
    const saved = (text ? JSON.parse(text) : {}) as Partial<Choices>;
    const own = Object.fromEntries(Object.entries(saved.own ?? {}).filter(([, leads]) => isLeads(leads)));
    change({ usual: isLeads(saved.usual) ? saved.usual : USUAL_LEADS, own: { ...own, ...choices.own } });
  })
  .catch(() => undefined);

const save = () => void AsyncStorage.setItem(KEY, JSON.stringify(choices)).catch(() => undefined);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const leadsOf = (requestId?: string): number[] => (requestId ? choices.own[requestId] : undefined) ?? choices.usual;

/** In minutes: for this meeting, or usually. */
export function useLeads(requestId?: string): number[] {
  const get = () => leadsOf(requestId);
  return useSyncExternalStore(subscribe, get, get);
}

/** Something new whenever any of them changes. */
export const useLeadChoices = (): unknown => useSyncExternalStore(subscribe, () => choices, () => choices);

export function setLeads(leads: number[], requestId?: string): void {
  if (!requestId) change({ ...choices, usual: leads });
  else {
    const { [requestId]: _, ...others } = choices.own;
    const own = [...Object.entries(others), [requestId, leads] as const].slice(-KEPT); // the oldest go when there are too many
    change({ ...choices, own: Object.fromEntries(own) });
  }
  save();
}

/** When somebody signs out. What is usual on this phone stays. */
export async function forgetOwnLeads(): Promise<void> {
  await choicesLoaded; // otherwise the usual ones would be lost as well
  change({ ...choices, own: {} });
  save();
}
