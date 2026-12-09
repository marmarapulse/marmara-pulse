'use strict';

function buildEvalrespUrl({ network, station, location, channel, time, sampleRate, fftLength }) {
  const nfreq = Math.floor(fftLength / 2);
  const minfreq = Number(sampleRate) / Number(fftLength);
  const maxfreq = Number(sampleRate) / 2;
  if (!Number.isFinite(minfreq) || minfreq <= 0 || !Number.isFinite(maxfreq) || maxfreq <= minfreq || nfreq < 8 || nfreq > 10000) {
    throw new Error('Evalresp için örnekleme frekansı aralığı geçersiz.');
  }
  const url = new URL('https://service.earthscope.org/irisws/evalresp/1/query');
  const params = url.searchParams;
  params.set('net', network);
  params.set('sta', station);
  params.set('loc', location || '--');
  params.set('cha', channel);
  params.set('time', time);
  params.set('minfreq', String(minfreq));
  params.set('maxfreq', String(maxfreq));
  params.set('nfreq', String(nfreq));
  params.set('units', 'acc');
  params.set('spacing', 'lin');
  params.set('output', 'cs');
  return url.toString();
}

function parseEvalrespComplex(body, expectedCount, expectedStep) {
  const rows = [];
  for (const line of String(body || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || /^[#*!;]/.test(trimmed)) continue;
    const values = trimmed.split(/[\s,]+/).slice(0, 3).map(Number);
    if (values.length === 3 && values.every(Number.isFinite)) {
      rows.push({ frequency: values[0], real: values[1], imag: values[2] });
    }
  }
  if (rows.length !== expectedCount) {
    throw new Error(`Evalresp frekans sayısı uyuşmuyor: ${rows.length}/${expectedCount}.`);
  }
  if (Number.isFinite(expectedStep)) {
    for (let i = 0; i < rows.length; i++) {
      const expected = (i + 1) * expectedStep;
      if (Math.abs(rows[i].frequency - expected) > Math.max(1e-6, expected * 2e-4)) {
        throw new Error('Evalresp frekans aralığı FFT kutularıyla eşleşmiyor.');
      }
    }
  }
  return rows;
}

function cosineBandpass(frequency, lowCut, lowPass, highPass, highCut) {
  if (frequency <= lowCut || frequency >= highCut) return 0;
  if (frequency >= lowPass && frequency <= highPass) return 1;
  if (frequency > lowCut && frequency < lowPass) {
    return 0.5 * (1 + Math.cos((Math.PI * (frequency - lowPass)) / (lowCut - lowPass)));
  }
  return 0.5 * (1 - Math.cos((Math.PI * (frequency - highCut)) / (highPass - highCut)));
}

function deconvolvePackedSpectrum(packed, responseRows, sampleRate, corners, waterLevel = 1e-3) {
  const nfft = packed && packed.length;
  if (!Number.isInteger(nfft) || nfft < 16 || (nfft & (nfft - 1)) !== 0 || responseRows.length !== nfft / 2) {
    throw new Error('Evalresp/FFT spektrum boyutları uyuşmuyor.');
  }
  const maxMagnitude = Math.max(...responseRows.map(row => Math.hypot(row.real, row.imag)));
  if (!Number.isFinite(maxMagnitude) || maxMagnitude <= 0) throw new Error('Evalresp yanıt genliği geçersiz.');
  const floor = maxMagnitude * Math.max(1e-8, Math.min(0.1, Number(waterLevel) || 1e-3));
  const out = Float32Array.from(packed);
  out[0] = 0;
  for (let k = 1; k <= nfft / 2; k++) {
    const row = responseRows[k - 1];
    const frequency = k * sampleRate / nfft;
    const taper = cosineBandpass(frequency, corners.lowCut, corners.lowPass, corners.highPass, corners.highCut);
    const h2 = row.real * row.real + row.imag * row.imag;
    const denominator = Math.max(h2, floor * floor);
    if (k === nfft / 2) {
      out[k] = (packed[k] * row.real / denominator) * taper;
    } else {
      const xr = packed[k];
      const xi = packed[nfft - k];
      out[k] = ((xr * row.real + xi * row.imag) / denominator) * taper;
      out[nfft - k] = ((xi * row.real - xr * row.imag) / denominator) * taper;
    }
  }
  return out;
}

module.exports = { buildEvalrespUrl, parseEvalrespComplex, deconvolvePackedSpectrum };
