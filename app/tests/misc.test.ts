import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { accountText, deviceText, featureText, nameOf } from '../src/lib/account-text.ts';
import { normalizeUsername, USERNAME_PATTERN, usernameToEmail } from '../src/lib/config.ts';
import { AppError, errorCode, errorMessage, toAppError } from '../src/lib/errors.ts';
import { passwordFromBytes } from '../src/lib/passwords.ts';

describe('errors', () => {
  it('uses the text of database errors', () => {
    const e = toAppError({ code: 'P0001', message: 'room_conflict', details: '1 approved visit(s) overlap this time.' });
    assert.equal(e.code, 'room_conflict');
    assert.equal(e.message, '1 approved visit(s) overlap this time.');
    assert.equal(toAppError({ code: 'P0001', message: 'not_pending', details: null }).message, 'Not pending.');
  });

  it('explains network and sign-in problems', () => {
    assert.equal(errorCode({ message: 'TypeError: Network request failed' }), 'network');
    assert.equal(errorCode({ name: 'AuthRetryableFetchError', message: '' }), 'network');
    assert.equal(errorMessage({ code: 'invalid_credentials', message: 'Invalid login credentials' }), 'Wrong username or password.');
    assert.equal(errorCode({ code: '23505', message: 'duplicate key value' }), 'name_taken');
    assert.equal(errorCode({ code: 'PGRST116', message: 'JSON object requested' }), 'not_found');
  });

  it('says when the server lacks what this app needs', () => {
    for (const code of ['PGRST200', 'PGRST202']) {
      const e = toAppError({ code, message: 'Could not find it in the schema cache' });
      assert.equal(e.code, 'old_server');
      assert.match(e.message, /older than this app/);
    }
  });

  it('keeps app errors and handles odd values', () => {
    const e = new AppError('x', 'y');
    assert.equal(toAppError(e), e);
    assert.equal(errorMessage('plain'), 'plain');
    assert.equal(errorCode(undefined), 'error');
  });
});

describe('usernames', () => {
  it('maps usernames to sign-in addresses', () => {
    assert.equal(normalizeUsername('  Alice.B '), 'alice.b');
    assert.equal(usernameToEmail('Alice.B'), 'alice.b@pizzicato.invalid');
    assert.ok(USERNAME_PATTERN.test('bob_2'));
    assert.ok(!USERNAME_PATTERN.test('ab'));
    assert.ok(!USERNAME_PATTERN.test('-bob'));
  });
});

describe('passwords', () => {
  it('uses only readable characters', () => {
    const bytes = new Uint8Array(256).map((_, i) => i);
    const password = passwordFromBytes(bytes, 40);
    assert.equal(password.length, 40);
    assert.match(password, /^[a-km-zA-HJ-NP-Z2-9]+$/);
  });

  it('skips biased bytes', () => {
    assert.equal(passwordFromBytes(new Uint8Array([255, 254, 0]), 12), 'a');
  });
});

describe('account text', () => {
  it('describes the device and functions', () => {
    const now = new Date('2026-12-23T10:00:00Z');
    assert.equal(deviceText({ device: null }), 'Not signed in');
    const device = { device_name: 'Pixel 9', signed_in_at: '2026-12-20T10:00:00Z', last_seen_at: '2026-12-23T09:55:00Z', app_version: null };
    assert.equal(deviceText({ device }, now), 'On Pixel 9 · seen 5 min ago');
    assert.equal(deviceText({ device: { ...device, app_version: '1.0.2' } }, now), 'On Pixel 9 · seen 5 min ago · version\u00a01.0.2');
    assert.equal(featureText({ features: ['files', 'meetings', 'rooms'] }), 'Rooms, Meetings, Files');
    assert.equal(featureText({ features: [] }), 'No functions');
  });

  it('shows a nickname, and the name behind it to the owner', () => {
    const alice = { display_name: 'Alice', username: 'alice' };
    assert.deepEqual([nameOf(alice), accountText(alice)], ['Alice', '@alice']);
    assert.deepEqual([nameOf({ ...alice, nickname: null }), accountText({ ...alice, nickname: null })], ['Alice', '@alice']);
    assert.deepEqual([nameOf({ ...alice, nickname: 'Ally' }), accountText({ ...alice, nickname: 'Ally' })], ['Ally', 'Alice · @alice']);
  });
});
