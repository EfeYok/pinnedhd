# PinnedHD

Pinterest linkini yapıştır, görseli Pinterest'te duran en büyük boyutunda indir.

**https://pinnedhd.vercel.app** (`main` dalına her push yeni sürümü yayınlar)

## Yerelde çalıştırma

Bağımlılığı yok, Node 20+ yeter.

```sh
npm start                  # http://localhost:4321
HOST=0.0.0.0 npm start     # aynı Wi-Fi'daki telefondan: http://<bilgisayarın-ip'si>:4321
```

`pinterest.com/pin/…`, `pin.it/…` ve `i.pinimg.com/…` adreslerini tanır. Aynı anda birden çok link yapıştırılabilir (en çok 20).

## Neden diğerleri bozuk?

- Küçük kopyalar hep `.jpg`'dir ama orijinal `.png`, `.gif` ya da `.webp` olabilir. Adreste `736x` yerine `originals` yazmak bu durumda 403 verir.
- Pinterest'in kendi yanıtı bile bazen yanlış uzantı ya da küçük bir kapak verir (375×234 yazan pinin gerçeği 1920×1200 çıkabiliyor).

PinnedHD bu yüzden adresi tahmin etmez: adayları Pinterest'in sunucusunda dener, boyutu dosyanın içinden okur, en büyüğünü verir.

## Sınırlar

- Video indirmez, yalnızca kapak karesini verir.
- Gizli panolardaki ve silinmiş pinler açılmaz.
- Giriş yapmadan gezerken adres `/pin/e1_…` biçimindeyse Pinterest pin numarasını gizliyordur. Görsele sağ tıklayıp "Resim adresini kopyala" ile alınan adresi yapıştır.

## Bir gün bozulursa

```sh
npm test            # ağ gerektirmez
npm run test:canli  # gerçek Pinterest'e bağlanır, neyin değiştiğini gösterir
```

Pinterest ile konuşan her şey `lib/pinterest.js` içinde.
