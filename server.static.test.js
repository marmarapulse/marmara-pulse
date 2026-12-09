'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const http = require('node:http');

async function freePort() {
  const s = net.createServer();
  await new Promise((resolve, reject) => s.once('error', reject).listen(0, '127.0.0.1', resolve));
  const p = s.address().port;
  await new Promise(resolve => s.close(resolve));
  return p;
}
function get(url, headers = {}) {
  return new Promise((resolve, reject) => {
    http.get(url, { headers }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    }).on('error', reject);
  });
}

test('server serves compressed cached static files, ETag 304, config and SSE headers', { timeout: 20000 }, async t => {
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(__dirname, 'server.js')], {
    cwd: __dirname, env: { ...process.env, PORT: String(port), MARMARA_TEST_MODE: '1', GOOGLE_CLIENT_ID: 'test-client-id.apps.googleusercontent.com' },
    stdio: ['ignore', 'ignore', 'pipe']
  });
  t.after(() => { if (child.exitCode === null) child.kill('SIGTERM'); });
  const base = `http://127.0.0.1:${port}`;
  const until = Date.now() + 8000;
  for (;;) {
    try { const r = await get(`${base}/health`); if (r.status === 200) break; } catch {}
    if (Date.now() > until) throw new Error('server did not start');
    await new Promise(r => setTimeout(r, 100));
  }

  const html = fs.readFileSync(path.join(__dirname, 'index.html'));
  const gz = await get(`${base}/`, { 'Accept-Encoding': 'gzip' });
  assert.equal(gz.status, 200);
  assert.equal(gz.headers['content-encoding'], 'gzip');
  assert.ok(gz.body.length < html.length / 2, 'gzip should shrink index.html substantially');
  assert.deepEqual(zlib.gunzipSync(gz.body), html);

  const br = await get(`${base}/`, { 'Accept-Encoding': 'br, gzip' });
  assert.equal(br.headers['content-encoding'], 'br');
  assert.deepEqual(zlib.brotliDecompressSync(br.body), html);

  const plain = await get(`${base}/`);
  assert.equal(plain.headers['content-encoding'], undefined);
  assert.equal(plain.body.length, html.length);

  const cond = await get(`${base}/`, { 'If-None-Match': gz.headers.etag });
  assert.equal(cond.status, 304);

  const sw = await get(`${base}/sw.js`);
  assert.equal(sw.status, 200);
  assert.equal(sw.headers['service-worker-allowed'], '/');
  assert.equal((await get(`${base}/favicon.ico`)).status, 204);

  const cfg = JSON.parse((await get(`${base}/config`)).body.toString());
  assert.equal(cfg.googleClientId, 'test-client-id.apps.googleusercontent.com');

  // SSE: proxy-buffering opt-out header, retry hint, then snapshot + status events.
  const sse = await new Promise((resolve, reject) => {
    const req = http.get(`${base}/stream`, res => {
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', c => { buf += c; if (buf.includes('event: snapshot') && buf.includes('event: status')) { req.destroy(); resolve({ headers: res.headers, buf }); } });
    });
    req.on('error', err => { if (err.code !== 'ECONNRESET') reject(err); });
    setTimeout(() => reject(new Error('SSE timeout')), 5000);
  });
  assert.equal(sse.headers['x-accel-buffering'], 'no');
  assert.match(sse.headers['content-type'], /text\/event-stream/);
  assert.ok(sse.buf.startsWith('retry: 3000'));
});
