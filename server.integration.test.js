'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');
const WebSocket = require('ws');

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}
async function waitHealth(url, child) {
  const until = Date.now() + 8000;
  while (Date.now() < until) {
    if (child.exitCode !== null) throw new Error('main server exited before health check');
    try { const response = await fetch(url); if (response.ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('main server health timeout');
}
function post(url, token, body) {
  return fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

test('production server.js authenticates ingest and relays calibrated waveforms to /ws/stations clients', { timeout: 20000 }, async t => {
  const port = await freePort();
  const token = 'main-server-test-' + 'x'.repeat(48);
  const child = spawn(process.execPath, [path.join(__dirname, 'server.js')], {
    cwd: __dirname,
    env: { ...process.env, PORT: String(port), STATION_INGEST_TOKEN: token,
      ALLOWED_ORIGINS: 'http://allowed.test', MARMARA_TEST_MODE: '1' },
    stdio: ['ignore', 'ignore', 'pipe']
  });
  t.after(() => { if (child.exitCode === null) child.kill('SIGTERM'); });
  const base = `http://127.0.0.1:${port}`;
  await waitHealth(`${base}/health`, child);

  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/stations`, { headers: { Origin: 'http://allowed.test' } });
  t.after(() => { try { ws.close(); } catch {} });
  const first = await new Promise((resolve, reject) => {
    ws.once('message', data => resolve(JSON.parse(data.toString())));
    ws.once('error', reject);
  });
  assert.equal(first.type, 'status');

  const healthConnected = await (await fetch(`${base}/station-health`)).json();
  assert.equal(healthConnected.connectedClients, 1);

  const noAuth = await fetch(`${base}/station-ingest`, { method: 'POST', body: '{}' });
  assert.equal(noAuth.status, 401);
  const invalid = await post(`${base}/station-ingest`, token, {
    type: 'waveform', station: { network: 'KO', code: 'TEST', lat: 40.7, lon: 29 },
    timestamp: Date.now(), sampleRate: 100, unit: 'counts', calibrated: true, responseCorrected: true,
    samples: Array(100).fill(1)
  });
  assert.equal(invalid.status, 422);

  const relayedPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('main server waveform relay timeout')), 3000);
    ws.once('message', data => { clearTimeout(timer); resolve(JSON.parse(data.toString())); });
  });
  const accepted = await post(`${base}/station-ingest`, token, {
    type: 'waveform', station: { network: 'KO', code: 'TEST', lat: 40.7, lon: 29 },
    timestamp: Date.now() - 500, sampleRate: 100, unit: 'g', calibrated: true, responseCorrected: true,
    samples: Array(100).fill(0.0001)
  });
  assert.equal(accepted.status, 202);
  const relayed = await relayedPromise;
  assert.equal(relayed.type, 'waveform');
  assert.equal(relayed.unit, 'g');
  assert.equal(relayed.station.code, 'TEST');
  assert.equal(relayed.calibrated, true);
  assert.equal(relayed.responseCorrected, true);

  const closed = new Promise(resolve => ws.once('close', resolve));
  ws.close();
  await closed;
  const until = Date.now() + 2000;
  let clients = 1;
  while (Date.now() < until && clients !== 0) {
    clients = (await (await fetch(`${base}/station-health`)).json()).connectedClients;
    if (clients) await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.equal(clients, 0);
});
