import { coz, linkleriBul, PinHatasi } from '../lib/pinterest.js';

const json = (veri, status = 200) =>
  Response.json(veri, { status, headers: { 'Cache-Control': 'no-store' } });

// GET /api/pin?link=<yapıştırılan metin> → { sonuclar: [pin | { hata }] }
export async function GET(istek) {
  const metin = new URL(istek.url).searchParams.get('link') ?? '';
  const refler = linkleriBul(metin.slice(0, 8000));
  if (!refler.length) {
    return json({ hata: 'Burada bir Pinterest linki göremedim. pinterest.com/pin/… ya da pin.it/… ile başlayan linki yapıştır.' }, 400);
  }
  const sonuclar = await Promise.all(
    refler.map((ref) =>
      coz(ref).catch((e) => {
        if (e instanceof PinHatasi) return { hata: e.message };
        console.error(e);
        return { hata: 'Beklenmeyen bir hata oldu. Yeniden dene.' };
      }),
    ),
  );
  return json({ sonuclar });
}
