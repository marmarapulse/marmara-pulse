'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');
const WebSocket = require('ws');

async function freePort() {
  const s = net.createServer();
  await new Promise((resolve, reject) => s.once('error', reject).listen(0, '127.0.0.1', resolve));
  const p = s.address().port;
  await new Promise(resolve => s.close(resolve));
  return p;
}
async function waitHealth(url, child) {
  const until = Date.now() + 8000;
  while (Date.now() < until) {
    if (child.exitCode !== null) throw new Error('station bridge exited before health check');
    try { const r = await fetch(url); if (r.ok) return r.json(); } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('station bridge health timeout');
}
function post(url, token, body) {
  return fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

test('bridge auth, invalid packets, waveform relay and WebSocket disconnect', { timeout: 20000 }, async t => {
  const port = await freePort();
  const token = 'test-token-' + 'x'.repeat(48);
  const child = spawn(process.execPath, [path.join(__dirname, 'station-bridge.js')], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: String(port), STATION_INGEST_TOKEN: token, ALLOWED_ORIGINS: 'http://allowed.test' },
    stdio: ['ignore', 'ignore', 'pipe']
  });
  t.after(() => { if (child.exitCode === null) child.kill('SIGTERM'); });
  const base = `http://127.0.0.1:${port}`;
  await waitHealth(`${base}/health`, child);

  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/stations`, { headers: { Origin: 'http://allowed.test' } });
  const firstMessage = await new Promise((resolve, reject) => {
    ws.once('message', data => resolve(JSON.parse(data.toString())));
    ws.once('error', reject);
  });
  assert.equal(firstMessage.type, 'status');

  const noAuth = await fetch(`${base}/station-ingest`, { method: 'POST', body: '{}' });
  assert.equal(noAuth.status, 401);
  const catalog = await post(`${base}/station-ingest`, token, { type: 'quake', station: {} });
  assert.equal(catalog.status, 422);
  const rawCounts = await post(`${base}/station-ingest`, token, {
    type: 'waveform', station: { network: 'KO', code: 'TST', lat: 40.7, lon: 29 },
    timestamp: Date.now(), sampleRate: 100, unit: 'counts', calibrated: true, responseCorrected: true,
    samples: Array(20).fill(1)
  });
  assert.equal(rawCounts.status, 422);

  const waveformPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('waveform relay timeout')), 3000);
    ws.once('message', data => { clearTimeout(timer); resolve(JSON.parse(data.toString())); });
  });
  const accepted = await post(`${base}/station-ingest`, token, {
    type: 'waveform', station: { network: 'KO', code: 'TST', lat: 40.7, lon: 29 },
    timestamp: Date.now(), sampleRate: 100, unit: 'g', calibrated: true, responseCorrected: true,
    samples: Array(20).fill(0.0001)
  });
  assert.equal(accepted.status, 202);
  const relayed = await waveformPromise;
  assert.equal(relayed.type, 'waveform');
  assert.equal(relayed.unit, 'g');

  const closed = new Promise(resolve => ws.once('close', resolve));
  ws.close();
  await closed;
  const until = Date.now() + 2000;
  let clients = 1;
  while (Date.now() < until && clients !== 0) {
    const h = await (await fetch(`${base}/health`)).json();
    clients = h.connectedClients;
    if (clients) await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.equal(clients, 0);
});
