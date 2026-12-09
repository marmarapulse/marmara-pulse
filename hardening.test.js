'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { StationEngine } = require('./station-core');
const { seedLinkHandshake, seedLinkHandshakePlan } = require('./seedlink-client');

test('station engine never throws on malformed packets (would crash the bridge process)', () => {
  const engine = new StationEngine();
  for (const bad of [null, undefined, 5, 'x', [], {}, { type: 'waveform' }, { type: 'waveform', station: null }, { type: 'waveform', station: 'KO.X' }]) {
    const result = engine.ingest(bad);
    assert.equal(typeof result.error, 'string');
  }
});

test('continuity is tracked under the same id when station.station is used instead of station.code', () => {
  const engine = new StationEngine();
  const mk = (timestamp) => ({ type: 'waveform', station: { network: 'KO', station: 'ABCD', lat: 40.7, lon: 29 },
    timestamp, sampleRate: 100, unit: 'g', calibrated: true, responseCorrected: true, samples: Array(100).fill(0.0001) });
  const now = Date.now();
  assert.ok(!engine.ingest(mk(now - 3000), now).error);
  // Overlapping/duplicated timestamp must be detected (previous state found under KO.ABCD).
  assert.match(engine.ingest(mk(now - 3000), now).error, /geriye|yinelen|çakış/);
  assert.ok(!engine.ingest(mk(now - 2000), now).error);
});

test('handshake plan groups commands per network so one rejected network can be skipped', () => {
  const plan = seedLinkHandshakePlan(['KO', 'TU', '6G_2013', 'bad network']);
  assert.deepEqual(plan.header, ['SLPROTO 4.0', 'USERAGENT marmara-pulse/2.2.3']);
  assert.deepEqual(plan.groups.map(g => g.network), ['KO', 'TU', '6G_2013']);
  for (const g of plan.groups) assert.deepEqual(g.commands, [`STATION ${g.network}_*`, 'SELECT *_*_*_Z:native', 'DATA']);
  // flat handshake stays consistent with the grouped plan
  const flat = seedLinkHandshake(['KO', 'TU']);
  assert.deepEqual(flat.slice(1, -1), [...plan.header.slice(0, 2), ...seedLinkHandshakePlan(['KO', 'TU']).groups.flatMap(g => g.commands)]);
});
