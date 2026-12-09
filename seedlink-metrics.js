'use strict';

const MAX_STATIONS = 100;

function latencyClass(ageMs) {
  if (!Number.isFinite(ageMs) || ageMs < 0) return 'invalid';
  if (ageMs < 5000) return 'excellent';
  if (ageMs < 10000) return 'good';
  if (ageMs < 30000) return 'delayed';
  return 'very-delayed';
}

class SeedLinkMetrics {
  constructor(options = {}) {
    this.maxStations = Number.isInteger(options.maxStations) && options.maxStations > 0
      ? options.maxStations : MAX_STATIONS;
    this.totalMeasurements = 0;
    this.stations = new Map();
  }

  record({ station, sampleStartAt, sampleEndAt, receivedAt, processedAt, sampleCount, sampleRate }) {
    const code = String(station || '').trim();
    const values = [sampleStartAt, sampleEndAt, receivedAt, processedAt, sampleCount, sampleRate].map(Number);
    if (!code || values.some(value => !Number.isFinite(value))) return null;
    const [start, end, received, processed, count, rate] = values;
    if (end < start || processed < received || count < 1 || rate <= 0) return null;

    const previous = this.stations.get(code);
    const metric = {
      station: code,
      sampleStartAt: start,
      sampleEndAt: end,
      receivedAt: received,
      processedAt: processed,
      upstreamLatencyMs: received - end,
      processingMs: processed - received,
      endToEndAgeMs: processed - end,
      sampleCount: count,
      sampleRate: rate,
      measurements: (previous?.measurements || 0) + 1
    };
    this.totalMeasurements++;
    this.stations.delete(code);
    this.stations.set(code, metric);
    while (this.stations.size > this.maxStations) {
      this.stations.delete(this.stations.keys().next().value);
    }
    return { ...metric };
  }

  snapshot(now = Date.now()) {
    const stations = [...this.stations.values()].map(metric => ({
      ...metric,
      endToEndAgeMs: now - metric.sampleEndAt,
      underFiveSeconds: now >= metric.sampleEndAt && now - metric.sampleEndAt < 5000,
      latencyClass: latencyClass(now - metric.sampleEndAt)
    }));
    return {
      totalMeasurements: this.totalMeasurements,
      stationCount: stations.length,
      underFiveSecondsStationCount: stations.filter(item => item.underFiveSeconds).length,
      stations
    };
  }
}

module.exports = { SeedLinkMetrics, latencyClass };
