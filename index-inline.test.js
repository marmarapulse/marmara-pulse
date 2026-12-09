'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

test('main browser application inline JavaScript parses without syntax errors', () => {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1]).filter(source => source.trim());
  assert.ok(scripts.length, 'index.html must contain its application script');
  for (let i = 0; i < scripts.length; i++) {
    const result = spawnSync(process.execPath, ['--check', '--input-type=commonjs'], {
      input: scripts[i], encoding: 'utf8'
    });
    assert.equal(result.status, 0, `inline script ${i + 1} has a syntax error:\n${result.stderr || result.stdout}`);
  }
});


test('dashboard does not present an unverified static station inventory as operational data', () => {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /referenceInventory|referenceStations|recordType:'reference'/);
  assert.match(html, /Yalnızca gerçek dalga paketi alınmış istasyonlar listelenir/);
  assert.match(html, /id="stationRows"/);
});

test('catalog exposes time-window, magnitude, source and sorting controls', () => {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  for (const id of ['catalogHours','magnitudeFilter','catalogSource','catalogSort']) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  assert.match(html, /\/catalog\?hours=/);
});

test('P-phase candidate diagnostics are visible and explicitly experimental', () => {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  assert.match(html, /phaseAnalysisPanel/);
  assert.match(html, /P-fazı ilk varış ve olay adayı/);
  assert.match(html, /uzman doğrulaması/);
});
