'use strict';

// Authenticated relay + conservative STA/LTA candidate engine.
// This process does NOT connect to AFAD/KOERI and does NOT decode MiniSEED/SeedLink.
// An independently authorized provider adapter must decode, calibrate and POST samples.

const http = require('node:http');
const crypto = require('node:crypto');
const { WebSocketServer, WebSocket } = require('ws');
const { StationEngine } = require('./station-core');
const fs = require('node:fs');
const path = require('node:path');
try { for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) { const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/); if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, ''); } } catch {}

const PORT = Number(process.env.PORT || 8787);
const INGEST_TOKEN = process.env.STATION_INGEST_TOKEN || '';
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean);
const MAX_BODY = 1024 * 1024;
const clients = new Set();
const engine = new StationEngine();
let lastPacketAt = null;
let packetsForwarded = 0;
let rejectedPackets = 0;

function sendJson(res, status, body) {
  const data = Buffer.from(JSON.stringify(body));
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': data.length,
    'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(data);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0, chunks = [], oversized = false;
    req.on('data', chunk => { size += chunk.length; if (size > MAX_BODY) { oversized = true; chunks = []; return; } if (!oversized) chunks.push(chunk); });
    req.on('end', () => oversized ? reject(new Error('BODY_TOO_LARGE')) : resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
function tokenMatches(req) {
  if (!INGEST_TOKEN || INGEST_TOKEN.length < 32) return false;
  const auth = String(req.headers.authorization || '');
  const supplied = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const a = Buffer.from(supplied), b = Buffer.from(INGEST_TOKEN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function broadcast(frame) {
  const data = JSON.stringify(frame);
  for (const ws of clients) if (ws.readyState === WebSocket.OPEN) {
    if (ws.bufferedAmount > 2 * 1024 * 1024) { ws.close(1013, 'client too slow'); clients.delete(ws); continue; }
    ws.send(data);
  }
  packetsForwarded++;
  lastPacketAt = Date.now();
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (req.method === 'GET' && url.pathname === '/health') {
    return sendJson(res, 200, { ok: true, service: 'marmara-pulse-station-bridge', mode: 'authorized-normalized-waveform-relay',
      providerConnected: false, websocketPath: '/ws/stations', connectedClients: clients.size, packetsForwarded, rejectedPackets, lastPacketAt });
  }
  if (req.method === 'POST' && url.pathname === '/station-ingest') {
    if (!INGEST_TOKEN || INGEST_TOKEN.length < 32) return sendJson(res, 503, { ok: false, error: 'STATION_INGEST_TOKEN must be configured with at least 32 characters.' });
    if (!tokenMatches(req)) return sendJson(res, 401, { ok: false, error: 'Unauthorized' });
    let frame;
    try { frame = JSON.parse(await readBody(req)); }
    catch (err) { return sendJson(res, err.message === 'BODY_TOO_LARGE' ? 413 : 400, { ok: false, error: 'Invalid or oversized JSON body.' }); }
    if (!frame || frame.type !== 'waveform') { rejectedPackets++; return sendJson(res, 422, { ok: false, error: 'Only normalized waveform packets are accepted. Catalog events/status/trigger claims are not waveform data.' }); }
    const result = engine.ingest(frame);
    if (result.error) { rejectedPackets++; return sendJson(res, 422, { ok: false, error: result.error }); }
    const p = result.packet;
    broadcast({ type: 'waveform', station: p.station, timestamp: p.timestamp, sampleRate: p.sampleRate,
      unit: 'g', calibrated: true, responseCorrected: true, samples: p.samplesG });
    if (result.candidate) broadcast(result.candidate);
    return sendJson(res, 202, { ok: true, station: p.stationId, metrics: result.metrics,
      candidate: !!result.candidate, connectedClients: clients.size });
  }
  return sendJson(res, 404, { ok: false, error: 'Not found' });
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024, perMessageDeflate: false });
server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname !== '/ws/stations') { socket.write('HTTP/1.1 404 Not Found\r\n\r\n'); socket.destroy(); return; }
  const origin = String(req.headers.origin || '');
  if ((ALLOWED_ORIGINS.length && !ALLOWED_ORIGINS.includes(origin)) || (process.env.NODE_ENV === 'production' && !ALLOWED_ORIGINS.length)) { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy(); return; }
  wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req));
});
wss.on('connection', ws => {
  clients.add(ws);
  ws.send(JSON.stringify({ type: 'status', ok: true, message: 'Relay connected; upstream provider is NOT connected by this service.' }));
  ws.on('close', () => clients.delete(ws));
  ws.on('error', () => clients.delete(ws));
});
server.listen(PORT, '0.0.0.0', () => {
  console.log(`MARMARA PULSE station bridge listening on :${PORT}`);
  console.log(`WebSocket: ws://localhost:${PORT}/ws/stations`);
  console.log(`Ingest: POST http://localhost:${PORT}/station-ingest`);
  if (!INGEST_TOKEN || INGEST_TOKEN.length < 32) console.warn('WARNING: configure a random STATION_INGEST_TOKEN of at least 32 characters.');
});
function shutdown() { for (const ws of clients) ws.close(1001, 'server shutdown'); server.close(() => process.exit(0)); setTimeout(() => process.exit(1), 5000).unref(); }
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
