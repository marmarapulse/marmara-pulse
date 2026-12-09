'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { isStaleWaveformError } = require('./seedlink-errors');

test('stale upstream waveform is classified as an expected drop, not a calibration fault', () => {
  assert.equal(isStaleWaveformError(new Error('Paket zaman damgası 30 saniyeden eski.')), true);
  assert.equal(isStaleWaveformError('Paket zaman damgası 60 saniyeden eski.'), true);
});
test('real calibration and continuity failures are not hidden as stale drops', () => {
  assert.equal(isStaleWaveformError(new Error('StationXML yanıtı bulunamadı.')), false);
  assert.equal(isStaleWaveformError(new Error('İstasyon zaman damgası geriye gidiyor.')), false);
});
