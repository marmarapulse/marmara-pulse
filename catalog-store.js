'use strict';

// Earthquake catalog normalisation and de-duplication, kept free of I/O so it can be unit-tested.

const rad = x => x * Math.PI / 180;
function distKm(a, b) {
  const dl = rad(b.lat - a.lat), dn = rad(b.lon - a.lon);
  const h = Math.sin(dl / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dn / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

function normalizeAFAD(e) {
  const time = e.date ? new Date(/Z$|[+-]\d\d:\d\d$/.test(e.date) ? e.date : e.date + 'Z') : new Date(NaN);
  const q = { id: 'AFAD:' + String(e.eventID), sourceId: String(e.eventID), source: 'AFAD', sources: ['AFAD'],
    time: safeIso(time), lat: Number(e.latitude), lon: Number(e.longitude), depth: Number(e.depth), mag: Number(e.magnitude),
    place: [e.location, e.province].filter(Boolean).join(' · ') || 'Bilinmiyor' };
  if (!Number.isFinite(q.lat) || !Number.isFinite(q.lon) || !Number.isFinite(q.mag) || !Number.isFinite(q.depth) || !Number.isFinite(time.getTime())) throw new Error('AFAD kaydında geçersiz alan');
  return q;
}

function safeIso(d) { return Number.isFinite(d.getTime()) ? d.toISOString() : ''; }

// EMSC GeoJSON stores depth as a NEGATIVE z coordinate; properties.depth is positive km.
function emscDepth(p, c) {
  const pd = Number(p.depth);
  if (Number.isFinite(pd)) return Math.abs(pd);
  return Math.abs(Number(c[2]));
}

function normalizeEMSC(f) {
  const p = f.properties || {}, c = f.geometry && f.geometry.coordinates || [];
  const time = new Date(p.time);
  const lat = Number(c[1] ?? p.lat), lon = Number(c[0] ?? p.lon);
  const q = { id: 'EMSC:' + String(p.source_id || p.unid || f.id || `${p.time}:${c[0]}:${c[1]}`), sourceId: String(p.source_id || p.unid || f.id || ''),
    source: 'EMSC', sources: ['EMSC'], time: safeIso(time), lat, lon, depth: emscDepth(p, c), mag: Number(p.mag),
    place: p.flynn_region || p.region || 'EMSC katalog kaydı' };
  if (!Number.isFinite(q.lat) || !Number.isFinite(q.lon) || !Number.isFinite(q.mag) || !Number.isFinite(q.depth) || !Number.isFinite(time.getTime())) throw new Error('EMSC kaydında geçersiz alan');
  return q;
}

// EMSC real-time WebSocket frame: { action: 'create' | 'update', data: <GeoJSON Feature> }.
// Returns a normalised record, or null when the event is outside the bounds / unusable.
function normalizeEMSCRealtime(message, bounds) {
  let msg = message;
  if (typeof msg === 'string') { try { msg = JSON.parse(msg); } catch { return null; } }
  const feature = msg && msg.data && msg.data.type === 'Feature' ? msg.data : null;
  if (!feature) return null;
  let q;
  try { q = normalizeEMSC(feature); } catch { return null; }
  if (bounds && (q.lat < bounds.minLat || q.lat > bounds.maxLat || q.lon < bounds.minLon || q.lon > bounds.maxLon)) return null;
  return q;
}

// One malformed catalog row must not discard the whole poll: skip it and report how many were skipped.
function normalizeMany(list, normalizer) {
  const records = [];
  let skipped = 0;
  for (const item of list) {
    try { records.push(normalizer(item)); } catch { skipped++; }
  }
  return { records, skipped };
}

function sameEvent(a, b) {
  const dt = Math.abs(Date.parse(a.time) - Date.parse(b.time)) / 1000;
  return dt <= 90 && distKm(a, b) <= 18 && Math.abs(a.mag - b.mag) <= 0.8;
}

function materiallyChanged(a, b) {
  return Math.abs(a.mag - b.mag) >= 0.05 || Math.abs(a.lat - b.lat) >= 0.005 || Math.abs(a.lon - b.lon) >= 0.005
    || Math.abs(a.depth - b.depth) >= 0.5 || a.place !== b.place || Math.abs(Date.parse(a.time) - Date.parse(b.time)) >= 1000;
}

const FIELDS = ['sourceId', 'time', 'lat', 'lon', 'depth', 'mag', 'place'];

class QuakeStore {
  constructor({ maxAgeMs = 24 * 3600e3 } = {}) {
    this.maxAgeMs = maxAgeMs;
    this.quakes = new Map();   // canonical id -> quake
    this.aliases = new Map();  // any source id -> canonical id
  }

  values() { return [...this.quakes.values()]; }

  _find(q) {
    const canonical = this.aliases.get(q.id) || q.id;
    const direct = this.quakes.get(canonical);
    if (direct) return direct;
    // Bulanık eşleştirme yalnızca FARKLI kaynaklar arasında yapılır. Aynı kaynağın 90 sn / 18 km içindeki iki ayrı
    // kaydı (artçı, çift deprem) iki ayrı olaydır; birleştirmek depremi sessizce kaybettirir.
    for (const x of this.quakes.values()) {
      const known = x.sources || [x.source];
      if (!known.includes(q.source) && sameEvent(x, q)) return x;
    }
    return null;
  }

  // Returns { fresh: [new events], updated: [events whose sources or values changed] }.
  ingest(records, now = Date.now()) {
    const fresh = [], updated = new Set();
    for (const q of records) {
      const existing = this._find(q);
      if (!existing) {
        this.quakes.set(q.id, q);
        this.aliases.set(q.id, q.id);
        Object.defineProperty(q, '_primary', { value: q.source, writable: true, enumerable: false });
        fresh.push(q);
        continue;
      }
      this.aliases.set(q.id, existing.id);
      const known = existing.sources || [existing.source];
      let changed = false;
      if (!known.includes(q.source)) {
        const sources = [...known, q.source];
        // AFAD (the official local agency) takes precedence for location/magnitude when it first appears.
        if (q.source === 'AFAD') {
          const stableId = existing.id;
          for (const f of FIELDS) existing[f] = q[f];
          existing.id = stableId;
          if (existing._primary !== undefined) existing._primary = 'AFAD';
          else Object.defineProperty(existing, '_primary', { value: 'AFAD', writable: true, enumerable: false });
        }
        existing.sources = sources;
        existing.source = sources.join(' + ');
        changed = true;
      } else {
        // Same source re-publishing the event: propagate revisions of the authoritative record.
        const primary = existing._primary || (known.includes('AFAD') ? 'AFAD' : known[0]);
        if (q.source === primary && materiallyChanged(existing, q)) {
          for (const f of FIELDS) existing[f] = q[f];
          changed = true;
        }
      }
      if (changed) updated.add(existing);
    }
    const cutoff = now - this.maxAgeMs;
    for (const [id, q] of this.quakes) if (Date.parse(q.time) < cutoff) this.quakes.delete(id);
    for (const [alias, id] of this.aliases) if (!this.quakes.has(id)) this.aliases.delete(alias);
    fresh.sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
    return { fresh, updated: [...updated].filter(x => !fresh.includes(x)) };
  }
}

module.exports = { normalizeAFAD, normalizeEMSC, normalizeEMSCRealtime, normalizeMany, sameEvent, QuakeStore, distKm };
