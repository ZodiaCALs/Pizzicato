// Messages from the owner that a member still has to confirm. They cover the app (components/MessageGate.tsx).
//
// A confirmation counts on this phone at once, also without a connection. The server is told as soon as that works.
import { useQuery } from '@tanstack/react-query';
import { useEffect, useSyncExternalStore } from 'react';

import { confirmMessage, listMessages } from './api';
import { keys } from './keys';
import { queryClient } from './query';
import { takeDown } from './shown-news';
import { deleteSaved, readSaved, writeSaved } from './store';
import { isOpen, messagesToConfirm, type Arrived } from './to-confirm';
import type { AppNotification, Message, Profile } from './types';

const CONFIRMED = 'confirmed';
const UNTOLD = 'untold';
const ARRIVED = 'arrived';
const KEPT = 200;

function list<T>(name: string, isOne: (value: unknown) => value is T): T[] {
  const saved = readSaved(name);
  return Array.isArray(saved) ? saved.filter(isOne) : [];
}
const isText = (value: unknown) => typeof value === 'string';
const isArrived = (value: unknown): value is Arrived =>
  isText((value as Arrived | null)?.id) && isText((value as Arrived).body) && typeof (value as Arrived).found === 'number';

let confirmed: string[] | null = null; // on this phone. They stay, as an old list may still have them as open
let untold: string[] | null = null; // those of them that the server does not know about yet
let arrived: Arrived[] | null = null; // found by the background check, so that they are there as soon as the app opens
const listeners = new Set<() => void>();

const confirmedHere = () => (confirmed ??= list(CONFIRMED, isText));
const untoldHere = () => (untold ??= list(UNTOLD, isText));
const arrivedHere = () => (arrived ??= list(ARRIVED, isArrived));

function keep(name: string, values: unknown[]): void {
  if (values.length) writeSaved(name, values);
  else deleteSaved(name);
  for (const listener of listeners) listener();
}

function setConfirmed(ids: string[]): void {
  confirmed = ids;
  keep(CONFIRMED, ids);
}

function setUntold(ids: string[]): void {
  untold = ids;
  keep(UNTOLD, ids);
}

function setArrived(messages: Arrived[]): void {
  arrived = messages;
  keep(ARRIVED, messages);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The oldest comes first. The owner has none. */
export function useMessagesToConfirm(profile: Profile | null): Message[] {
  const isMember = profile?.role === 'member';
  const { data, dataUpdatedAt } = useQuery({
    queryKey: keys.messages,
    queryFn: listMessages,
    enabled: isMember,
    // Nothing tells the app when the owner deletes a message. While one covers the app, it asks.
    refetchInterval: ({ state }) => (state.data?.some(isOpen) ? 20_000 : false),
  });
  const done = useSyncExternalStore(subscribe, confirmedHere, confirmedHere);
  const found = useSyncExternalStore(subscribe, arrivedHere, arrivedHere);
  // The server's list has those that were found before it, or the owner has deleted them.
  useEffect(() => {
    const left = arrivedHere().filter((message) => message.found > dataUpdatedAt);
    if (left.length < arrivedHere().length) setArrived(left);
  }, [dataUpdatedAt]);
  return isMember ? messagesToConfirm({ known: data ?? [], knownAt: dataUpdatedAt, found, done }) : [];
}

/** Keeps what the background check has found for the next start. */
export function keepMessages(news: AppNotification[]): void {
  const found = news.filter((n) => n.message_id && n.body);
  if (!found.length) return;
  setArrived([
    ...arrivedHere().filter(({ id }) => !found.some((n) => n.message_id === id)),
    ...found.map((n) => ({
      id: n.message_id!,
      body: n.body!,
      created_at: n.created_at,
      recipients: [{ user_id: '', confirmed_at: null, user: null }],
      found: Date.now(),
    })),
  ]);
}

/** Whether this member has confirmed it, as far as this phone knows. */
export function isConfirmed(id: string): boolean {
  const message = queryClient.getQueryData<Message[]>(keys.messages)?.find((m) => m.id === id);
  return confirmedHere().includes(id) || Boolean(message && !isOpen(message));
}

export function confirmHere(id: string): void {
  if (!confirmedHere().includes(id)) {
    setUntold([...untoldHere(), id]);
    setConfirmed([...confirmedHere(), id].slice(-KEPT));
  }
  void takeDown(id);
  void tellServer();
}

let telling = false;

/** Passes on what was confirmed here. Without a connection, it is tried again at the next check for news. */
export async function tellServer(): Promise<void> {
  if (telling || !untoldHere().length) return;
  telling = true;
  try {
    for (let [id] = untoldHere(); id; [id] = untoldHere()) {
      await confirmMessage(id);
      setUntold(untoldHere().filter((other) => other !== id)); // by now, there may be another one
    }
    void queryClient.invalidateQueries({ queryKey: keys.messages });
    void queryClient.invalidateQueries({ queryKey: keys.notifications });
  } catch {
    // Later.
  } finally {
    telling = false;
  }
}

/** When somebody signs out. */
export function forgetMessages(): void {
  setConfirmed([]);
  setUntold([]);
  setArrived([]);
}
