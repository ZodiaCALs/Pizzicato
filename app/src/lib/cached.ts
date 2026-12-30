// Works with what the app already loaded, without asking the server: keeps the
// main lists for the next start, and finds a row that a list already has.
import { hashKey, type QueryClient, type QueryKey } from '@tanstack/react-query';

import { keys } from './keys.ts';

// The lists the tabs open with, and the messages that a member still has to confirm. Everything
// about where somebody is, saved places and photos are left out on purpose.
const MAIN_LISTS = new Set(
  [
    keys.myRequests,
    keys.inbox('pending'),
    keys.active('room'),
    keys.active('meeting'),
    keys.active('rental'),
    keys.active('location'),
    keys.meetingSettings,
    keys.rooms,
    keys.items,
    keys.folder(null),
    keys.shared,
    keys.usage,
    keys.accounts,
    keys.messages,
    keys.notifications,
    keys.unread,
  ].map(hashKey),
);

export interface PackedList {
  key: QueryKey;
  data: unknown;
}

export function packLists(client: QueryClient): PackedList[] {
  return client
    .getQueryCache()
    .getAll()
    .filter((query) => query.state.data !== undefined && MAIN_LISTS.has(query.queryHash))
    .map((query) => ({ key: query.queryKey, data: query.state.data }));
}

// Loads the main lists again that have changed while another page was in front, so that
// the next start has them as they are now. Returns whether there were any.
export async function refreshLists(client: QueryClient): Promise<boolean> {
  const outdated = client.getQueryCache().findAll({
    // Without a function, it is a list from the last start that nobody has looked at since.
    predicate: ({ queryHash, state, options }) =>
      MAIN_LISTS.has(queryHash) && state.isInvalidated && Boolean(options.queryFn),
  });
  await Promise.all(outdated.map(({ queryKey }) => client.refetchQueries({ queryKey, exact: true })));
  return outdated.length > 0;
}

// Puts the lists back as outdated: each is loaded again when it is shown.
export function unpackLists(client: QueryClient, lists: PackedList[]): void {
  for (const { key, data } of lists) {
    if (client.getQueryData(key) === undefined) client.setQueryData(key, data, { updatedAt: 0 });
  }
}

// The newest copy of one row among the lists whose name starts with `prefix`.
// Its age is 0 when the list is known to be outdated, so it is loaded again.
export function rowInLists<T extends { id: string }>(
  client: QueryClient,
  prefix: QueryKey,
  id: string,
): { row: T; at: number } | null {
  const lists = client
    .getQueryCache()
    .findAll({ queryKey: prefix })
    .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt);
  for (const { state } of lists) {
    const row = Array.isArray(state.data) ? (state.data as T[]).find((r) => r.id === id) : undefined;
    if (row) return { row, at: state.isInvalidated ? 0 : state.dataUpdatedAt };
  }
  return null;
}
