'use strict';

const SUPPORTED_INPUT_UNITS = new Set([
  'M', 'M/S', 'M/SEC', 'M/S2', 'M/SEC2', 'M/S^2', 'M/SEC^2', 'M/S**2', 'M/SEC**2'
]);

/**
 * SeisplotJS 3.2.x transfer() uses the first poles/zeros stage and the total
 * instrument sensitivity. It does not apply downstream FIR/coefficient filters.
 * Reject those responses rather than claiming a complete calibration.
 * Returns null when this limited, documented response model is supported.
 */
function validateSupportedResponse(response) {
  if (!response || !response.instrumentSensitivity) {
    return 'StationXML toplam instrument sensitivity içermiyor.';
  }
  const sensitivity = Number(response.instrumentSensitivity.sensitivity);
  if (!Number.isFinite(sensitivity) || sensitivity <= 0) {
    return 'StationXML instrument sensitivity geçersiz.';
  }
  const rawUnits = String(response.instrumentSensitivity.inputUnits || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!SUPPORTED_INPUT_UNITS.has(rawUnits)) {
    return `SeisplotJS yanıt düzeltmesi için desteklenmeyen fiziksel giriş birimi: ${rawUnits || 'belirsiz'}.`;
  }
  const stages = Array.isArray(response.stages) ? response.stages : [];
  const firstFilter = stages[0] && stages[0].filter;
  const isPz = !!firstFilter
    && Array.isArray(firstFilter.poles)
    && Array.isArray(firstFilter.zeros)
    && Number.isFinite(Number(firstFilter.normalizationFactor))
    && Number.isFinite(Number(firstFilter.normalizationFrequency));
  if (!isPz) {
    return 'İlk StationXML aşaması desteklenen poles/zeros (PZ) filtresi değil.';
  }
  if (stages.slice(1).some(stage => stage && stage.filter)) {
    return 'StationXML sonraki aşamalarda FIR/katsayı/ek filtre içeriyor; bu düzeltme motoru bu kanalı güvenli biçimde kalibre edemez.';
  }
  return null;
}


function normalizePhysicalUnit(value) {
  const unit = String(value || '').trim().toUpperCase().replace(/²/g, '2').replace(/\s+/g, '').replace(/\*\*/g, '');
  if (['M', 'METER', 'METERS', 'METRE', 'METRES'].includes(unit)) return 'M';
  if (['M/S', 'M/SEC', 'M/SECOND', 'M/SECONDS'].includes(unit)) return 'M/S';
  if (['M/S2', 'M/SEC2', 'M/S^2', 'M/SEC^2'].includes(unit)) return 'M/S2';
  return null;
}

function responseToAcceleration(values, sampleRate, inputUnits, outputUnits) {
  const rate = Number(sampleRate);
  if (!Array.isArray(values) || values.length < 20 || !values.every(Number.isFinite)) {
    throw new Error('Alet yanıtı sonrası örnek dizisi geçersiz veya çok kısa.');
  }
  if (!Number.isFinite(rate) || rate < 20 || rate > 500) throw new Error('Örnekleme hızı geçersiz.');
  const expected = normalizePhysicalUnit(inputUnits);
  const actual = normalizePhysicalUnit(outputUnits);
  if (!expected || !actual || expected !== actual) {
    throw new Error(`StationXML fiziksel birimi ile düzeltme çıktısı uyuşmuyor: ${actual || 'belirsiz'} / ${expected || 'belirsiz'}.`);
  }
  const dt = 1 / rate;
  if (expected === 'M/S2') return { samples: values.slice(), sampleOffsetSamples: 0, method: 'StationXML response correction; acceleration input' };
  if (values.length < 22) throw new Error('Türev hesabı için yeterli örnek yok.');
  if (expected === 'M/S') {
    const samples = [];
    for (let i = 1; i < values.length - 1; i++) samples.push((values[i + 1] - values[i - 1]) / (2 * dt));
    return { samples, sampleOffsetSamples: 1, method: 'StationXML response correction + centered first derivative (velocity to acceleration)' };
  }
  const samples = [];
  for (let i = 1; i < values.length - 1; i++) samples.push((values[i + 1] - 2 * values[i] + values[i - 1]) / (dt * dt));
  return { samples, sampleOffsetSamples: 1, method: 'StationXML response correction + centered second derivative (displacement to acceleration)' };
}

module.exports = { validateSupportedResponse, normalizePhysicalUnit, responseToAcceleration };
