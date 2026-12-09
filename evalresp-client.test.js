'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildEvalrespUrl, parseEvalrespComplex, deconvolvePackedSpectrum } = require('./evalresp-client');

test('Evalresp URL requests full acceleration response on exact linear FFT bins', () => {
  const url = new URL(buildEvalrespUrl({
    network: 'KO', station: 'BNN', location: '--', channel: 'HHZ',
    time: '2026-12-07T19:00:00', sampleRate: 100, fftLength: 1024
  }));
  assert.equal(url.searchParams.get('output'), 'cs');
  assert.equal(url.searchParams.get('units'), 'acc');
  assert.equal(url.searchParams.get('spacing'), 'lin');
  assert.equal(url.searchParams.get('nfreq'), '512');
  assert.equal(url.searchParams.get('minfreq'), String(100 / 1024));
});

test('Evalresp complex response rows are parsed and frequency bins are checked', () => {
  const rows = parseEvalrespComplex('# frequency real imaginary\n1 2 0\n2 0 3\n3 -4 0\n', 3, 1);
  assert.deepEqual(rows, [
    { frequency: 1, real: 2, imag: 0 },
    { frequency: 2, real: 0, imag: 3 },
    { frequency: 3, real: -4, imag: 0 }
  ]);
  assert.throws(() => parseEvalrespComplex('1 2 0\n3 4 0\n', 3, 1), /frekans/);
});

test('full complex response deconvolution divides packed FFT by response', () => {
  const n = 16;
  const packed = new Float32Array(n);
  packed[1] = 4;
  packed[n - 1] = 6;
  const rows = Array.from({ length: n / 2 }, (_, i) => ({ frequency: i + 1, real: 2, imag: 0 }));
  const out = deconvolvePackedSpectrum(packed, rows, 16, {
    lowCut: 0, lowPass: 0.1, highPass: 7.9, highCut: 8.1
  });
  assert.equal(out[1], 2);
  assert.equal(out[n - 1], 3);
  assert.equal(out[0], 0);
});
