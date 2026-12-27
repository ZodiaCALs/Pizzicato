import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { toAppError } from '../src/lib/errors.ts';
import { request } from '../src/lib/request.ts';
import { t as texts } from '../src/text/index.ts';

const { network, server: trouble } = texts.errors;

// The library the app uses, talking to a server that has all kinds of trouble.
describe('requests', () => {
  let answer: (response: ServerResponse) => void;
  let asked = 0;
  let address = '';
  let client: SupabaseClient;
  const server = createServer((_, response) => {
    asked += 1;
    answer(response);
  });

  before(async () => {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    client = createClient(address, 'key', { db: { retry: false }, global: { fetch: request } });
  });
  after(() => {
    server.closeAllConnections();
    server.close();
  });

  async function failure() {
    const { error, status } = await client.from('rooms').select('*');
    assert.ok(error);
    const { code, message } = toAppError(error, status);
    return { code, message };
  }

  it('passes on what the server answers', async () => {
    answer = (r) => r.setHeader('content-type', 'application/json').end('[{"id":"a"}]');
    assert.deepEqual((await client.from('rooms').select('*')).data, [{ id: 'a' }]);
    answer = (r) => r.writeHead(400).end('{"code":"P0001","message":"not_pending","details":"Already answered."}');
    assert.deepEqual(await failure(), { code: 'not_pending', message: 'Already answered.' });
  });

  it('tells a server in trouble from a missing connection, and asks only once', async () => {
    for (const status of [402, 500, 503, 540]) {
      answer = (r) => r.writeHead(status).end('<html></html>');
      asked = 0;
      assert.deepEqual(await failure(), { code: 'network', message: trouble });
      assert.equal(asked, 1);
    }
    answer = (r) => r.destroy();
    assert.deepEqual(await failure(), { code: 'network', message: network });
  });

  it('notices a connection that breaks while the answer is read', async () => {
    answer = (r) => {
      r.writeHead(200, { 'content-length': 100 }).write('[{"id":');
      setTimeout(() => r.destroy(), 50);
    };
    assert.deepEqual(await failure(), { code: 'network', message: network });
  });

  it('gives up on a silent connection, later for photos and parts of files', async (t) => {
    const limits: number[] = [];
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    t.mock.method(AbortSignal, 'timeout', (ms: number) => {
      limits.push(ms);
      return timeout(50);
    });
    answer = () => undefined;
    assert.deepEqual(await failure(), { code: 'timeout', message: network });
    await client.from('items').select('*, photo:item_photos(updated_at)');
    await client.from('item_photos').select('data_base64');
    await client.rpc('read_file_chunk', {});
    await client.rpc('put_file_chunk', {});
    assert.deepEqual(limits, [15_000, 15_000, 120_000, 120_000, 120_000]);
  });

  it('says why an account could not be created', async () => {
    const create = async () => {
      const { error, response } = await client.functions.invoke('admin-accounts', { body: {} });
      return toAppError(error.context ?? error, response?.status ?? 0).message;
    };
    answer = (r) => r.writeHead(503).end();
    assert.equal(await create(), trouble);
    answer = (r) => r.destroy();
    assert.equal(await create(), network);
  });
});
