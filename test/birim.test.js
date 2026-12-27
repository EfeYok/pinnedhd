// Ağ gerektirmez: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { linkleriBul, gorselGruplari, kopyalariBirlestir, getir, PinHatasi } from '../lib/pinterest.js';
import { gorselBoyutu } from '../lib/boyut.js';
import { GET as pinGET } from '../api/pin.js';
import { GET as indirGET } from '../api/indir.js';

const HASH = '4b/42/29/4b4229c181c415f6a33aed33e666176d';

test('pin linkinin bütün biçimleri tanınır', () => {
  const id = { tur: 'pin', id: '625367098304214763' };
  for (const link of [
    'https://www.pinterest.com/pin/625367098304214763/',
    'https://tr.pinterest.com/pin/625367098304214763',
    'pinterest.co.uk/pin/625367098304214763/?mt=login',
    'https://www.pinterest.com/pin/625367098304214763/sent/?invite_code=x&sfo=1',
    'https://www.pinterest.com/pin/free-4k-desktop-wallpaper--625367098304214763/',
    'Şuna bak! https://www.pinterest.com/pin/625367098304214763/ çok güzel',
    ' 625367098304214763 ',
  ]) assert.deepEqual(linkleriBul(link), [id], link);
});

test('kısa link, görsel adresi ve pin olmayan linkler ayrılır', () => {
  assert.deepEqual(linkleriBul('https://pin.it/3FjHo9YqN'), [{ tur: 'kisa', kod: '3FjHo9YqN' }]);
  assert.deepEqual(linkleriBul(`https://i.pinimg.com/736x/${HASH}.jpg`), [{ tur: 'gorsel', url: `https://i.pinimg.com/originals/${HASH}.jpg` }]);
  assert.equal(linkleriBul('https://www.pinterest.com/kentbrew/')[0].tur, 'bilinmeyen');
  assert.equal(linkleriBul('https://www.pinterest.com/pin/e1_AfqPShw/')[0].tur, 'maskeli');
  assert.deepEqual(linkleriBul('https://example.com/a.jpg'), []);
  assert.deepEqual(linkleriBul(''), []);
});

test('yapışık ve tekrarlı linkler ayrıştırılır', () => {
  const metin = 'https://pin.it/aaaaaa1https://www.pinterest.com/pin/111111111/ https://pin.it/aaaaaa1';
  assert.equal(linkleriBul(metin).length, 2);
});

const boy = (url, width, height) => ({ url, width, height });

test('hikâye pininde blok görseli aday olur, videonun ilk karesi kapağın yerine geçmez', () => {
  const orig = boy('https://i.pinimg.com/originals/kapak.jpg', 375, 234);
  const blok = boy('https://i.pinimg.com/originals/blok.jpg', 1920, 1200);
  const hikaye = gorselGruplari({ images: { orig }, story_pin_data: { pages: [{ blocks: [{ image: { images: { originals: blok } } }] }] } });
  assert.deepEqual(hikaye.gruplar.map((g) => g.map((x) => x.w)), [[375, 1920]]);

  const video = gorselGruplari({ images: { orig }, videos: { video_list: { V: { thumbnail: 'https://x/t.jpg', width: 1440, height: 1920 } } } });
  assert.equal(video.video, true);
  assert.deepEqual(video.gruplar.map((g) => g.map((x) => x.url)), [[orig.url]]);
});

test('carousel: her kare ayrı görseldir ve en büyük boy seçilir', () => {
  const slot = (n) => ({ images: { '236x': boy(`s${n}`, 236, 236), '736x': boy(`b${n}`, 736, 736) } });
  const { gruplar } = gorselGruplari({ images: {}, carousel_data: { carousel_slots: [slot(1), slot(2)] } });
  assert.deepEqual(gruplar.map((g) => g[0].url), ['b1', 'b2']);
});

test('aynı orandaki büyük kopya küçüğün yerine geçer, farklı oran ayrı kalır', () => {
  const r = kopyalariBirlestir([{ url: 'a', w: 375, h: 234 }, { url: 'b', w: 1920, h: 1200 }, { url: 'c', w: 1000, h: 1500 }]);
  assert.deepEqual(r.map((x) => x.url), ['b', 'c']);
});

test('gerçek boyut dosya başlığından okunur', () => {
  const b = (...p) => new Uint8Array(Buffer.concat([...p.map((x) => Buffer.from(x)), Buffer.alloc(40)]));
  assert.deepEqual(gorselBoyutu(b([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13], 'IHDR', [0, 0, 7, 128, 0, 0, 4, 176])), { tur: 'png', w: 1920, h: 1200 });
  assert.deepEqual(gorselBoyutu(b('GIF89a', [0x1c, 2, 0x90, 1])), { tur: 'gif', w: 540, h: 400 });
  assert.deepEqual(gorselBoyutu(b([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc4, 0, 3, 0, 0xff, 0xc2, 0, 17, 8, 1, 0xde, 2, 0x80])), { tur: 'jpg', w: 640, h: 478 });
  assert.deepEqual(gorselBoyutu(b('RIFF', [0, 0, 0, 0], 'WEBPVP8X', [10, 0, 0, 0, 0, 0, 0, 0], [0xc1, 1, 0], [0xc1, 1, 0])), { tur: 'webp', w: 450, h: 450 });
  assert.equal(gorselBoyutu(b('<?xml version="1.0"?>')), null);
});

test('indirme ucu Pinterest dışındaki adresleri reddeder', async () => {
  for (const url of [
    'http://127.0.0.1/a.jpg', 'https://example.com/a.jpg', 'https://i.pinimg.com.example.com/x/a.jpg',
    'https://i.pinimg.com@example.com/x/a.jpg', 'https://example.com/?https://i.pinimg.com/x/a.jpg', 'https://i.pinimg.com/x/a.svg', '',
  ]) {
    const r = await indirGET(new Request(`http://yerel/api/indir?${new URLSearchParams({ url })}`));
    assert.equal(r.status, 400, url);
  }
});

test('link yoksa anlaşılır hata döner', async () => {
  const r = await pinGET(new Request('http://yerel/api/pin?link=merhaba'));
  assert.equal(r.status, 400);
  assert.match((await r.json()).hata, /Pinterest linki/);
});

test('ağ: takılan ve 5xx veren deneme yedeklenir, yavaş deneme kesilmez', async (t) => {
  let istek = {};
  const s = createServer((req, res) => {
    const n = (istek[req.url] = (istek[req.url] ?? 0) + 1);
    if (req.url === '/takilan' && n === 1) return; // hiç yanıt vermez
    if (req.url === '/bozuk') return void res.writeHead(n === 1 ? 503 : 200).end(`${n}`);
    if (req.url === '/cokmus') return void res.writeHead(500).end();
    // İkisi de 5 sn sürer: ilki kesilseydi yanıt 9 sn'de gelirdi.
    if (req.url === '/yavas') return void setTimeout(() => res.end(`${n}`), 5000);
    res.end(`${n}`);
  }).listen(0, '127.0.0.1');
  await new Promise((r) => s.on('listening', r));
  t.after(() => { s.closeAllConnections(); s.close(); });
  const al = (yol) => getir(`http://127.0.0.1:${s.address().port}${yol}`, {}, (r) => r.text());

  const basla = performance.now();
  const [takilan, bozuk, yavas] = await Promise.all([al('/takilan'), al('/bozuk'), al('/yavas'), assert.rejects(al('/cokmus'), PinHatasi)]);
  assert.deepEqual([takilan, bozuk, yavas], ['2', '2', '1']);
  assert.ok(performance.now() - basla < 7000);
  assert.equal(await al('/hizli'), '1');
  assert.equal(istek['/hizli'], 1);
});
