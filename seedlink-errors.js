'use strict';

function isStaleWaveformError(error) {
  const message = typeof error === 'string' ? error : String(error?.message || '');
  return /Paket zaman damgası \d+ saniyeden eski/.test(message);
}

module.exports = { isStaleWaveformError };
