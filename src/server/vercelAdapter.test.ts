import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { readJsonBody, type VercelRequestLike } from './vercelAdapter.js';

const request = (body: unknown) => ({ body } as VercelRequestLike);
test('body adapter accepts parsed objects, JSON strings and buffers', async () => {
  for (const body of [{ query: 'test' }, '{"query":"test"}', Buffer.from('{"query":"test"}')]) {
    assert.deepEqual(await readJsonBody(request(body)), { query: 'test' });
  }
});
test('body adapter rejects malformed JSON', async () => {
  await assert.rejects(readJsonBody(request('{broken')));
  await assert.rejects(readJsonBody(Readable.from(['{broken']) as unknown as VercelRequestLike));
});
test('body adapter enforces size limits on pre-parsed and streaming requests', async () => {
  const oversized = 'x'.repeat(262145);
  for (const body of [oversized, Buffer.from(oversized), { text: oversized }]) {
    await assert.rejects(readJsonBody(request(body)), /too large/);
  }
  await assert.rejects(readJsonBody(Readable.from([oversized]) as unknown as VercelRequestLike), /too large/);
});
