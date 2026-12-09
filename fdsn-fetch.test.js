'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchFdsnFromProviders } = require('./fdsn-fetch');

const providers = [{ name: 'A', base: 'http://a' }, { name: 'B', base: 'http://b' }, { name: 'C', base: 'http://c' }];
const ok = text => ({ ok: true, status: 200, text: async () => text, arrayBuffer: async () => Buffer.from(text) });
const delayed = (ms, value, signal) => new Promise((resolve, reject) => {
  const t = setTimeout(() => resolve(value), ms);
  signal && signal.addEventListener('abort', () => { clearTimeout(t); reject(new Error('aborted')); });
});

test('sequential fallback uses the next provider after a failure', async () => {
  const seen = [];
  const fetchImpl = async url => { seen.push(url); return url.startsWith('http://a') ? { ok: false, status: 503, text: async () => 'down' } : ok('DATA'); };
  const result = await fetchFdsnFromProviders('station', 'x=1', providers, {}, fetchImpl);
  assert.equal(result.provider, 'B');
  assert.equal(result.data, 'DATA');
  assert.equal(seen.length, 2);
});

test('hedged fetch starts the next provider when the first is slow and the fastest wins', async () => {
  const fetchImpl = async (url, { signal }) => url.startsWith('http://a')
    ? delayed(400, ok('SLOW'), signal)
    : delayed(10, ok('FAST'), signal);
  const t0 = Date.now();
  const result = await fetchFdsnFromProviders('dataselect', 'x=1', providers, { hedgeMs: 50, timeoutMs: 5000 }, fetchImpl);
  assert.equal(result.data, 'FAST');
  assert.equal(result.provider, 'B');
  assert.ok(Date.now() - t0 < 300, 'should not wait for the slow provider');
});

test('hedged fetch moves on immediately when a provider fails and reports all errors if all fail', async () => {
  const fetchImpl = async () => ({ ok: false, status: 500, text: async () => 'boom' });
  await assert.rejects(
    fetchFdsnFromProviders('station', 'x=1', providers, { hedgeMs: 1000 }, fetchImpl),
    err => err.status === 502 && err.details.length === 3 && /HTTP 500/.test(err.message));
});

test('empty bodies are rejected unless allowEmpty is set', async () => {
  const fetchImpl = async () => ok('');
  await assert.rejects(fetchFdsnFromProviders('availability', 'x=1', [providers[0]], {}, fetchImpl), /boş yanıt/);
  const result = await fetchFdsnFromProviders('availability', 'x=1', [providers[0]], { allowEmpty: true }, fetchImpl);
  assert.equal(result.data, '');
});
