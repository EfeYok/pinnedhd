// Bağımlılıksız yerel sunucu. Vercel'de kullanılmaz; orada api/ ve public/ doğrudan çalışır.
import { createServer } from 'node:http';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import * as pin from './api/pin.js';
import * as indir from './api/indir.js';

// Node, bir adrese yarım saniyede bağlanamazsa vazgeçer; yavaş ağlarda bu rastgele hata demektir.
setDefaultAutoSelectFamilyAttemptTimeout(4000);

const PORT = Number(process.env.PORT) || 4321;
const HOST = process.env.HOST || '127.0.0.1'; // telefondan açmak için HOST=0.0.0.0
const API = { '/api/pin': pin, '/api/indir': indir };
const DOSYA = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/favicon.svg': ['favicon.svg', 'image/svg+xml'],
};

const sunucu = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (req.method !== 'GET') return void res.writeHead(405).end();

    if (DOSYA[url.pathname]) {
      const [ad, tur] = DOSYA[url.pathname];
      const govde = await readFile(new URL(`./public/${ad}`, import.meta.url));
      return void res.writeHead(200, { 'Content-Type': tur, 'Cache-Control': 'no-cache' }).end(govde);
    }
    const uc = API[url.pathname];
    if (!uc) return void res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Bulunamadı');

    const iptal = new AbortController();
    res.on('close', () => iptal.abort());
    const yanit = await uc.GET(new Request(url, {
      signal: iptal.signal,
      headers: req.headers.range ? { Range: req.headers.range } : {},
    }));
    res.writeHead(yanit.status, Object.fromEntries(yanit.headers));
    if (yanit.body) await pipeline(Readable.fromWeb(yanit.body), res);
    else res.end();
  } catch (e) {
    if (res.destroyed) return; // kullanıcı indirmeyi iptal etti
    console.error(e);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
});

sunucu.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `${PORT} portu dolu. Başka bir portla dene: PORT=4322 npm start` : e);
  process.exit(1);
});
sunucu.listen(PORT, HOST, () => console.log(`PinnedHD hazır: http://localhost:${PORT}`));
