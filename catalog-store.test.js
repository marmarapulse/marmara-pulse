'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeAFAD, normalizeEMSC, normalizeEMSCRealtime, normalizeMany, QuakeStore } = require('./catalog-store');

const TEST_NOW = Date.parse('2026-12-07T11:00:00Z');
const afadRow = (over = {}) => ({ eventID: '111', date: '2026-12-07T10:00:00', latitude: '40.80', longitude: '29.00', depth: '8.5', magnitude: '4.1', location: 'Marmara Denizi', province: 'İstanbul', ...over });
const emscFeature = (over = {}) => ({ id: '20261207_0000001', type: 'Feature', geometry: { type: 'Point', coordinates: [29.01, 40.81, -9.0] },
  properties: { source_id: '999', time: '2026-12-07T10:00:20.0Z', mag: 4.2, depth: 9.0, flynn_region: 'SEA OF MARMARA', ...over } });

test('AFAD timestamps without zone are treated as UTC and bad rows are skipped, not fatal', () => {
  assert.equal(normalizeAFAD(afadRow()).time, '2026-12-07T10:00:00.000Z');
  const { records, skipped } = normalizeMany([afadRow(), afadRow({ date: 'not-a-date', eventID: '2' }), afadRow({ magnitude: 'x', eventID: '3' })], normalizeAFAD);
  assert.equal(records.length, 1);
  assert.equal(skipped, 2);
});

test('EMSC depth is positive kilometres even though GeoJSON z is negative', () => {
  assert.equal(normalizeEMSC(emscFeature()).depth, 9);
  const noProp = emscFeature(); delete noProp.properties.depth;
  assert.equal(normalizeEMSC(noProp).depth, 9);
});

test('EMSC realtime frames are parsed and filtered to the Turkey bounds', () => {
  const bounds = { minLat: 35.5, maxLat: 42.5, minLon: 25.5, maxLon: 45 };
  const inside = normalizeEMSCRealtime(JSON.stringify({ action: 'create', data: emscFeature() }), bounds);
  assert.equal(inside.source, 'EMSC');
  const outside = emscFeature(); outside.geometry.coordinates = [139.7, 35.6, -10];
  assert.equal(normalizeEMSCRealtime({ action: 'update', data: outside }, bounds), null);
  assert.equal(normalizeEMSCRealtime('garbage', bounds), null);
  assert.equal(normalizeEMSCRealtime({ action: 'create', data: { type: 'nope' } }, bounds), null);
});

test('same event from AFAD and EMSC merges; AFAD values win and an update is reported', () => {
  const store = new QuakeStore();
  const first = store.ingest([normalizeEMSC(emscFeature())], TEST_NOW);
  assert.equal(first.fresh.length, 1);
  const second = store.ingest([normalizeAFAD(afadRow())], TEST_NOW);
  assert.equal(second.fresh.length, 0);
  assert.equal(second.updated.length, 1);
  const q = store.values()[0];
  assert.equal(q.source, 'EMSC + AFAD');
  assert.equal(q.mag, 4.1);                       // AFAD magnitude took precedence
  assert.ok(q.id.startsWith('EMSC:'));            // canonical id stays stable for clients
  assert.equal(store.ingest([normalizeAFAD(afadRow())], TEST_NOW).updated.length, 0);   // unchanged re-poll is silent
});

test('a revised magnitude from the authoritative source is propagated as an update', () => {
  const store = new QuakeStore();
  store.ingest([normalizeAFAD(afadRow())], TEST_NOW);
  const revised = store.ingest([normalizeAFAD(afadRow({ magnitude: '4.6', depth: '10' }))], TEST_NOW);
  assert.equal(revised.fresh.length, 0);
  assert.equal(revised.updated.length, 1);
  assert.equal(store.values()[0].mag, 4.6);
  // a non-authoritative source repeating an older value must not overwrite it
  store.ingest([normalizeEMSC(emscFeature())], TEST_NOW);
  store.ingest([normalizeEMSC(emscFeature({ mag: 3.0 }))], TEST_NOW);
  assert.equal(store.values()[0].mag, 4.6);
});

test('events older than 24 hours are pruned together with their aliases', () => {
  const store = new QuakeStore();
  store.ingest([normalizeAFAD(afadRow({ date: '2026-12-05T10:00:00' }))], Date.parse('2026-12-05T10:05:00Z'));
  assert.equal(store.values().length, 1);
  store.ingest([], Date.parse('2026-12-07T10:00:00Z'));
  assert.equal(store.values().length, 0);
  assert.equal(store.aliases.size, 0);
});

test('two distinct events from the same source close in time and space are NOT merged (aftershock must not vanish)', () => {
  const store = new QuakeStore();
  const a = normalizeAFAD(afadRow({ eventID: '501', magnitude: '3.0' }));
  const b = normalizeAFAD(afadRow({ eventID: '502', date: '2026-12-07T10:00:40', latitude: '40.83', magnitude: '3.4' }));
  const result = store.ingest([a, b], TEST_NOW);
  assert.equal(result.fresh.length, 2);
  assert.equal(store.values().length, 2);
  // a different agency reporting the first one still merges into it
  const emsc = store.ingest([normalizeEMSC(emscFeature({ mag: 3.1 }))], TEST_NOW);
  assert.equal(emsc.fresh.length, 0);
  assert.equal(store.values().length, 2);
});
