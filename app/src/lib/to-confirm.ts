// Which messages still cover the app of a member (see messages.ts).
import type { Message } from './types.ts';

/** One that the background check has found, and when, on this phone's clock. */
export interface Arrived extends Message {
  found: number;
}

export const isOpen = (message: Message) => message.recipients.some((r) => !r.confirmed_at);

/** The oldest comes first. */
export function messagesToConfirm({
  known,
  knownAt,
  found,
  done,
}: {
  /** What the server has said last. */
  known: Message[];
  /** When that was, or 0. */
  knownAt: number;
  found: Arrived[];
  /** Confirmed on this phone. The server may not know about these yet. */
  done: string[];
}): Message[] {
  // What was found counts until the server has given a newer list. Without a connection, that can take long.
  const early = found.filter((message) => message.found > knownAt && !known.some(({ id }) => id === message.id));
  return [...early, ...known]
    .filter((message) => isOpen(message) && !done.includes(message.id))
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
}
