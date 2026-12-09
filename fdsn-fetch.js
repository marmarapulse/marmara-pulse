'use strict';

// FDSN provider fallback with optional "hedged" requests: when hedgeMs > 0 the next
// provider is started if the previous one has not answered within hedgeMs (or has
// failed), and the first successful answer wins. This removes the worst-case
// "wait 30 s for a dead first provider" latency of strictly sequential fallback.
async function fetchFdsnFromProviders(service, params, providers, options = {}, fetchImpl = globalThis.fetch) {
  const errors = [];
  const timeoutMs = options.timeoutMs || 20000;
  const accept = options.accept || '*/*';
  const hedgeMs = Number.isFinite(options.hedgeMs) && options.hedgeMs > 0 ? options.hedgeMs : 0;

  const attempt = async (provider, signal) => {
    const endpoint = `${provider.base}/fdsnws/${service}/1/query?${params}`;
    const response = await fetchImpl(endpoint, { signal, headers: { Accept: accept } });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 260);
      throw new Error(`HTTP ${response.status}${detail ? ` (${detail})` : ''}`);
    }
    const data = options.binary ? Buffer.from(await response.arrayBuffer()) : await response.text();
    if (!data.length && !options.allowEmpty) throw new Error('boş yanıt');
    return { data, provider: provider.name, base: provider.base };
  };
  const failure = () => Object.assign(
    new Error(`${service} için erişilebilir EIDA/FDSN sağlayıcısı bulunamadı. ${errors.join(' | ')}`),
    { status: 502, details: errors });

  if (!hedgeMs) {
    for (const provider of providers) {
      try { return await attempt(provider, AbortSignal.timeout(timeoutMs)); }
      catch (error) { errors.push(`${provider.name}: ${error.message}`); }
    }
    throw failure();
  }

  return new Promise((resolve, reject) => {
    const controllers = [];
    let started = 0, inFlight = 0, settled = false, hedgeTimer = null;
    const finish = fn => { settled = true; clearTimeout(hedgeTimer); controllers.forEach(c => { try { c.abort(); } catch {} }); fn(); };
    const startNext = () => {
      clearTimeout(hedgeTimer);
      if (settled || started >= providers.length) return;
      const provider = providers[started++];
      const controller = new AbortController();
      controllers.push(controller);
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      inFlight++;
      attempt(provider, controller.signal).then(result => {
        clearTimeout(timer);
        if (!settled) finish(() => resolve(result));
      }, error => {
        clearTimeout(timer);
        inFlight--;
        if (settled) return;
        errors.push(`${provider.name}: ${controller.signal.aborted ? 'zaman aşımı' : error.message}`);
        if (started < providers.length) startNext();
        else if (inFlight === 0) finish(() => reject(failure()));
      });
      if (started < providers.length) hedgeTimer = setTimeout(startNext, hedgeMs);
    };
    startNext();
  });
}

module.exports = { fetchFdsnFromProviders };
