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


test('verified Marmara reference station inventory is present and clearly marked non-live', () => {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  for (const code of ['ADVT','YLV','YLVH','YKBL','BOZB','BUAD','KRTK','SIVR','TESV','TUZL','SIVA','3429','5906','3428','3415','5917','IZN']) {
    assert.match(html, new RegExp(`code:'${code}'`), `missing station ${code}`);
  }
  assert.match(html, /Bunlar canlı akış kaydı değildir/);
  assert.match(html, /recordType:'reference'/);
});
