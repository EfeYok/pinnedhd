// Pinterest'e gerçekten bağlanır: npm run test:canli
// Bir gün indirme bozulursa önce bunu çalıştır; Pinterest'te neyin değiştiğini gösterir.
import test from 'node:test';
import assert from 'node:assert/strict';
import { coz, linkleriBul, pinWidget } from '../lib/pinterest.js';
import { GET as indirGET } from '../api/indir.js';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';

setDefaultAutoSelectFamilyAttemptTimeout(4000);
const ac = (link) => coz(linkleriBul(link)[0]);

test('küçük kapaklı pin: 375x234 değil 1920x1200 PNG gelir ve tam iner', async () => {
  const { gorseller: [g] } = await ac('https://www.pinterest.com/pin/625367098304214763/');
  assert.deepEqual([g.tur, g.w, g.h], ['png', 1920, 1200]);
  const r = await indirGET(new Request(`http://yerel/api/indir?${new URLSearchParams({ url: g.url, ad: 'çiçek "x"/y' })}`));
  assert.match(r.headers.get('content-disposition'), /filename\*=UTF-8''%C3%A7i%C3%A7ek%20x%20y\.png$/);
  const tam = Buffer.from(await r.arrayBuffer());
  assert.equal(tam.length, g.bayt);

  // Yarım kalan indirme kaldığı yerden sürer.
  const devam = await indirGET(new Request(`http://yerel/api/indir?${new URLSearchParams({ url: g.url })}`, { headers: { Range: 'bytes=2000000-' } }));
  assert.equal(devam.status, 206);
  assert.equal(devam.headers.get('content-range'), `bytes 2000000-${g.bayt - 1}/${g.bayt}`);
  assert.ok(tam.subarray(2000000).equals(Buffer.from(await devam.arrayBuffer())));
});

test('GIF animasyonlu orijinaliyle gelir', async () => {
  assert.equal((await ac('https://in.pinterest.com/pin/144889313006046867/')).gorseller[0].tur, 'gif');
});

test('çok sayfalı pinin bütün görselleri gelir', async () => {
  assert.equal((await ac('https://www.pinterest.com/pin/88594317660688618/')).gorseller.length, 8);
});

test('kısa link açılır', async () => {
  assert.equal((await ac('https://pin.it/3FjHo9YqN')).id, '1095078465777917104');
});

test('yalnızca küçük görsel adresinden orijinal bulunur', async () => {
  const { gorseller: [g] } = await ac('https://i.pinimg.com/236x/4b/42/29/4b4229c181c415f6a33aed33e666176d.jpg');
  assert.deepEqual([g.tur, g.w], ['png', 1920]);
});

test('yedek uç nokta çalışıyor', async () => {
  assert.ok((await pinWidget('625367098304214763')).images);
});

test('silinmiş pin anlaşılır hata verir', async () => {
  await assert.rejects(ac('https://www.pinterest.com/pin/521713938082258414/'), /bulunamadı/);
});
