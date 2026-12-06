// Сервер показа: отдаёт файлы папки показа и связывает презентации с пультом на телефоне.
// Лежит в system/, корень показа — папка выше: presentations/, calibration/, notes/.
// Запуск: node system/server.mjs [порт]   (Node 18+, без зависимостей)
//   страница для OBS:  http://localhost:8080/presentations/dome-<slug>.html#obs
//   пульт на телефоне: http://<IP компьютера>:8080/?k=<код>   (код печатается при запуске)
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PRES = path.join(DIR, 'presentations');
const PORT = +(process.argv[2] || process.env.PORT || 8080);
// код пульта постоянный: создаётся при первом запуске и хранится в system/remote-key.txt
// (файл можно отредактировать, чтобы задать свой код; DOME_KEY перекрывает его на один запуск)
const KEY_FILE = path.join(DIR, 'system', 'remote-key.txt');
function loadKey() {
  if (process.env.DOME_KEY) return process.env.DOME_KEY;
  try { const k = fs.readFileSync(KEY_FILE, 'utf8').trim(); if (/^\w{1,32}$/.test(k)) return k; } catch (e) {}
  const k = String(crypto.randomInt(1000, 10000));
  try { fs.writeFileSync(KEY_FILE, k + '\n'); } catch (e) { console.error('Не удалось сохранить код пульта: ' + e.message); }
  return k;
}
const KEY = loadKey();
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.md': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json' };

const pages = new Map();     // deck → Set(res): открытые презентации (OBS, браузер)
const remotes = new Map();   // deck → Set(res): открытые пульты
const states = new Map();    // deck → последнее состояние страницы

const log = (...a) => console.log(`  [${new Date().toLocaleTimeString('ru-RU')}]`, ...a);
const set = (m, k) => (m.get(k) || m.set(k, new Set()).get(k));
const sse = (res, ev, data) => res.write(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`);
const decks = () => (fs.existsSync(PRES) ? fs.readdirSync(PRES) : []).filter(f => /\.html$/.test(f) && f.startsWith('dome-')).sort();

function readBody(req) {
  return new Promise((ok, fail) => {
    let b = '';
    req.on('data', c => { b += c; if (b.length > 2e6) req.destroy(); });
    req.on('end', () => { try { ok(JSON.parse(b || '{}')); } catch (e) { fail(e); } });
  });
}

function broadcastState(deck) {
  const st = states.get(deck);
  const data = { ...(st || { deck }), pages: set(pages, deck).size };
  for (const r of set(remotes, deck)) sse(r, 'state', data);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    if (p === '/api/ping') return res.end('dome');
    if (p === '/api/decks') { res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify(decks())); }
    if (p === '/api/check') return res.writeHead(url.searchParams.get('k') === KEY ? 200 : 403).end();

    if (p === '/events') {
      const deck = url.searchParams.get('deck') || '', role = url.searchParams.get('role');
      if (role === 'remote' && url.searchParams.get('k') !== KEY) return res.writeHead(403).end();
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      res.write('retry: 2000\n\n');
      const bucket = set(role === 'page' ? pages : remotes, deck);
      bucket.add(res);
      const ka = setInterval(() => res.write(': ka\n\n'), 15000);
      const who = req.socket.remoteAddress.replace(/^::ffff:/, '');
      if (role === 'page') log(`страница открыта: ${deck} (с ${who})`); else log(`пульт подключился (с ${who})`);
      req.on('close', () => {
        clearInterval(ka); bucket.delete(res);
        if (role === 'page') { log(`страница закрыта: ${deck}`); broadcastState(deck); }
      });
      if (role === 'page') broadcastState(deck);
      else { broadcastState(deck); for (const pg of set(pages, deck)) sse(pg, 'cmd', { cmd: 'ping' }); }
      return;
    }

    if (p === '/api/state' && req.method === 'POST') {
      const st = await readBody(req);
      if (st.error) log(`ОШИБКА на странице ${st.deck}: ${st.error}`);
      states.set(st.deck, st);
      broadcastState(st.deck);
      return res.end('ok');
    }

    if (p === '/api/cmd' && req.method === 'POST') {
      if (url.searchParams.get('k') !== KEY) return res.writeHead(403).end('bad key');
      const m = await readBody(req);
      const targets = set(pages, m.deck);
      for (const pg of targets) sse(pg, 'cmd', { cmd: m.cmd, arg: m.arg });
      return res.end(String(targets.size));
    }

    // статика из папки сервера
    const name = p === '/' ? 'system/remote.html' : decodeURIComponent(p.slice(1));
    const file = path.join(DIR, name);
    if (!file.startsWith(DIR + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end('not found');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    res.writeHead(500).end(String(e.message));
  }
});

server.on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? `Порт ${PORT} занят. Запустите с другим: node server.mjs 8081` : e.message);
  process.exit(1);
});

server.listen(PORT, '0.0.0.0', () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
  const list = decks();
  console.log('\n  Сервер показа запущен. Не закрывайте это окно во время показа.\n');
  console.log('  Для OBS (источник «Браузер», 4096×4096):');
  list.forEach(d => console.log(`    http://localhost:${PORT}/presentations/${d}#obs`));
  if (!list.length) console.log('    (в папке presentations нет файлов dome-*.html)');
  console.log('\n  Калибровка:');
  console.log(`    http://localhost:${PORT}/calibration/calibration.html   ← тестовая сетка купола`);
  console.log('\n  Пульт на телефоне (телефон в той же Wi-Fi сети):');
  (ips.length ? ips : ['<IP-компьютера>']).forEach(ip => console.log(`    http://${ip}:${PORT}/?k=${KEY}`));
  console.log(`\n  Код пульта: ${KEY}  (постоянный, хранится в system/remote-key.txt)\n`);
});
