import { gorselBoyutu } from './boyut.js';

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const CDN = 'https://i.pinimg.com';
const UZANTILAR = ['jpg', 'png', 'gif', 'webp'];
const EN_COK_LINK = 20;

export class PinHatasi extends Error {
  constructor(mesaj, durum = 400) {
    super(mesaj);
    this.durum = durum;
  }
}

const SURE = 25_000;
const DENEME_ARALIGI = 4_000;
const EN_COK_DENEME = 4;
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

// Zayıf ağlarda bağlantı kurmak saniyeler sürebilir ya da tümden takılabilir. İkisi dışarıdan
// ayırt edilemediği için geciken deneme kesilmez; yanına yenisi açılır ve önce gelen kullanılır.
// `oku` gövdeyi okur ve süreye dahildir. Verilmezse yalnızca yanıt başlıkları süreye tabidir,
// böylece indirme akışı yarıda kesilmez.
export async function getir(url, { iptal, ...secenek } = {}, oku = (r) => r) {
  const saatler = [];
  let bitti = false;

  const dene = async () => {
    const saat = new AbortController();
    saatler.push(saat);
    const zamanlayici = setTimeout(() => saat.abort(), SURE);
    try {
      const r = await fetch(url, {
        ...secenek,
        headers: { 'User-Agent': UA, ...secenek.headers },
        signal: iptal ? AbortSignal.any([saat.signal, iptal]) : saat.signal,
      });
      if (r.status >= 500) {
        await r.body?.cancel();
        throw new Error(`HTTP ${r.status}`);
      }
      const sonuc = await oku(r);
      bitti = true;
      return { saat, sonuc };
    } finally {
      clearTimeout(zamanlayici);
    }
  };

  const denemeler = [];
  try {
    while (!bitti && !iptal?.aborted && denemeler.length < EN_COK_DENEME) {
      denemeler.push(dene());
      await Promise.race([Promise.any(denemeler).catch(() => bekle(250)), bekle(DENEME_ARALIGI)]);
    }
    const { saat, sonuc } = await Promise.any(denemeler);
    for (const s of saatler) if (s !== saat) s.abort();
    return sonuc;
  } catch {
    throw new PinHatasi('Pinterest\'e ulaşılamadı. İnternet bağlantın yavaş olabilir, yeniden dene.', 502);
  }
}

const jsonOku = async (r) => {
  const metin = await r.text();
  try { return JSON.parse(metin); } catch { return null; }
};

/* ---------- 1. Yapıştırılan metni anlamak ---------- */

// Telefondan paylaşınca linkin yanına yazı da gelir; arka arkaya yapışmış linkler de ayrılır.
const LINK = /(?:[a-z0-9-]+\.)*(?:pinterest\.[a-z]{2,3}(?:\.[a-z]{2})?|pin\.it|pinimg\.com)\/.*?(?=https?:\/\/|[\s"'<>]|$)/gi;

export function linkleriBul(metin) {
  const temiz = String(metin ?? '').trim();
  if (/^\d{6,25}$/.test(temiz)) return [{ tur: 'pin', id: temiz }];

  const bulunan = new Map();
  for (const [link] of temiz.matchAll(LINK)) {
    const ref = linkiCoz(link);
    bulunan.set(JSON.stringify(ref), ref);
  }
  return [...bulunan.values()].slice(0, EN_COK_LINK);
}

function linkiCoz(link) {
  let m;
  if (/pinimg\.com\//i.test(link)) {
    if ((m = link.match(/pinimg\.com\/(videos\/thumbnails\/originals\/[\w./-]+?\.(?:jpe?g|png|webp))/i))) {
      return { tur: 'gorsel', url: `${CDN}/${m[1]}` };
    }
    if ((m = link.match(/((?:[0-9a-f]{2}\/){3}[0-9a-f]{32})\.(\w+)/i))) {
      return { tur: 'gorsel', url: `${CDN}/originals/${m[1].toLowerCase()}.${m[2].toLowerCase()}` };
    }
    return { tur: 'bilinmeyen' };
  }
  if ((m = link.match(/pin\.it\/([\w-]+)/i))) return { tur: 'kisa', kod: m[1] };
  // /pin/123/ ve /pin/baslik-yazisi--123/
  if ((m = link.match(/\/pin\/(?:[^/?#]*--)?(\d{6,25})(?=[/?#]|$)/i))) return { tur: 'pin', id: m[1] };
  if (/\/pin\/e\d_/i.test(link)) return { tur: 'maskeli' };
  return { tur: 'bilinmeyen' };
}

/* ---------- 2. Pinterest'ten pin bilgisini almak ---------- */

async function kisaLinkiAc(kod) {
  let url = `https://api.pinterest.com/url_shortener/${kod}/redirect/`;
  for (let i = 0; i < 4; i++) {
    const r = await getir(url, { redirect: 'manual' });
    await r.body?.cancel();
    const hedef = r.headers.get('location');
    if (!hedef) break;
    const yeni = new URL(hedef, url);
    const ref = linkiCoz(yeni.href);
    if (ref.tur !== 'bilinmeyen' && ref.tur !== 'kisa') return ref;
    if (yeni.protocol !== 'https:' || !/(^|\.)pinterest\.com$|^pin\.it$/.test(yeni.hostname)) break;
    url = yeni.href;
  }
  throw new PinHatasi('Bu kısa link bir pine gitmiyor. Süresi dolmuş ya da bir panoya ait olabilir.', 404);
}

const bulunamadi = () => new PinHatasi('Pin bulunamadı. Silinmiş ya da gizli bir panoda olabilir.', 404);

async function pinKaynagi(id) {
  const yol = `/pin/${id}/`;
  const sorgu = new URLSearchParams({
    source_url: yol,
    data: JSON.stringify({ options: { id, field_set_key: 'detailed' }, context: {} }),
  });
  const yanit = (await getir(`https://www.pinterest.com/resource/PinResource/get/?${sorgu}`, {
    headers: {
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      'X-Pinterest-PWS-Handler': 'www/pin/[id].js', // bu başlık olmadan 403 döner
    },
  }, jsonOku))?.resource_response;
  if (yanit?.error?.http_status === 404) throw bulunamadi();
  return yanit?.data?.images ? yanit.data : null;
}

// Yedek: sitelere gömülen pin kutularının kullandığı uç nokta.
export async function pinWidget(id) {
  const j = await getir(`https://widgets.pinterest.com/v3/pidgets/pins/info/?pin_ids=${id}`, {}, jsonOku);
  const pin = j?.data?.[0];
  if (pin?.images) return pin;
  if (pin?.error) throw bulunamadi();
  return null;
}

export async function pinGetir(id, kaynaklar = [pinKaynagi, pinWidget]) {
  let hata;
  for (const kaynak of kaynaklar) {
    try {
      const pin = await kaynak(id);
      if (pin) return pin;
    } catch (e) {
      hata ??= e;
    }
  }
  throw hata ?? new PinHatasi('Pinterest bu pin için beklenmeyen bir yanıt verdi. Biraz sonra yeniden dene.', 502);
}

/* ---------- 3. Pindeki görselleri toplamak ---------- */

const alan = (g) => (g.w || 0) * (g.h || 0);

function enIyi(images) {
  const hepsi = Object.values(images ?? {}).filter((x) => x?.url);
  const orijinal = images?.orig ?? images?.originals;
  const secilen = orijinal?.url ? orijinal : hepsi.sort((a, b) => b.width * b.height - a.width * a.height)[0];
  return secilen ? { url: secilen.url, w: secilen.width, h: secilen.height } : null;
}

function videoKapagi(video) {
  const v = Object.values(video?.video_list ?? {}).find((x) => x?.thumbnail);
  return v ? { url: v.thumbnail, w: v.width, h: v.height } : null;
}

// Her grup pinde görünen tek bir görseldir; ilk aday o görselin kendisi, sonrakiler olası daha
// büyük kopyalarıdır. Hikâye pinlerinde `images.orig` küçük bir kapak olabildiği için blok
// görselleri de aday olur. Videonun ilk karesi seçilen kapaktan farklı bir an olabilir; bu yüzden
// yalnızca kapak yoksa kullanılır.
export function gorselGruplari(pin) {
  const kapak = enIyi(pin.images);
  const slotlar = pin.carousel_data?.carousel_slots ?? [];
  const sayfalar = pin.story_pin_data?.pages ?? [];
  let video = Boolean(pin.videos?.video_list);
  let gruplar;

  if (slotlar.length) {
    gruplar = slotlar.map((s) => [enIyi(s.images)]);
  } else if (sayfalar.length) {
    gruplar = sayfalar.flatMap((sayfa, i) => {
      const bloklar = sayfa.blocks ?? [];
      const resimler = bloklar.map((b) => enIyi(b.image?.images)).filter(Boolean);
      const videolar = [sayfa.video, ...bloklar.map((b) => b.video)].map(videoKapagi).filter(Boolean);
      if (videolar.length) video = true;
      const tam = [i === 0 && kapak, enIyi(sayfa.image?.images)].filter(Boolean);
      if (!tam.length && !resimler.length) return [videolar.slice(0, 1)];
      return resimler.length > 1 ? [tam, ...resimler.map((r) => [r])] : [[...tam, ...resimler]];
    });
  } else {
    gruplar = [[kapak ?? videoKapagi(pin.videos)]];
  }

  gruplar = gruplar.map((g) => g.filter(Boolean)).filter((g) => g.length);
  if (!gruplar.length && kapak) gruplar = [[kapak]];
  return { gruplar, video };
}

/* ---------- 4. Gerçekten var olan en büyük dosyayı bulmak ---------- */

async function ilkBaytlar(r) {
  if (r.status === 206) return new Uint8Array(await r.arrayBuffer()); // tamamı okununca bağlantı yeniden kullanılır
  const parcalar = [];
  let okunan = 0;
  for await (const p of r.body) {
    parcalar.push(p);
    okunan += p.length;
    if (okunan >= 65536) break;
  }
  return new Uint8Array(Buffer.concat(parcalar));
}

const yokla = (url) => getir(url, { headers: { Range: 'bytes=0-65535' }, redirect: 'manual' }, async (r) => {
  if (!r.ok || !r.headers.get('content-type')?.startsWith('image/')) {
    await r.body?.cancel();
    return null;
  }
  const bilgi = gorselBoyutu(await ilkBaytlar(r));
  if (!bilgi) return null;
  const toplam = r.headers.get('content-range')?.split('/')[1] ?? r.headers.get('content-length');
  return { url, ...bilgi, bayt: Number(toplam) || 0 };
});

// Küçük boylar her zaman .jpg'dir ama orijinal .png/.gif/.webp olabilir ve Pinterest'in
// kendi yanıtı bile bazen yanlış uzantı verir. Bu yüzden adres denenmeden doğru sayılmaz.
export async function gercekDosya(aday) {
  const m = aday.url.match(/((?:[0-9a-f]{2}\/){3}[0-9a-f]{32})\.(\w+)$/i);
  if (!m || aday.url.includes('/videos/')) {
    const d = aday.url.startsWith(`${CDN}/`) ? await yokla(aday.url) : null;
    return d && { ...d, onizleme: d.url, orijinal: true };
  }
  const [, yol] = m;
  const onizleme = `${CDN}/736x/${yol}.jpg`;
  const uzanti = aday.url.includes('/originals/') ? m[2].toLowerCase() : 'jpg';
  const adres = (e) => `${CDN}/originals/${yol}.${e}`;

  let dosya = await yokla(adres(uzanti));
  if (!dosya) {
    const digerleri = UZANTILAR.filter((e) => e !== uzanti);
    const sonuclar = await Promise.allSettled(digerleri.map((e) => yokla(adres(e))));
    dosya = sonuclar.map((s) => s.value).find(Boolean);
    // Ağ hatası "orijinal yok" demek değildir; sessizce küçük kopyaya düşmek yerine hata ver.
    if (!dosya) for (const s of sonuclar) if (s.status === 'rejected') throw s.reason;
  }
  if (dosya) {
    return { ...dosya, w: dosya.w || aday.w || 0, h: dosya.h || aday.h || 0, onizleme, orijinal: true };
  }
  for (const boy of ['1200x', '736x']) {
    dosya = await yokla(`${CDN}/${boy}/${yol}.jpg`);
    if (dosya) return { ...dosya, onizleme, orijinal: false };
  }
  return null;
}

const ayniOran = (a, b) => Math.abs((a.w * b.h) / (a.h * b.w) - 1) < 0.03;

// Gruptaki dosyalardan en büyüğünü seçer. Oranı farklı olan başka bir görseldir, ayrıca listelenir.
export function kopyalariBirlestir(dosyalar) {
  const sonuc = [];
  for (const d of dosyalar) {
    const i = sonuc.findIndex((s) => ayniOran(s, d));
    if (i < 0) sonuc.push(d);
    else if (alan(d) > alan(sonuc[i])) sonuc[i] = d;
  }
  return sonuc;
}

export async function gruplariCoz(gruplar) {
  const cozulen = await Promise.all(
    gruplar.map(async (g) => kopyalariBirlestir((await Promise.all(g.map(gercekDosya))).filter(Boolean))),
  );
  const gorulen = new Set();
  return cozulen.flat().filter((d) => !gorulen.has(d.url) && gorulen.add(d.url));
}

/* ---------- Hepsi bir arada ---------- */

export async function coz(ref) {
  if (ref.tur === 'kisa') ref = await kisaLinkiAc(ref.kod);

  if (ref.tur === 'maskeli') {
    throw new PinHatasi('Pinterest, giriş yapmamış tarayıcılarda pin numarasını gizliyor ve bu link dışarıdan açılmıyor. Görsele sağ tıkla, “Resim adresini kopyala”yı seç ve onu buraya yapıştır.');
  }
  if (ref.tur === 'bilinmeyen') {
    throw new PinHatasi('Bu link tek bir pine ait değil. Pano ya da profil yerine pinin kendisini açıp linkini kopyala.');
  }
  if (ref.tur === 'gorsel') {
    const gorseller = await gruplariCoz([[{ url: ref.url }]]);
    if (!gorseller.length) throw new PinHatasi('Bu görsel Pinterest\'in sunucusunda bulunamadı.', 404);
    return { id: null, baslik: '', video: false, gorseller };
  }

  const pin = await pinGetir(ref.id);
  const { gruplar, video } = gorselGruplari(pin);
  const gorseller = await gruplariCoz(gruplar);
  if (!gorseller.length) throw new PinHatasi('Pin bulundu ama içinde indirilebilir görsel yok.', 404);
  const baslik = [pin.title, pin.grid_title, pin.rich_metadata?.title, pin.description]
    .map((x) => (typeof x === 'string' ? x.trim() : ''))
    .find(Boolean) ?? '';
  return { id: ref.id, baslik: baslik.slice(0, 140), video, gorseller };
}
