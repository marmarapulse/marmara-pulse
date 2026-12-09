# Marmara Pulse 2.2.3 — Kurtarma notları

## Bu paketin dayanağı

Bu paket, Library'de saklanan `marmara-pulse-2.2.2.zip` yedeği üzerine hazırlanmıştır. Yedek 8 Aralık 2026 07:04 UTC'de kaydedilmişti. Render'daki `marmara-pulse-1` servisi ise 8 Aralık 2026 12:54 UTC'de `f1088588d40299a79f42f01b81392c8b10547873` commit'inden başarıyla dağıtılmış görünüyor. Dolayısıyla bu kurtarma ZIP'i Render'da çalışan en son kaynak kodun birebir kopyası değildir.

GitHub API, `yuceberat11-pixel/marmara-pulse` deposunu okurken 403 `Your account was suspended` döndürdü. Bu yüzden 07:04 UTC sonrası commitlerin içerikleri alınamadı. Render dağıtım geçmişinde görülen daha yeni commit mesajları:

- Fix browser startup syntax error in alert explanation
- Fix duplicate triggerStations declaration
- Bind system decision panel to live readiness and groups
- Expose live station trigger groups in readiness
- Fix live waveform freshness using final sample time
- Hide stale station ages from early warning interface
- Test strict five-second live waveform boundary
- Require strictly under five-second live data for readiness
- Enforce strict sub-5s live-only station gate
- Retain delayed SeedLink waveforms in isolated 24-hour event archive

Bu nedenle yeni GitHub deposuna aktarım öncesinde bu commitlerin değişiklikleriyle bu yedek karşılaştırılmalı/uzlaştırılmalıdır. Bu not, sonraki arayüz ve karar paneli düzeltmelerinin yanlışlıkla kaybedilmesini önlemek için eklendi.

## 2.2.3 içinde yapılan gerçek kod değişiklikleri

1. SeedLink WebSocket taşıma bağlantısı (`transportConnected`) ile protokol el sıkışması/akış aboneliği (`handshakeReady`, `connected`) ayrıldı. Soketin açılması tek başına SeedLink akışı hazır demiyor.
2. İstasyon başına son ölçüm kaydı eklendi: gerçek örnek başlangıç/bitiş zamanları, upstream'e varış zamanı, işleme bitiş zamanı, upstream gecikmesi, sunucu işleme süresi ve uçtan uca yaş.
3. Son örnek zamanı `timestamp + (sampleCount - 1) / sampleRate` ile hesaplanıyor. Bir sonraki örneğin başlangıç sınırı olan exclusive end zamanıyla karıştırılmıyor.
4. Negatif yaşlar sıfıra kırpılmıyor. Gelecek zaman damgası canlı veri veya 5 saniye başarısı sayılmıyor.
5. Erken uyarı istasyon tazeliği, paketin sunucuya işlendiği zamandan değil gerçek son örnek zamanından kontrol ediliyor.
6. `/station-health` ölçüm toplamını, ölçülen SeedLink istasyon sayısını, 5 saniye altındaki güncel istasyon sayısını ve istasyon bazlı ölçümleri sunuyor.
7. Katalog testleri sabit tarihli veriyle çalışacak şekilde sabitlendi; güncel sistem tarihine bağlı rastgele başarısızlık giderildi.

## Test durumu

- 57 yerel birim/regresyon testi geçti.
- Sunucu entegrasyon testleri için gereken `ws` ve StationXML testleri için gereken `@xmldom/xmldom` paketleri bu çalışma ortamında kurulu olmadığından tam `npm test` entegrasyon turu tamamlanamadı. Yeni GitHub deposuna yükledikten sonra CI/Render ortamında `npm install && npm test` çalıştırılmalıdır.
- Gerçek EarthScope SeedLink bağlantısı ve gerçek Türkiye istasyon verisi bu yerel testlerde doğrulanmış değildir. Canlı doğrulama ancak dağıtım sonrası `/station-health` verisiyle yapılır.
- P-fazı seçici bu pakette operasyonel olarak uygulanmış/doğrulanmış değildir. Otomatik kamu uyarısı kapalıdır.

## Render durumu (9 Aralık 2026 kontrolü)

- `marmara-pulse-1` servisi Render'da `not_suspended`, `autoDeploy=yes`, `main` dalına bağlı görünüyor; repo URL'si askıya alınmış GitHub deposu.
- Son görülen başarılı dağıtım 8 Aralık 2026 12:54 UTC'deki yukarıdaki commit.
- 9 Aralık kontrolünde Render log sorgusu kayıt döndürmedi. Bu nedenle SeedLink bağlantısı, paket akışı ve 5 saniye hedefi canlıda doğrulanmış sayılamaz.
- Bu kurtarma çalışmasında mevcut Render servisine kod dağıtılmadı ve servis ayarları değiştirilmedi.
