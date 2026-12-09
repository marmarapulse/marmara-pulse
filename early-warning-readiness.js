'use strict';

const LIVE_DATA_MAX_AGE_MS = 15000; // 5 sn performans hedefidir; canlılık penceresi değildir.
const STATION_FRESH_MS = 15000;
const REQUIRED_STATIONS = 4;

function assessEarlyWarningReadiness({
  now = Date.now(),
  seedLink = {},
  stationStates = new Map(),
  archiveFeeds = [],
  latestCandidate = null,
  requiredStations = REQUIRED_STATIONS
} = {}) {
  const lastDataAt = Number(seedLink.lastDataAt);
  const dataAgeMs = Number.isFinite(lastDataAt) && lastDataAt > 0
    ? now - lastDataAt
    : null;
  const seedLinkFresh = seedLink.connected === true
    && dataAgeMs !== null
    && dataAgeMs >= 0
    && dataAgeMs <= LIVE_DATA_MAX_AGE_MS
    && Number(seedLink.calibratedPackets) > 0;

  const freshSeedStations = [...stationStates.values()].filter(state =>
    state
    && state.source === 'seedlink'
    && state.calibrated === true
    && Number.isFinite(state.lastSampleAt)
    && now - state.lastSampleAt >= 0
    && now - state.lastSampleAt <= STATION_FRESH_MS
    && state.station
    && Number.isFinite(state.station.lat)
    && Number.isFinite(state.station.lon)
  );

  const freshArchiveFeeds = archiveFeeds.filter(feed =>
    feed && Number.isFinite(feed.lastDataAt) && now - feed.lastDataAt <= 30000
  );

  let sourceMode = 'offline';
  if (seedLinkFresh) sourceMode = 'seedlink-live';
  else if (freshArchiveFeeds.length) sourceMode = 'fdsn-archive-delayed';
  else if (seedLink.connected === true) sourceMode = 'seedlink-connected-no-fresh-data';

  const triggerStations = freshSeedStations.filter(state =>
    Number(state.staLta) >= 3 && Number(state.pgaG) >= 0.008
  ).length;
  const quorumReady = seedLinkFresh && freshSeedStations.length >= requiredStations;

  return {
    algorithmVersion: 'MARMARA-EEW-READINESS-0.1',
    generatedAt: now,
    source: {
      mode: sourceMode,
      live: seedLinkFresh,
      dataAgeMs,
      liveDataLimitMs: LIVE_DATA_MAX_AGE_MS,
      calibratedPackets: Number(seedLink.calibratedPackets) || 0,
      archiveFeeds: freshArchiveFeeds.length,
      message: sourceMode === 'seedlink-live'
        ? 'SeedLink üzerinden güncel kalibre edilmiş veri alınıyor.'
        : sourceMode === 'fdsn-archive-delayed'
          ? 'Arşiv kuyruğu veri sağlıyor; gecikmeli arşiv verisi erken uyarı için kullanılamaz.'
          : sourceMode === 'seedlink-connected-no-fresh-data'
            ? 'SeedLink bağlantısı var ancak güncel kalibre edilmiş paket doğrulanmadı.'
            : 'Güncel ve doğrulanmış istasyon verisi yok.'
    },
    stations: {
      freshSeedLink: freshSeedStations.length,
      required: requiredStations,
      quorumReady,
      triggerCandidates: triggerStations
    },
    stages: {
      liveSource: { ready: seedLinkFresh, status: seedLinkFresh ? 'ready' : 'blocked' },
      calibratedData: { ready: freshSeedStations.length > 0, status: freshSeedStations.length ? 'ready' : 'blocked' },
      multiStation: { ready: quorumReady, status: quorumReady ? 'ready' : 'blocked' },
      pPhase: {
        ready: !!(latestCandidate && now - Number(latestCandidate.time) <= 30000 && latestCandidate.pPhaseDetected === true),
        status: latestCandidate && latestCandidate.pPhaseDetected === true && now - Number(latestCandidate.time) <= 30000 ? 'candidate' : 'waiting',
        message: latestCandidate && latestCandidate.pPhaseDetected === true
          ? 'Dikey Z bileşeninde çoklu istasyon P-varış adayı üretildi; uzman doğrulaması henüz yapılmadı.'
          : 'STA/LTA onset tabanlı P-varış adayı bekleniyor.'
      },
      eventLocation: {
        ready: !!(latestCandidate && latestCandidate.location && now - Number(latestCandidate.time) <= 30000),
        status: latestCandidate && latestCandidate.location && now - Number(latestCandidate.time) <= 30000 ? 'candidate' : 'blocked',
        message: latestCandidate && latestCandidate.location
          ? 'Dört veya daha fazla P-varış adayına göre yaklaşık Marmara konumu hesaplandı; hız modeli ve saha doğrulaması bekliyor.'
          : 'En az dört tutarlı P-varış adayı ve seyahat-zamanı uyumu bekleniyor.'
      },
      publicWarning: {
        ready: false,
        enabled: false,
        status: 'disabled',
        message: 'Kamuya açık otomatik uyarı kapalıdır.'
      }
    },
    readyForOperationalWarning: false,
    warningEnabled: false,
    blockingReason: !seedLinkFresh
      ? 'Güncel SeedLink verisi doğrulanmadı (15 saniyelik canlılık penceresi).'
      : freshSeedStations.length < requiredStations
        ? `En az ${requiredStations} güncel SeedLink istasyonu gerekli; şu an ${freshSeedStations.length}.`
        : 'P-fazı seçimi ve olay konumu bilimsel olarak doğrulanmadığı için uyarı kilidi açık kalır.'
  };
}

module.exports = { assessEarlyWarningReadiness, LIVE_DATA_MAX_AGE_MS, STATION_FRESH_MS, REQUIRED_STATIONS };
