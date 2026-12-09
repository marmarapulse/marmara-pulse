# Marmara Pulse — doğrulanmış ek istasyon konumları

Bu ek liste yalnızca **konum envanteridir**. Bir kaydın listede bulunması istasyonun şu anda çalıştığını, SeedLink'e bağlı olduğunu veya erken uyarıda kullanılabileceğini göstermez. Canlılık yalnızca güncel, kalibre edilmiş ve zaman damgası doğrulanmış dalga paketiyle belirlenir.

## KOERI (KO)

| Kod | Konum | Enlem | Boylam | Kaynak |
|---|---|---:|---:|---|
| ADVT | Abdülvahap, İznik | 40.4332 | 29.7383 | NSF SAGE / KOERI |
| YLV | Yeniköy, Orhangazi | 40.5658 | 29.3708 | NSF SAGE / KOERI |
| YLVH | Çiftlikköy, Yalova | 40.6953 | 29.3703 | NSF SAGE / KOERI |
| YKBL | Yakuplu, Beylikdüzü | 40.9908 | 28.6678 | NSF SAGE / KOERI |

## GONAF (GEOFON; AFAD istasyon bilgi tablosu)

| Kod | Konum | Enlem | Boylam |
|---|---|---:|---:|
| BOZB | Bozburun | 40.5346 | 28.7823 |
| BUAD | Büyükada | 40.8401 | 29.1232 |
| KRTK | Kurtköy | 40.5904 | 29.2092 |
| SIVR | Esenköy | 40.5962 | 28.9221 |
| TESV | Teşvikiye | 40.6353 | 29.0819 |
| TUZL | İçmeler, Tuzla | 40.8151 | 29.2744 |
| SIVA | Sivriada | 40.8768 | 28.9722 |

## AFAD ivmeölçerleri

AFAD'ın 23 Nisan 2025 Marmara Denizi depremi ön değerlendirme raporundaki Tablo 3.1'de yer alan beş istasyon:

| Kod | İlçe | Enlem | Boylam |
|---|---|---:|---:|
| 3429 | Silivri | 41.0849 | 28.2596 |
| 5906 | Marmaraereğlisi | 40.9734 | 27.9316 |
| 3428 | Avcılar | 40.9846 | 28.7296 |
| 3415 | Küçükçekmece | 41.0273 | 28.7585 |
| 5917 | Çerkezköy | 41.2706 | 28.0054 |

## Jeomanyetik gözlemevi

| Kod | Konum | Enlem | Boylam | Yükseklik |
|---|---|---:|---:|---:|
| IZN (IAGA kodu) | İznik Manyetik Gözlemevi | 40.4980 | 29.7250 | 256 m |

IZN bir sismometre değildir; manyetik alan ölçen jeomanyetik gözlemevidir. Uygulamada `MAG.IZN` olarak ayrı bir türde gösterilir; `MAG` burada FDSN ağ kodu değildir. Bu nedenle sismik dalga istasyonu gibi sınıflandırılmaz.

## Kaynaklar

- KOERI istasyon metaverisi: https://ds.iris.edu/mda/KO/ADVT/ ; https://ds.iris.edu/mda/KO/YLV/ ; https://ds.iris.edu/mda/KO/YLVH/ ; https://ds.iris.edu/mda/KO/YKBL/
- AFAD istasyon envanteri ve GONAF konum tablosu: https://deprem.afad.gov.tr/content/47
- AFAD 23 Nisan 2025 Marmara Denizi depremi ön değerlendirme raporu (Tablo 3.1): https://deprem.afad.gov.tr/assets/pdf/marmara-denizi-depremi.pdf
- IZN koordinatı / IAGA gözlemevi kaydı: https://isgi.unistra.fr/observatory.php?obs=IZN
- İznik Jeomanyetik Gözlemevi, Boğaziçi Üniversitesi: https://iznik.bogazici.edu.tr/en/pages/iznik-geomagnetic-observatory/3538
