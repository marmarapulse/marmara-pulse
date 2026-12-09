'use strict';

const MAX_SAMPLES = 5000;
const MAX_RATE = 500;
const MAX_ABS_G = 20;
const MAX_AGE_MS = 10 * 60 * 1000; // Kabul penceresi: 10 dk; gecikme ayrıca sınıflandırılır.
const LIVE_ANALYSIS_MAX_AGE_MS = 15000; // 15 sn üzeri SeedLink paketleri STA/LTA canlı tetiklerine girmez.
const MAX_FUTURE_MS = 5000;
const MAX_SAMPLE_GAP_MS = 2000;
const ALLOWED_UNITS = new Set(['g', 'm/s2', 'm/s^2', 'gal', 'cm/s2']);
// Marmara çalışma poligonu: yalnızca bu alan içindeki doğrulanmış istasyonlar işlenir.
const MARMARA_POLYGON = [[25.5,40.0],[25.5,42.1],[27.0,42.1],[28.2,42.0],[29.4,41.8],[30.5,41.4],[30.8,40.8],[30.5,40.2],[29.8,39.5],[28.8,39.3],[27.4,39.4],[26.2,39.6]];
const IZNIK_FOCUS = { lat: 40.43, lon: 29.72, radiusKm: 30 };
function isMarmaraStation(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  let inside = false;
  for (let i=0,j=MARMARA_POLYGON.length-1;i<MARMARA_POLYGON.length;j=i++) {
    const [xi,yi]=MARMARA_POLYGON[i], [xj,yj]=MARMARA_POLYGON[j];
    const crosses=((yi>lat)!==(yj>lat)) && (lon < (xj-xi)*(lat-yi)/(yj-yi)+xi);
    if(crosses) inside=!inside;
  }
  return inside;
}

function validateWaveform(frame, now = Date.now(), previous = null, options = {}) {
  if (!frame || typeof frame !== 'object' || Array.isArray(frame)) return 'JSON nesnesi bekleniyor.';
  if (frame.type !== 'waveform') return 'Yalnızca waveform paketi kabul edilir.';
  const st = frame.station || {};
  const network = String(st.network || '').trim();
  const code = String(st.code || st.station || '').trim();
  const lat = Number(st.lat), lon = Number(st.lon);
  if (!network || !code || network.length > 8 || code.length > 16) return 'Geçerli station.network ve station.code gerekli.';
  if (!Number.isFinite(lat) || lat < 35 || lat > 43) return 'İstasyon enlemi Marmara/Türkiye çalışma sınırları dışında veya geçersiz.';
  if (!Number.isFinite(lon) || lon < 24 || lon > 46) return 'İstasyon boylamı geçersiz.';
  if (!isMarmaraStation(lat, lon)) return 'Marmara çalışma poligonu dışındaki istasyonlardan veri kabul edilmez.';
  if (!Array.isArray(frame.samples) || frame.samples.length < 20 || frame.samples.length > MAX_SAMPLES) return `samples 20-${MAX_SAMPLES} arası örnek içermeli.`;
  if (!frame.samples.every(x => typeof x === 'number' && Number.isFinite(x))) return 'samples yalnızca sonlu JSON sayıları içermeli.';
  const fs = Number(frame.sampleRate);
  if (!Number.isFinite(fs) || fs < 20 || fs > MAX_RATE) return `sampleRate 20-${MAX_RATE} Hz aralığında olmalı.`;
  const unit = String(frame.unit || '').toLowerCase().replace(/²/g, '2').replace(/\s/g, '');
  if (!ALLOWED_UNITS.has(unit)) return 'Fiziksel ivme birimi g, m/s2, m/s^2, gal veya cm/s2 olmalı; counts kabul edilmez.';
  if (frame.calibrated !== true || frame.responseCorrected !== true) return 'Kalibrasyon ve alet yanıtı düzeltmesi ayrı ayrı true olmalı.';
  const timestamp = Number(frame.timestamp);
  if (!Number.isFinite(timestamp) || timestamp < 1e12) return 'timestamp, ilk örneğin Unix milisaniye zamanı olmalı.';
  if (timestamp > now + MAX_FUTURE_MS) return 'Paket zaman damgası gelecekte.';
  const maxAgeMs = Number.isFinite(options.maxAgeMs) ? Math.max(1000, Math.min(30 * 60 * 1000, options.maxAgeMs)) : MAX_AGE_MS;
  if (now - timestamp > maxAgeMs) return `Paket zaman damgası ${Math.round(maxAgeMs / 1000)} saniyeden eski.`;
  const duration = frame.samples.length / fs * 1000;
  if (duration > 12000) return 'Paket süresi 12 saniyeyi aşamaz.';
  const endTime = timestamp + duration;
  if (previous) {
    if (timestamp <= previous.timestamp) return 'İstasyon zaman damgası geriye gidiyor veya yinelenmiş.';
    const gap = timestamp - previous.endTime;
    if (gap < -250) return 'Örnek paketleri zaman bakımından çakışıyor.';
    if (gap > MAX_SAMPLE_GAP_MS) return 'İstasyon örnek akışında 2 saniyeden büyük boşluk var; süreklilik yeniden kurulmalı.';
    if (Math.abs(fs - previous.sampleRate) > 0.001) return 'Örnekleme hızı paketler arasında değişti; yeni kanal/akış tanımı gerekli.';
  }
  const factor = unit === 'g' ? 1 : unit === 'm/s2' || unit === 'm/s^2' ? 1 / 9.80665 : 1 / 980.665;
  const samplesG = frame.samples.map(v => v * factor);
  if (samplesG.some(v => Math.abs(v) > MAX_ABS_G)) return 'Fiziksel aralık kontrolü başarısız (20 g üstü).';
  return { stationId: `${network}.${code}`, station: { network, code, lat, lon, name: String(st.name || '').slice(0, 100), region: 'Marmara', iznikPriority: haversineKm(lat, lon, IZNIK_FOCUS.lat, IZNIK_FOCUS.lon) <= IZNIK_FOCUS.radiusKm }, timestamp, endTime, sampleRate: fs, samplesG };
}

function rms(values) {
  if (!values.length) return 0;
  return Math.sqrt(values.reduce((sum, value) => sum + value * value, 0) / values.length);
}

class StationEngine {
  constructor(options = {}) {
    this.staSeconds = options.staSeconds || 0.5;
    this.ltaSeconds = options.ltaSeconds || 5;
    this.ratioThreshold = options.ratioThreshold || 3;
    this.pgaThresholdG = options.pgaThresholdG || 0.008;
    this.quorum = options.quorum || 3;
    this.windowMs = options.windowMs || 8000;
    this.radiusKm = options.radiusKm || 120;
    this.states = new Map();
    this.triggers = [];
    this.candidateKeys = new Map();
  }

  ingest(packet, now = Date.now(), options = {}) {
    // Bozuk/eksik paketler süreci düşürmemeli: önce şekli doğrula, sonra durum anahtarını kur.
    if (!packet || typeof packet !== 'object' || Array.isArray(packet)) return { error: 'JSON nesnesi bekleniyor.' };
    const rawStation = packet.station;
    if (!rawStation || typeof rawStation !== 'object' || Array.isArray(rawStation)) return { error: 'Geçerli station.network ve station.code gerekli.' };
    const stateKey = `${String(rawStation.network || '').trim()}.${String(rawStation.code || rawStation.station || '').trim()}`;
    let previous = this.states.get(stateKey);
    let validated = validateWaveform(packet, now, previous ? {
      timestamp: previous.timestamp, endTime: previous.endTime, sampleRate: previous.sampleRate
    } : null, options);
    let continuityReset = false;
    // An archive poll can legitimately miss packets. Rejecting every later packet forever
    // would deadlock that station; accept the next fresh packet only after resetting its STA/LTA buffer.
    if (typeof validated === 'string' && validated.includes('2 saniyeden büyük boşluk')) {
      const restarted = validateWaveform(packet, now, null, options);
      if (typeof restarted !== 'string') {
        validated = restarted;
        previous = null;
        continuityReset = true;
      }
    }
    if (typeof validated === 'string') return { error: validated };
    const { stationId, samplesG, sampleRate, timestamp, endTime } = validated;
    const dataAgeMs = now - endTime;
    // Geç ulaşan SeedLink kayıtları kabul edilir ve istemciye gösterilebilir; ancak
    // geçmişteki dalga enerjisi canlı STA/LTA tetik veya erken uyarı adayı üretemez.
    if ((options.source || 'unknown') === 'seedlink' && dataAgeMs > LIVE_ANALYSIS_MAX_AGE_MS) {
      return { packet: validated, delayed: true, dataAgeMs, metrics: { staLta: 0, pgaG: 0 }, trigger: null, candidate: null, continuityReset: false };
    }
    const state = previous || { buffer: [], lastTriggerAt: 0 };
    state.timestamp = timestamp;
    state.endTime = endTime;
    state.lastSampleAt = timestamp + (samplesG.length - 1) / sampleRate * 1000;
    state.sampleRate = sampleRate;
    state.station = validated.station;
    state.source = options.source || state.source || 'unknown';
    state.calibrated = true;
    state.lastAt = now;
    state.buffer.push(...samplesG);
    state.sampleTimes = state.sampleTimes || [];
    for (let i = 0; i < samplesG.length; i++) state.sampleTimes.push(timestamp + i * 1000 / sampleRate);
    const staN = Math.max(1, Math.ceil(sampleRate * this.staSeconds));
    const ltaN = Math.max(staN * 3, Math.ceil(sampleRate * this.ltaSeconds));
    // Keep the short window plus a full, preceding long-term noise window.
    // The STA samples must not also be included in LTA, or the ratio is suppressed.
    const keep = Math.max(1, staN + ltaN);
    if (state.buffer.length > keep) {
      const remove = state.buffer.length - keep;
      state.buffer.splice(0, remove);
      state.sampleTimes.splice(0, remove);
    }
    const staValues = state.buffer.slice(-staN);
    const ltaValues = state.buffer.slice(-staN - ltaN, -staN);
    const pgaG = staValues.length ? Math.max(...staValues.map(Math.abs)) : 0;
    const lta = rms(ltaValues);
    const ratio = ltaValues.length === ltaN ? rms(staValues) / Math.max(lta, 1e-8) : 0;
    state.pgaG = pgaG;
    state.staLta = ratio;
    this.states.set(stationId, state);

    let trigger = null;
    if (state.buffer.length >= staN + ltaN && ratio >= this.ratioThreshold && pgaG >= this.pgaThresholdG && now - state.lastTriggerAt >= 6000) {
      state.lastTriggerAt = now;
      // Vertical-component P-onset candidate: first sustained excursion above the
      // local noise floor inside the STA window. This is a research pick, not a
      // seismologist-validated phase label.
      const onsetThreshold = Math.max(0.0025, lta * 3);
      let onsetOffset = -1;
      for (let i = 0; i < staValues.length - 1; i++) {
        if (Math.abs(staValues[i]) >= onsetThreshold && Math.abs(staValues[i + 1]) >= onsetThreshold) { onsetOffset = i; break; }
      }
      const staStart = state.sampleTimes.length - staN;
      const pPick = onsetOffset >= 0 ? {
        stationId, lat: state.station.lat, lon: state.station.lon,
        time: state.sampleTimes[staStart + onsetOffset],
        staLta: ratio, pgaG, method: 'vertical-Z STA/LTA onset'
      } : null;
      if (pPick) state.lastPPick = pPick;
      trigger = { stationId, lat: state.station.lat, lon: state.station.lon, iznikPriority: state.station.iznikPriority === true, time: now, staLta: ratio, pgaG, pPick };
      this.triggers = this.triggers.filter(x => now - x.time <= this.windowMs);
      this.triggers = this.triggers.filter(x => x.stationId !== stationId);
      this.triggers.push(trigger);
    }
    const cluster = trigger ? this.findCluster(now) : [];
    let candidate = null;
    if (cluster.length >= this.quorum) {
      const eventId = cluster.map(x => x.stationId).sort().join('|');
      const lastPublished = this.candidateKeys.get(eventId) || 0;
      if (now - lastPublished >= 30000) {
        const phasePicks = cluster.map(x => x.pPick).filter(Boolean);
        const location = locatePPhase(phasePicks);
        candidate = { type: 'station_candidate', validated: true,
          pPhaseDetected: phasePicks.length >= this.quorum,
          pPhaseValidated: false,
          phasePickMethod: 'vertical-Z STA/LTA onset + multi-station travel-time fit',
          algorithmVersion: 'MARMARA-P-PICK-0.1',
          eventId, stationCount: cluster.length, pPhaseStationCount: phasePicks.length,
          stationIds: cluster.map(x => x.stationId), iznikStationIds: cluster.filter(x => x.iznikPriority).map(x => x.stationId), iznikFocusActive: cluster.some(x => x.iznikPriority), phasePicks, location, time: now,
          message: phasePicks.length >= this.quorum
            ? 'Çoklu istasyonda P-fazı ilk-varış adayı bulundu. Faz etiketi ve konum uzman/saha doğrulaması bekliyor.'
            : 'Çoklu istasyon STA/LTA tetik adayı; yeterli P-varış adayı henüz yok.' };
        this.latestCandidate = candidate;
        this.candidateKeys.set(eventId, now);
      }
    }
    for (const [key, time] of this.candidateKeys) if (now - time > 30 * 60 * 1000) this.candidateKeys.delete(key);
    return { packet: validated, metrics: { staLta: ratio, pgaG }, trigger, candidate, continuityReset };
  }

  findCluster(now) {
    this.triggers = this.triggers.filter(x => now - x.time <= this.windowMs);
    let best = [];
    for (const seed of this.triggers) {
      const near = this.triggers.filter(x => Math.abs(x.time - seed.time) <= this.windowMs && haversineKm(x.lat, x.lon, seed.lat, seed.lon) <= this.radiusKm);
      if (near.length > best.length) best = near;
    }
    return [...new Map(best.map(x => [x.stationId, x])).values()];
  }
}

function locatePPhase(picks) {
  const valid = picks.filter(p => p && Number.isFinite(p.lat) && Number.isFinite(p.lon) && Number.isFinite(p.time));
  if (valid.length < 4) return null;
  const velocityKmS = 6.0;
  let best = null;
  for (let lat = 39.5; lat <= 42.2; lat += 0.05) {
    for (let lon = 25.5; lon <= 32.0; lon += 0.05) {
      const origins = valid.map(p => p.time - haversineKm(lat, lon, p.lat, p.lon) / velocityKmS * 1000).sort((a,b)=>a-b);
      const originTime = origins[Math.floor(origins.length / 2)];
      const residuals = valid.map(p => (p.time - originTime) / 1000 - haversineKm(lat, lon, p.lat, p.lon) / velocityKmS);
      const rmsResidualSec = Math.sqrt(residuals.reduce((sum,x)=>sum+x*x,0) / residuals.length);
      if (!best || rmsResidualSec < best.rmsResidualSec) best = { lat, lon, originTime, velocityKmS, rmsResidualSec, stationCount: valid.length };
    }
  }
  return best && best.rmsResidualSec <= 1.5 ? best : null;
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180, dLat = (lat2 - lat1) * r, dLon = (lon2 - lon1) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

module.exports = { validateWaveform, StationEngine, haversineKm, locatePPhase, isMarmaraStation, IZNIK_FOCUS, MAX_AGE_MS, LIVE_ANALYSIS_MAX_AGE_MS };
