'use strict';

// Deterministic educational waveform simulator. Synthetic output is never a live observation.
const DEFAULT_STATIONS = [
  { id: 'MP-01', name: 'İstanbul', lat: 41.0082, lon: 28.9784 },
  { id: 'MP-02', name: 'Yalova', lat: 40.6550, lon: 29.2769 },
  { id: 'MP-03', name: 'Bursa', lat: 40.1885, lon: 29.0610 },
  { id: 'MP-04', name: 'Tekirdağ', lat: 40.9780, lon: 27.5110 },
  { id: 'MP-05', name: 'Balıkesir', lat: 39.6484, lon: 27.8826 },
  { id: 'MP-06', name: 'Sakarya', lat: 40.7731, lon: 30.3948 },
  { id: 'MP-07', name: 'Çanakkale', lat: 40.1553, lon: 26.4142 },
  { id: 'MP-08', name: 'İzmit', lat: 40.7654, lon: 29.9408 }
];

function haversineKm(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function mulberry32(seed) {
  let t = seed >>> 0;
  return function random() {
    t += 0x6D2B79F5;
    let x = t;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function pulse(t, arrival, frequency, amplitude, decay) {
  if (t < arrival) return 0;
  const u = t - arrival;
  const envelope = Math.exp(-u / decay) * (1 - Math.exp(-u / 0.12));
  return amplitude * envelope * Math.sin(2 * Math.PI * frequency * u);
}

function simulateEarthquake(options = {}) {
  const event = {
    lat: Number(options.lat ?? 40.7),
    lon: Number(options.lon ?? 29.0),
    depthKm: Number(options.depthKm ?? 12),
    magnitude: Number(options.magnitude ?? 4.5)
  };
  const sampleRate = Number(options.sampleRate ?? 50);
  const durationSec = Number(options.durationSec ?? 35);
  const seed = Number.isInteger(options.seed) ? options.seed : 20261209;
  const stationCount = Number(options.stationCount ?? DEFAULT_STATIONS.length);

  if (!Number.isFinite(event.lat) || event.lat < 35.5 || event.lat > 42.5
    || !Number.isFinite(event.lon) || event.lon < 25.5 || event.lon > 45) {
    throw new RangeError('Olay koordinatları Türkiye çalışma sınırları dışında.');
  }
  if (!Number.isFinite(event.depthKm) || event.depthKm < 0 || event.depthKm > 80) {
    throw new RangeError('Derinlik 0–80 km aralığında olmalı.');
  }
  if (!Number.isFinite(event.magnitude) || event.magnitude < 1 || event.magnitude > 7.5) {
    throw new RangeError('Simülasyon büyüklüğü 1.0–7.5 aralığında olmalı.');
  }
  if (!Number.isInteger(sampleRate) || sampleRate < 20 || sampleRate > 100) {
    throw new RangeError('Örnekleme hızı 20–100 Hz aralığında olmalı.');
  }
  if (!Number.isInteger(durationSec) || durationSec < 20 || durationSec > 120) {
    throw new RangeError('Kayıt süresi 20–120 saniye aralığında olmalı.');
  }
  if (!Number.isInteger(stationCount) || stationCount < 3 || stationCount > DEFAULT_STATIONS.length) {
    throw new RangeError('İstasyon sayısı 3–8 aralığında olmalı.');
  }

  const random = mulberry32(seed);
  const stations = DEFAULT_STATIONS.slice(0, stationCount);
  const samplesPerTrace = sampleRate * durationSec;
  const traces = stations.map(station => {
    const horizontalKm = haversineKm(event, station);
    const hypocentralKm = Math.hypot(horizontalKm, event.depthKm);
    // Educational constant-velocity approximation; not a regional travel-time model.
    const pArrivalSec = hypocentralKm / 6.0;
    const sArrivalSec = hypocentralKm / 3.5;
    const amplitudeScale = Math.pow(10, event.magnitude - 3) / Math.max(8, hypocentralKm + 8);
    const pAmplitude = Math.min(0.35, amplitudeScale * 0.025);
    const sAmplitude = Math.min(0.85, amplitudeScale * 0.075);
    const samples = new Array(samplesPerTrace);
    for (let i = 0; i < samplesPerTrace; i++) {
      const t = i / sampleRate;
      const noise = (random() - 0.5) * 0.012;
      const p = pulse(t, pArrivalSec, 5.5, pAmplitude, 2.2);
      const s = pulse(t, sArrivalSec, 2.2, sAmplitude, 5.5);
      const coda = t >= sArrivalSec ? pulse(t, sArrivalSec + 1.1, 1.1, sAmplitude * 0.28, 9) : 0;
      samples[i] = Number((noise + p + s + coda).toFixed(6));
    }
    return {
      station,
      distanceKm: Number(hypocentralKm.toFixed(1)),
      pArrivalSec: Number(pArrivalSec.toFixed(3)),
      sArrivalSec: Number(sArrivalSec.toFixed(3)),
      samples
    };
  });

  return {
    kind: 'synthetic-earthquake-simulation',
    isLiveData: false,
    warning: 'Bu çıktı sentetiktir; gerçek deprem kaydı, tahmin veya erken uyarı değildir.',
    model: { name: 'constant-velocity educational model', pVelocityKmS: 6.0, sVelocityKmS: 3.5 },
    event,
    sampleRate,
    durationSec,
    seed,
    traces
  };
}

const SimulationEngine = { simulateEarthquake, haversineKm, DEFAULT_STATIONS };
if (typeof module !== 'undefined' && module.exports) module.exports = SimulationEngine;
if (typeof window !== 'undefined') window.MPSimulation = SimulationEngine;
