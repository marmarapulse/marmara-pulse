'use strict';

// Promise-aware TTL cache with negative caching.
// - Concurrent callers for the same key share one in-flight load.
// - Successful values live for ttlMs; failures are remembered for failTtlMs so a
//   broken upstream is not hammered once per packet/second.
class AsyncTtlCache {
  constructor({ ttlMs = 6 * 3600e3, failTtlMs = 60e3, max = 2000, now = () => Date.now() } = {}) {
    this.ttlMs = ttlMs;
    this.failTtlMs = failTtlMs;
    this.max = max;
    this.now = now;
    this.map = new Map();
  }

  async get(key, loader) {
    const t = this.now();
    const hit = this.map.get(key);
    if (hit && hit.expiresAt > t) {
      if (hit.error) throw hit.error;
      return hit.promise ? hit.promise : hit.value;
    }
    if (hit) this.map.delete(key);
    const promise = Promise.resolve().then(loader);
    const entry = { promise, expiresAt: t + Math.max(this.ttlMs, 60e3) };
    this.map.set(key, entry);
    try {
      const value = await promise;
      const current = this.map.get(key);
      if (current === entry) {
        this.map.delete(key);          // re-insert so Map order reflects recency
        this.map.set(key, { value, expiresAt: this.now() + this.ttlMs });
        while (this.map.size > this.max) this.map.delete(this.map.keys().next().value);
      }
      return value;
    } catch (error) {
      const current = this.map.get(key);
      if (current === entry) {
        if (this.failTtlMs > 0) this.map.set(key, { error, expiresAt: this.now() + this.failTtlMs });
        else this.map.delete(key);
      }
      throw error;
    }
  }

  get size() { return this.map.size; }
  clear() { this.map.clear(); }
}

module.exports = { AsyncTtlCache };
