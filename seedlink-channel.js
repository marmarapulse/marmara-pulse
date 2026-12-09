'use strict';

const CHANNEL_PRIORITY = new Map([
  ['HHZ', 0], ['BHZ', 1], ['EHZ', 2], ['SHZ', 3], ['LHZ', 4],
  ['HNZ', 5], ['ENZ', 6], ['DHZ', 7], ['MHZ', 8]
]);

class SeedLinkChannelSelector {
  constructor(options = {}) {
    this.choices = new Map();
    this.maxFailures = Number.isInteger(options.maxFailures) ? options.maxFailures : 3;
    this.staleMs = Number.isFinite(options.staleMs) ? options.staleMs : 30000;
  }

  choose(stationKey, channelInfo, now = Date.now()) {
    const location = channelInfo.location || '--';
    const channel = channelInfo.channel;
    const format = String(channelInfo.format || '2');
    const rank = (CHANNEL_PRIORITY.get(channel) ?? 50) * 10 + (location === '--' ? 0 : 1);
    const current = this.choices.get(stationKey);
    const same = current && current.channel === channel && current.location === location && current.format === format;
    if (same) {
      current.lastAt = now;
      return { accepted: true, switched: false, previous: null };
    }
    if (!current) {
      this.choices.set(stationKey, { channel, location, format, rank, lastAt: now, failures: 0, locked: false });
      return { accepted: true, switched: false, previous: null };
    }
    const canReplace = (!current.locked && (rank < current.rank || current.failures >= this.maxFailures))
      || (current.locked && (current.failures >= this.maxFailures || now - current.lastAt > this.staleMs));
    if (!canReplace) return { accepted: false, switched: false, previous: null };
    const previous = { ...current };
    this.choices.set(stationKey, { channel, location, format, rank, lastAt: now, failures: 0, locked: false });
    return { accepted: true, switched: true, previous };
  }

  markSuccess(stationKey, channel, location, format) {
    const current = this.choices.get(stationKey);
    if (current && current.channel === channel && current.location === (location || '--') && current.format === String(format || '2')) {
      current.locked = true;
      current.failures = 0;
      current.lastSuccessAt = Date.now();
    }
  }

  markFailure(stationKey, channel, location, format) {
    const current = this.choices.get(stationKey);
    if (current && current.channel === channel && current.location === (location || '--') && current.format === String(format || '2')) {
      current.failures++;
    }
  }

  get(stationKey) {
    return this.choices.get(stationKey) || null;
  }
}

module.exports = { SeedLinkChannelSelector };
