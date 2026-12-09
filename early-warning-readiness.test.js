'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { assessEarlyWarningReadiness } = require('./early-warning-readiness');

function station(source = 'seedlink', lastAt = 100000) {
  return {
    source, lastAt, lastSampleAt: lastAt, calibrated: true, staLta: 1, pgaG: 0.001,
    station: { lat: 40.7, lon: 29.0 }
  };
}

test('güncel SeedLink verisi yoksa erken uyarı kaynağı hazır sayılmaz', () => {
  const result = assessEarlyWarningReadiness({ now: 100000, seedLink: {}, stationStates: new Map() });
  assert.equal(result.source.live, false);
  assert.equal(result.readyForOperationalWarning, false);
  assert.equal(result.warningEnabled, false);
});

test('gecikmeli arşiv verisi düşük gecikmeli erken uyarı kaynağı sayılmaz', () => {
  const result = assessEarlyWarningReadiness({
    now: 100000,
    seedLink: { connected: false },
    archiveFeeds: [{ lastDataAt: 99000 }]
  });
  assert.equal(result.source.mode, 'fdsn-archive-delayed');
  assert.equal(result.source.live, false);
  assert.equal(result.readyForOperationalWarning, false);
});

test('15 saniyelik canlılık penceresindeki dört kalibre SeedLink istasyonu bile P-fazı doğrulaması olmadan alarmı açmaz', () => {
  const states = new Map(Array.from({ length: 4 }, (_, i) => [String(i), station('seedlink', 99900)]));
  const result = assessEarlyWarningReadiness({
    now: 100000,
    seedLink: { connected: true, lastDataAt: 99900, calibratedPackets: 20 },
    stationStates: states
  });
  assert.equal(result.stations.freshSeedLink, 4);
  assert.equal(result.stations.quorumReady, true);
  assert.equal(result.stages.pPhase.ready, false);
  assert.equal(result.stages.eventLocation.ready, false);
  assert.equal(result.warningEnabled, false);
  assert.equal(result.readyForOperationalWarning, false);
});

test('arşiv veya dış ingest istasyonları SeedLink istasyon yeter sayısına eklenmez', () => {
  const states = new Map([
    ['live', station('seedlink', 99900)],
    ['archive1', station('fdsn-archive', 99900)],
    ['archive2', station('fdsn-archive', 99900)],
    ['archive3', station('external-ingest', 99900)]
  ]);
  const result = assessEarlyWarningReadiness({
    now: 100000,
    seedLink: { connected: true, lastDataAt: 99900, calibratedPackets: 2 },
    stationStates: states
  });
  assert.equal(result.stations.freshSeedLink, 1);
  assert.equal(result.stations.quorumReady, false);
});


test('gelecekteki örnek zaman damgası sıfıra kırpılıp canlı kabul edilmez', () => {
  const result = assessEarlyWarningReadiness({ now: 100000, seedLink: { connected: true, lastDataAt: 101000, calibratedPackets: 1 }, stationStates: new Map() });
  assert.equal(result.source.live, false);
  assert.equal(result.source.dataAgeMs, -1000);
  assert.equal(result.warningEnabled, false);
});


test('gelecekteki son örnek zamanlı istasyon taze istasyon sayısına eklenmez', () => {
  const states = new Map([['future', station('seedlink', 100000)] ]);
  states.get('future').lastSampleAt = 101000;
  const result = assessEarlyWarningReadiness({ now: 100000, seedLink: { connected: true, lastDataAt: 99900, calibratedPackets: 1 }, stationStates: states });
  assert.equal(result.stations.freshSeedLink, 0);
  assert.equal(result.stations.quorumReady, false);
});
