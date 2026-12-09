'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { AsyncTtlCache } = require('./async-cache');

test('successful loads are cached for the TTL and reloaded afterwards', async () => {
  let t = 1000, calls = 0;
  const cache = new AsyncTtlCache({ ttlMs: 5000, failTtlMs: 1000, now: () => t });
  const load = async () => ++calls;
  assert.equal(await cache.get('k', load), 1);
  assert.equal(await cache.get('k', load), 1);
  t += 4999;
  assert.equal(await cache.get('k', load), 1);
  t += 2;
  assert.equal(await cache.get('k', load), 2);
});

test('concurrent callers share one in-flight load', async () => {
  let calls = 0;
  const cache = new AsyncTtlCache({ ttlMs: 5000 });
  const load = async () => { calls++; await new Promise(r => setTimeout(r, 20)); return 'v'; };
  const results = await Promise.all([cache.get('k', load), cache.get('k', load), cache.get('k', load)]);
  assert.deepEqual(results, ['v', 'v', 'v']);
  assert.equal(calls, 1);
});

test('failures are negatively cached so a broken upstream is not hammered', async () => {
  let t = 0, calls = 0;
  const cache = new AsyncTtlCache({ ttlMs: 5000, failTtlMs: 300000, now: () => t });
  const load = async () => { calls++; throw new Error('upstream down'); };
  await assert.rejects(cache.get('k', load), /upstream down/);
  await assert.rejects(cache.get('k', load), /upstream down/);
  await assert.rejects(cache.get('k', load), /upstream down/);
  assert.equal(calls, 1);
  t += 300001;
  await assert.rejects(cache.get('k', load), /upstream down/);
  assert.equal(calls, 2);
});

test('cache size is bounded and evicts the oldest entries', async () => {
  const cache = new AsyncTtlCache({ ttlMs: 60000, max: 3 });
  for (let i = 0; i < 6; i++) await cache.get('k' + i, async () => i);
  assert.ok(cache.size <= 3);
});
