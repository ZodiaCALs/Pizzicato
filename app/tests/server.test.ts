import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { chooseServer, isSecretKey, SUPABASE_KEY } from '../src/lib/config.ts';

const file = JSON.parse(readFileSync(new URL('../server.json', import.meta.url), 'utf8')) as Record<string, string>;

describe("the app's server", () => {
  const mine = { url: 'https://mine.supabase.co/', publishableKey: 'sb_publishable_mine' };

  it('is the one in server.json', () => {
    const expected = { url: 'https://mine.supabase.co', publishableKey: 'sb_publishable_mine' };
    assert.deepEqual(chooseServer({}, mine), expected);
    // GitHub passes a variable that is not set as an empty text.
    assert.deepEqual(chooseServer({ url: '', publishableKey: '' }, mine), expected);
  });

  it('is another one if the build names it', () => {
    const other = { url: ' http://127.0.0.1:54321// ', publishableKey: 'sb_publishable_other\n' };
    assert.deepEqual(chooseServer(other, mine), { url: 'http://127.0.0.1:54321', publishableKey: 'sb_publishable_other' });
  });

  it('never mixes the address of one with the key of another', () => {
    assert.deepEqual(chooseServer({ url: 'https://other.supabase.co' }, mine), {
      url: 'https://other.supabase.co',
      publishableKey: '',
    });
    assert.deepEqual(chooseServer({ url: '', publishableKey: 'sb_publishable_other' }, mine), {
      url: '',
      publishableKey: 'sb_publishable_other',
    });
  });
});

describe('secret keys', () => {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const olderKey = (role: string) => [part({ alg: 'HS256' }), part({ role, note: '???>>>' }), 'signature'].join('.');

  it('are recognized, new and old', () => {
    assert.ok(isSecretKey('sb_secret_' + 'x'.repeat(8)));
    assert.ok(isSecretKey(` ${'sb_secret_' + 'x'.repeat(8)}`));
    assert.ok(isSecretKey(olderKey('service_role')));
  });

  it('are not confused with public ones', () => {
    for (const key of ['', 'sb_publishable_mine', olderKey('anon'), 'a.b.c', 'https://mine.supabase.co']) {
      assert.ok(!isSecretKey(key), key);
    }
  });

  it('are not in this app', () => {
    for (const value of [SUPABASE_KEY, ...Object.values(file)]) assert.ok(!isSecretKey(value));
  });
});

describe('server.json', () => {
  it('has both values, or none yet', () => {
    assert.deepEqual(Object.keys(file), ['url', 'publishableKey']);
    if (!file.url && !file.publishableKey) return;
    assert.match(file.url, /^https:\/\/[a-z0-9.-]+\/?$/);
    assert.match(file.publishableKey, /^(sb_publishable_|eyJ)\S+$/);
  });
});
