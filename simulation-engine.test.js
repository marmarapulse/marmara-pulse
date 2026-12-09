'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { simulateEarthquake, haversineKm } = require('./simulation-engine');

test('simülasyon deterministiktir ve sentetik olduğunu açıkça işaretler', () => {
  const a = simulateEarthquake({ seed: 42, stationCount: 3 });
  const b = simulateEarthquake({ seed: 42, stationCount: 3 });
  assert.equal(a.isLiveData, false);
  assert.equal(a.kind, 'synthetic-earthquake-simulation');
  assert.deepEqual(a.traces[0].samples, b.traces[0].samples);
});

test('her istasyonda P varışı S varışından öncedir', () => {
  const result = simulateEarthquake({ stationCount: 8 });
  for (const trace of result.traces) {
    assert.ok(trace.pArrivalSec < trace.sArrivalSec);
    assert.equal(trace.samples.length, result.sampleRate * result.durationSec);
  }
});

test('haversine uzaklığı aynı nokta için sıfırdır', () => {
  assert.equal(haversineKm({lat:40,lon:29},{lat:40,lon:29}), 0);
});

test('geçersiz bölge, derinlik, büyüklük ve örnekleme hızı reddedilir', () => {
  assert.throws(() => simulateEarthquake({ lat: 50 }), RangeError);
  assert.throws(() => simulateEarthquake({ depthKm: 100 }), RangeError);
  assert.throws(() => simulateEarthquake({ magnitude: 9 }), RangeError);
  assert.throws(() => simulateEarthquake({ sampleRate: 10 }), RangeError);
});
