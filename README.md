# MARMARA PULSE 2.2.3 — SeedLink bağlantı doğrulaması ve örnek-zamanı gecikme ölçümü

## 2.2.3 değişiklikleri
- SeedLink WebSocket taşıma bağlantısı ile SeedLink protokol el sıkışması/akış aboneliği ayrı durumlar olarak raporlanır. Yalnızca soketin açılması artık `connected=true` sayılmaz.
- `/station-health` gerçek SeedLink ölçüm sayısını, ölçüm alınan istasyon sayısını ve istasyon başına son örnek bitiş zamanını, upstream gecikmesini, sunucu işleme süresini ve uçtan uca veri yaşını verir.
- Uçtan uca veri yaşı, paket işleme anından değil gerçek MiniSEED son örneğinin zaman damgasından hesaplanır. Beş saniye hedefi yalnızca `0 <= endToEndAgeMs < 5000` olan gerçek örneklerle sayılır.
- Negatif upstream yaş/saat farkı sıfıra kırpılmaz; olası saat senkronizasyonu sorununu görünür bırakır.
- Ölçüm toplamı ve son istasyon ölçümleri sınırlı bellek kullanımıyla tutulur. Gecikmeli FDSN arşiv kuyruğu SeedLink ölçüm sayacına veya canlı istasyon sayısına katılmaz.
- Sabit tarihli katalog testleri güncel tarihe bağlı olmaktan çıkarıldı.
- P-fazı seçici hâlâ operasyonel olarak doğrulanmış değildir; otomatik kamu uyarısı kapalı kalır. Bu sürüm P-fazı/erken uyarı hazır iddiasında bulunmaz.

`/station-health` içindeki yeni alanlar: `seedLink.transportConnected`, `seedLink.handshakeReady`, `seedLink.acceptedNetworks`, `seedLink.dataAgeMs`, `seedLink.measurementCount`, `seedLink.stationCountMeasured`, `seedLink.underFiveSecondsStationCount` ve `seedLink.stationMeasurements[]`.

---

# MARMARA PULSE 2.2.2 — veri akışı/gecikme düzeltmeleri

## 2.2.1 — istasyon envanteri ve harita
- Marmara haritasına kaynaklı 17 ek referans konumu eklendi: 4 KOERI, 7 GONAF/GEOFON, AFAD raporunda koordinatı verilen 5 ivmeölçer ve IZN jeomanyetik gözlemevi.
- Referans konumları FDSN sorgusundan ayrı etiketlenir; canlı dalga akışı veya aktiflik kanıtı sayılmaz. AFAD ivmeölçerleri ve IZN manyetik gözlemevi SeedLink sismik istasyonu gibi gösterilmez.
- İstasyon listesi ve CSV dışa aktarımı kayıt türü/kaynak bilgisini içerir. FDSN erişilemese bile doğrulanmış referans konumları haritada kalır.
- Ayrı harita önizlemesi `/station-preview` adresine eklendi. Harita katmanları API anahtarı gerektirmeyen CARTO/OSM kaynaklarını kullanır; service worker önbellek sürümü 2.2.1'e yükseltildi.
- Koordinat kaynakları ve kapsam sınırları: `ISTASYON_KAYNAKLARI.md`.

## Düzeltilen hatalar
- **Arşiv kuyruğu veri boşluğu:** her 20 sn'de 5 dakikalık pencere indirilip yalnızca son 10 sn iletiliyordu (verinin yarısı hiç gitmiyordu ve her tur gereksiz büyük indirme + FFT yapılıyordu). Artık 10 sn'de bir, yalnızca son iletilen uçtan başlayan (30 sn örtüşmeli) pencere indirilir; biriken veri 10 sn'lik ardışık paketler halinde boşluksuz iletilir.
- **Hann taper genlik hatası:** kalibrasyon penceresinin her iki ucu %5 Hann ile sıfıra bastırılıyor ve en yeni örnekler bu bastırılmış uçtan seçiliyordu. Bastırılmış uçlar artık yayınlanmıyor (her uçtan %5 + 1 örnek kırpılır; `calibration.trimmedEdgeSamples`).
- **StationXML / evalresp önbelleği:** dakika kovasıyla ve her akış paketinde ağdan çekiliyordu. Artık 6 saatlik, eşzamanlı çağrıları birleştiren ve hatayı 60 sn hatırlayan `AsyncTtlCache` kullanılıyor.
- **Hedged FDSN istekleri:** ilk sağlayıcı yanıt vermezse 3 sn sonra sıradaki sağlayıcı paralel denenir (en kötü durumda 30 sn beklemek yerine).
- **EMSC derinliği negatifti** (GeoJSON z değeri doğrudan kullanılıyordu); artık pozitif km.
- **Aynı kaynağın iki ayrı kaydı birleştiriliyordu** (90 sn / 18 km içindeki artçılar sessizce kayboluyordu). Bulanık eşleştirme artık yalnızca farklı kaynaklar arasında yapılır.
- **Magnitüd/konum revizyonları** istemciye hiç ulaşmıyordu; artık `update` olayıyla iletiliyor ve ekranda "REVİZE" olarak görünüyor.
- **Tek bozuk AFAD/EMSC satırı tüm sorguyu düşürüyordu**; artık satır atlanıyor.
- **Google girişi hiç etkinleşmiyordu:** sunucudaki `/config` ucu istemciden hiç çağrılmıyordu ve kimlik bilgisi sunucuda doğrulanmıyordu. Artık `GOOGLE_CLIENT_ID` ortam değişkeni `/config` ile gelir, kimlik `/auth/google` ile sunucuda doğrulanır (`aud`, e-posta doğrulaması).
- `npm start` her başlangıçta testleri çalıştırıyordu (`prestart`); tek test başarısız olursa site hiç açılmıyordu. Kaldırıldı; testler GitHub Actions'ta çalışır.
- SSE: yarı-açık bağlantı tespiti yoktu; kopma sırasında olan depremler için uyarı üretilmiyordu; tarayıcı vazgeçerse yeniden bağlanılmıyordu. Düzeltildi.
- Arşiv kuyruğu WebSocket'i koparsa sessizce duruyordu; yeniden bağlanıyor.

## Yeni
- **EMSC gerçek zamanlı WebSocket** (`wss://www.seismicportal.eu/standing_order/websocket`): yeni/revize olaylar 30 sn'lik REST sorgusunu beklemeden gelir. REST yedeği korunur.
- **AFAD artımlı sorgu:** 6 sn'de bir son 90 dakika (30 dakikada bir tam 24 saat); eskiden 10 sn'de bir 24 saatlik 1000 kayıt.
- **Gecikme ölçümü:** her yeni olay için `latencySec` (sunucunun olayı ilk gördüğü an − kaynak olay zamanı) ve `detectedAt`; SeedLink için `seedLink.lastLatencyMs`. Bunlar TÜBİTAK raporunda ölçülmüş gecikme kanıtı olarak kullanılabilir.
- Statik dosyalar bellekte brotli/gzip önbelleğiyle, ETag/304 ile sunulur (333 KB `index.html` her istekte diskten okunmuyor).
- SeedLink el sıkışması ağ gruplarına bölündü: bir ağ reddedilirse yalnızca o ağ atlanır.
- `/trigger` için IP başına dakikada 12 istek sınırı.

## Dürüst sınırlar
- AFAD'ın herkese açık bir canlı sismograf dalga akışı yoktur; bu paket AFAD olay kataloğunu (olay oluştuktan sonra) ve Kandilli/AFAD istasyonlarını açık FDSN/SeedLink servislerinden alır. Gerçek P-dalgası tabanlı erken uyarı için düşük gecikmeli, doğrulanmış çok istasyonlu SeedLink verisi ve P-fazı seçici gerekir; bu sürümde kamuya açık otomatik uyarı kapalıdır.
- Bu sürüm sandbox'ta canlı AFAD/EMSC/SeedLink/EarthScope'a bağlanılamadan hazırlandı; birim ve yerel entegrasyon testleri geçti. Dağıtımdan sonra `/sources`, `/station-health` ve `/early-warning-health` uçlarıyla canlı doğrulama yapın.

# MARMARA PULSE 2.1.0 — persistent SeedLink v4 station streaming

## 2.1.0 — persistent SeedLink v4 station streaming
- Opening the station network now loads public FDSN metadata, prioritizes stations around Marmara, checks real vertical channels, and automatically attempts up to three station feeds.
- The feed discovery includes Kandilli networks `KO`, `IJ`, `TL`, `6G_2013` and the AFAD national network `TU` where the selected public provider actually exposes data.
- The FDSN archive poller searches a five-minute window every 20 seconds and forwards the newest calibrated ten-second packet. The UI shows the sample delay; this remains delayed archive data, not SeedLink or guaranteed live streaming.


### 2.1.0 implementation details

- At Node service startup, the backend attempts one persistent SeedLink v4 WSS connection to `wss://rtserve.earthscope.org/seedlink`; it requests vertical channels from `KO`, `IJ`, `TL`, `TU`, and `6G_2013` network patterns.
- SeedLink is a near-real-time stream protocol. The service reconnects with bounded exponential backoff after disconnects.
- miniSEED payloads are buffered by station/channel and only passed to the station engine after StationXML response correction and physical-unit checks succeed. Raw counts are never converted by guesswork.
- `/station-health` reports upstream connection state separately from fresh, calibrated data. `seedLink.lastDataAt` and `seedLink.calibratedPackets` must advance before real data is considered verified.
- When the browser station panel is opened it connects to the local relay automatically and checks server-side health. The upstream connection itself belongs to the Node server, not the browser tab.
- The existing delayed FDSN archive-tail fallback is still automatically attempted when the station panel is opened; it is not labelled as a continuous real-time stream and its browser-held tail session ends when that browser connection closes.

## 2.0.2 — interface and provenance corrections
- Manual edits to the soil profile are labelled as user-entered and unverified; only a reviewed geotechnical report can establish measurement provenance.
- The neighborhood batch action is capped at the first 40 visible, not-yet-calculated locations per run.
- Vs30 is explicitly described as a topographic estimate, not a field measurement.
- Technical logs are collapsed by default and station triggers are described as research candidates.
- Client-side earthquake alerts work while the page is open. Background push delivery is not implemented in this build.

These changes do not create a SeedLink connection, a public early-warning service, or a validated earthquake prediction system. The archive-tail station mode remains delayed FDSN polling.

## What changed
- Station inventory and per-station channel metadata pass through the application server (`/kandilli/stations`, `/kandilli/channels`).
- StationXML response requests try the EIDA Federator first, then EarthScope, then KOERI. MiniSEED requests try KOERI first, then the EIDA Federator and EarthScope.
- `/kandilli/health` checks waveform and station-metadata services separately. It reports service reachability only; it is not proof that a selected station has a usable record or that calibration succeeded.
- `/kandilli/stations` searches the Turkey bounding box through public FDSN station metadata. The station selector covers `KO`, `IJ`, `TL`, `6G_2013`, and `TU` when exposed by the public FDSN provider.
- The UI discovers each selected station's active vertical `Z` channel and location code rather than assuming every station has `HHZ`.
- WebSocket origin validation permits the deployment's same origin by default, unless an explicit `ALLOWED_ORIGINS` allowlist is configured.
- Archive packets preserve their real sample timing; long gaps reset the station's STA/LTA memory rather than leaving that station permanently blocked.

## Start
Node.js 18 or newer:

```sh
npm install
npm start
```

## Data path
1. The application obtains station and channel metadata through EIDA FDSN Station.
2. It requests the matching MiniSEED time window through FDSN DataSelect.
3. It requests StationXML `level=response` for the exact network, station, location, channel and time interval.
4. It matches the response to the waveform channel and active metadata epoch.
5. It applies response correction only when the response is supported by the installed SeisplotJS implementation, then converts the corrected physical quantity to acceleration using the correct derivative order: displacement → second derivative, velocity → first derivative, acceleration → no derivative.
6. Unsupported responses, missing responses, mismatched epochs/channels, invalid units, or invalid samples fail closed and are not forwarded to the station engine.

### Calibration limitation
SeisplotJS 3.2.x `transfer()` uses a first-stage poles/zeros filter plus overall instrument sensitivity; its implementation does not apply downstream FIR/coefficient filters. This package rejects StationXML responses with downstream filters rather than mislabelling those data as fully calibrated. Channels requiring full multi-stage response correction need a response engine that supports all StationXML stages before they can be used by the station engine.

The acceleration conversion is unit-aware: corrected displacement uses a centered second derivative, corrected velocity uses a centered first derivative, and corrected acceleration is passed through unchanged. It must still be validated with real reference MiniSEED/StationXML pairs and known instrument responses before scientific or operational use.

## Archive tail versus real-time streaming
`/ws/kandilli-live` is **not SeedLink**. It polls the FDSN archive every 20 seconds using a five-minute lookback window, selects the newest ten-second segment, and only forwards calibrated packets. Provider publication latency or access restrictions may mean no packets arrive. The UI labels the sample delay; the `liveStream` field deliberately remains `false`.

EarthScope documents a SeedLink-over-WebSocket service at `wss://rtserve.earthscope.org/seedlink`, but this package does not claim that the selected KOERI stations are present on that service. Actual stream availability and access rights must be checked first.

## Early-warning boundary
The STA/LTA + multi-station quorum logic only produces an experimental trigger candidate. It does not detect a validated P phase, calculate a public warning lead time, or provide a safety guarantee. No siren or public warning is enabled. Real-time low-latency station agreements, full response handling, station-by-station calibration, event replay validation, and false-positive/false-negative testing are prerequisites.

## Verification notes
The included automated tests cover station validation, network coverage, continuity reset, and response-model checks. Controlled HTTP mock checks are routing checks only, not live provider tests. This build does not claim that a real MiniSEED record was downloaded or a real station was calibrated in the build environment. Live provider access still requires a successful deployed-server check.

## Official references
- ORFEUS/EIDA service status: https://orfeus-eu.org/data/eida/webservices/
- EIDA Federator: https://orfeus-eu.org/data/eida/nodes/FEDERATOR/
- EIDA FDSN Station: https://orfeus-eu.org/data/eida/webservices/station/
- EIDA FDSN DataSelect: https://orfeus-eu.org/data/eida/webservices/dataselect/
- SeisplotJS MiniSEED API: https://crotwell.github.io/seisplotjs/api/miniseed.html
- SeisplotJS StationXML API: https://crotwell.github.io/seisplotjs/api/stationxml.html
- SeisplotJS response-transfer source: https://github.com/crotwell/seisplotjs/blob/v3.2.7/src/transfer.mts
- EarthScope SeedLink documentation: https://docs.earthscope.org/service/seedlink

## Kurulum notu (Türkçe)
GitHub/Render üzerine yükleme adımları ve güvenlik uyarıları için `KURULUM_TR.txt` dosyasına bakın. Gerçek `.env` dosyası ve gizli token GitHub deposuna yüklenmemelidir.

## 2.1.0 — Sunucu tarafında SeedLink akışı

- Node sunucusu açıldığında EarthScope SeedLink v4 WSS servisine tek bir arka plan bağlantısı kurmayı dener (`wss://rtserve.earthscope.org/seedlink`).
- KO, IJ ve TL ağları için dikey kanallar istenir; bağlantı kesilirse artan bekleme aralıklarıyla yeniden bağlanılır.
- Gelen SeedLink miniSEED paketleri gerçek veri olarak ayrıştırılır. Yalnızca StationXML alet yanıtı uygulanıp fiziksel ivmeye çevrilebilen örnekler istasyon motoruna gönderilir. Ham sayım verisi ivme veya tetik olarak kullanılmaz.
- `/station-health`, upstream bağlantıyı, alınan paket sayısını, kalibre edilen paket sayısını, son veri zamanını ve hataları ayrı ayrı raporlar. Sadece WebSocket bağlantısı gerçek veri kanıtı sayılmaz.
- FDSN arşiv kuyruğu yedek/gecikmeli kaynak olarak korunur. Arşiv sorgusu sürekli gerçek zamanlı yayın olarak etiketlenmez.
- İstasyon ekranı açıldığında tarayıcı relay bağlantısını otomatik açar; bağlantı koparsa ekran yeniden bağlanmayı dener. Asıl SeedLink bağlantısı tarayıcıya değil Node sunucusuna aittir.

### Arka planda çalışma sınırı

Bu sürümün arka plan akışı sunucu süreci çalıştığı sürece tarayıcı sekmesinden bağımsızdır. Android tarayıcısı/PWA kapalıyken cihaz üzerinde sürekli çalışan bir JavaScript süreci garanti edilemez. Ayrıca Render'ın ücretsiz web hizmetleri boşta kaldığında uykuya geçebilir; bu durumda sunucu bağlantısı da durur ve hizmet yeniden başlatıldığında tekrar kurulur. Kesintisiz 7/24 çalışma için sürekli çalışan bir sunucu/worker planı gerekir. Bu paket tek başına Render planını değiştirmez.

### Canlı doğrulama

Yerel testler SeedLink v4 paket çerçevesi çözümlemesini, el sıkışma komutlarını ve mevcut istasyon motoru doğrulamalarını sınar. Gerçek upstream bağlantı, açık istasyon erişimi ve canlı kalibrasyon ancak dağıtılmış sunucu `/station-health` üzerinden `seedLink.lastDataAt` ve `calibratedPackets` artışı gösterdiğinde doğrulanmış sayılır.


## 2.1.1 — station calibration and archive delay correction
- StationXML input units are now respected: displacement, velocity and acceleration are converted to acceleration with the appropriate derivative order.
- The corrected output unit is checked against the StationXML input unit before any waveform is accepted.
- FDSN archive-tail packets may be up to five minutes old; this bounded allowance applies only to the archive-tail poller. The external station-ingest endpoint retains its default 30-second freshness limit.
- Added regression tests for all three physical-unit paths and the bounded archive delay.
