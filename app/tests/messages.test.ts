import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { messagesToConfirm } from '../src/lib/to-confirm.ts';
import type { Message } from '../src/lib/types.ts';

const message = (id: string, minute: number, confirmed = false): Message => ({
  id,
  body: `Text ${id}`,
  created_at: `2026-12-30T10:${String(minute).padStart(2, '0')}:00Z`,
  recipients: [{ user_id: 'me', confirmed_at: confirmed ? '2026-12-30T11:00:00Z' : null, user: null }],
});
const foundAt = (time: number, m: Message) => ({ ...m, found: time });
const shown = (state: Partial<Parameters<typeof messagesToConfirm>[0]>) =>
  messagesToConfirm({ known: [], knownAt: 0, found: [], done: [], ...state }).map(({ id }) => id);

describe('messages that cover the app', () => {
  it('are those that are not confirmed, the oldest first', () => {
    assert.deepEqual(shown({ known: [message('new', 9), message('old', 3), message('done', 1, true)] }), ['old', 'new']);
    assert.deepEqual(shown({}), []);
  });

  it('go away as soon as they are confirmed on this phone, before the server knows', () => {
    assert.deepEqual(shown({ known: [message('b', 2), message('a', 1)], done: ['a'] }), ['b']);
    assert.deepEqual(shown({ found: [foundAt(5, message('a', 1))], done: ['a'] }), []);
  });

  it('are there from the background check until the server gives a newer list, however long that takes', () => {
    const found = [foundAt(500, message('a', 4))];
    assert.deepEqual(shown({ found }), ['a']); // nothing was ever loaded
    assert.deepEqual(shown({ found, knownAt: 400, known: [message('b', 1)] }), ['b', 'a']); // the last list is older
    assert.deepEqual(shown({ found, knownAt: 600 }), []); // the owner has deleted it
  });

  it('are shown once, and as the server knows them', () => {
    const found = [foundAt(500, message('a', 4))];
    assert.deepEqual(shown({ found, knownAt: 600, known: [message('a', 4)] }), ['a']);
    assert.deepEqual(shown({ found, knownAt: 400, known: [message('a', 4, true)] }), []);
  });
});
