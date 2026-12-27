import { getir, PinHatasi } from '../lib/pinterest.js';

// GET /api/indir?url=<i.pinimg.com adresi>&ad=<dosya adı>
// Tarayıcılar başka sitedeki dosyada `download` özniteliğini yok sayar; bu yüzden dosya buradan
// "ek" olarak geçer. Yalnızca Pinterest'in görsel sunucusuna izin var, genel bir proxy değildir.
const IZINLI = /^https:\/\/i\.pinimg\.com\/(?:[\w-]+\/)+[\w.-]+\.(jpe?g|png|gif|webp)$/i;

const metin = (yazi, status) =>
  new Response(yazi, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

export async function GET(istek) {
  const p = new URL(istek.url).searchParams;
  const url = p.get('url') ?? '';
  const uzanti = url.match(IZINLI)?.[1].toLowerCase();
  if (!uzanti) return metin('Geçersiz görsel adresi.', 400);

  // Yarım kalan indirme kaldığı yerden sürdürülebilsin.
  const aralik = istek.headers.get('range')?.match(/^bytes=\d+-\d*$/)?.[0];

  let r;
  try {
    r = await getir(url, { redirect: 'manual', iptal: istek.signal, headers: aralik ? { Range: aralik } : {} });
  } catch (e) {
    if (!(e instanceof PinHatasi)) throw e;
    return metin(e.message, e.durum);
  }
  const tur = r.headers.get('content-type') ?? '';
  if (!r.ok || !tur.startsWith('image/')) {
    await r.body?.cancel();
    return metin('Görsel Pinterest\'in sunucusunda bulunamadı.', 404);
  }

  const ad = (p.get('ad') ?? '').replace(/[\u0000-\u001f\u007f"\\/:*?<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100).toWellFormed() || 'pinterest';
  const utf8 = encodeURIComponent(`${ad}.${uzanti}`).replace(/['()]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);
  const ascii = `${ad}.${uzanti}`.replace(/[^\x20-\x7e]/g, '_');
  const headers = {
    'Content-Type': tur,
    'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${utf8}`,
    'X-Content-Type-Options': 'nosniff',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=3600',
  };
  for (const ad of ['Content-Length', 'Content-Range', 'ETag']) {
    const deger = r.headers.get(ad);
    if (deger) headers[ad] = deger;
  }
  return new Response(r.body, { status: r.status, headers });
}
