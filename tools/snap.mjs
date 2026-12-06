// Лист кадров: несколько сцен одной картинкой (дёшево смотреть агенту и человеку). Сервер без зависимостей:
// раздаёт dist/ и страницу съёмки /__snap, сохраняет готовый лист в папку --out (по умолчанию .snap/ в корне проекта).
// node tools/snap.mjs [--port 8095] [--out папка]
// Затем открыть в браузере (нужен WebGL — встроенный браузер подходит):
//   http://localhost:8095/__snap?deck=showcase&p=1:0|2:1-3,2@6&tile=480&cols=4
//   p — что снимать: «слайд:сцены», части через «|»; сцены — «3», «1-4», «1,3»; «6@12» — снимок через 12 с после
//   клика (по умолчанию sec, 4 с); flat=1 — плоский предпросмотр; crop=0,0.45,1,1 — доля кадра (x0,y0,x1,y1),
//   например нижняя половина купола — фронт; tile — сторона клетки, px; cols — клеток в ряду.
// Время в странице подменяется: анимация идёт ровно на заданные секунды, сколько бы ни рисовался кадр.
// Когда лист готов, заголовок страницы — «готово», в тексте страницы — путь к файлу.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, DIST } from './lib.mjs';

const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const PORT = +opt('--port', 8095), OUT = path.resolve(ROOT, opt('--out', '.snap'));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.md': 'text/markdown; charset=utf-8' };

const PAGE = `<!doctype html><meta charset="utf-8"><title>съёмка…</title>
<body style="margin:0;background:#000;color:#ccc;font:16px sans-serif"><div id="st" style="position:fixed;z-index:2;padding:8px;background:#000">съёмка…</div>
<script>
const Q=new URLSearchParams(location.search),deck=Q.get('deck'),SEC=+(Q.get('sec')||4),TILE=+(Q.get('tile')||480),COLS=+(Q.get('cols')||4),FLAT=Q.get('flat')==='1';
const CROP=(Q.get('crop')||'0,0,1,1').split(',').map(Number),st=document.getElementById('st'),w=s=>new Promise(r=>setTimeout(r,s*1000));
const parts=(Q.get('p')||'1:0').split('|').map(seg=>{const [sl,sc]=seg.split(':');
  const scenes=(sc||'0').split(',').flatMap(r=>{const [x,t]=r.split('@'),[a,b]=x.split('-').map(Number),sec=t?+t:SEC;
    return (b>=a?Array.from({length:b-a+1},(_,i)=>a+i):[a]).map(n=>({n,sec}));});
  return {slide:+sl,scenes};});
const SHIM='<script>window.__pend=null;window.__fake=0;window.requestAnimationFrame=cb=>{window.__pend=cb;return 1;};'+
  'window.adv=s=>{const n=Math.round(s*25);for(let i=0;i<n;i++){const cb=window.__pend;window.__pend=null;if(cb)cb(window.__fake+=40);}};'+
  'window.key=k=>window.dispatchEvent(new KeyboardEvent("keydown",{key:k}));</'+'script>';
(async()=>{try{
  const html=(await (await fetch('/presentations/dome-'+deck+'.html?v='+Date.now())).text()).replace('<script>',SHIM+'<script>');
  const url=URL.createObjectURL(new Blob([html],{type:'text/html'})),total=parts.reduce((n,p)=>n+p.scenes.length,0);
  const cw=CROP[2]-CROP[0],ch=CROP[3]-CROP[1],TH=Math.round(TILE*ch/cw),rows=Math.ceil(total/COLS);
  const sheet=document.createElement('canvas');sheet.width=TILE*Math.min(COLS,total);sheet.height=TH*rows;
  const g=sheet.getContext('2d');g.fillStyle='#000';g.fillRect(0,0,sheet.width,sheet.height);
  let k=0;const names=[];
  for(const p of parts){
    const f=document.createElement('iframe');f.style.cssText='position:fixed;inset:0;width:100%;height:100%;border:0';f.src=url+'#s'+p.slide;
    document.body.appendChild(f);await w(2);const W=f.contentWindow;W.adv(1);if(FLAT){W.key('d');W.adv(.5);}
    let at=0;
    for(const s of p.scenes){
      while(at<s.n){W.key('ArrowRight');at++;W.adv(.3);await w(.3);if(at<s.n)W.adv(1.2);}
      W.adv(s.sec);await w(.2);W.adv(.04);
      const c=W.document.getElementById('gl'),x=(k%COLS)*TILE,y=Math.floor(k/COLS)*TH;
      g.drawImage(c,CROP[0]*c.width,CROP[1]*c.height,cw*c.width,ch*c.height,x,y,TILE,TH);
      const lab='сл.'+p.slide+' · сц.'+s.n+(s.sec!==SEC?' · '+s.sec+' с':'');g.font='600 '+Math.max(12,Math.round(TILE/26))+'px sans-serif';
      g.fillStyle='rgba(0,0,0,.6)';g.fillRect(x,y,g.measureText(lab).width+12,Math.round(TILE/18));g.fillStyle='#fff';g.textBaseline='top';g.fillText(lab,x+6,y+4);
      g.strokeStyle='#333';g.strokeRect(x+.5,y+.5,TILE-1,TH-1);k++;st.textContent='съёмка… '+k+' / '+total;
    }
    names.push(p.slide+'-'+p.scenes.map(s=>s.n).join('_'));f.remove();
  }
  const name=deck+'_'+names.join('__')+(FLAT?'_flat':'');
  const r=await fetch('/__save?name='+encodeURIComponent(name),{method:'POST',body:sheet.toDataURL('image/jpeg',.85)});
  st.textContent='ГОТОВО '+(await r.text())+' ('+sheet.width+'×'+sheet.height+')';document.title='готово';
}catch(e){st.textContent='ОШИБКА '+e;document.title='ошибка';}})();
</script>`;

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/__snap') return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(PAGE);
  if (u.pathname === '/__save' && req.method === 'POST') {
    let b = '';req.setEncoding('latin1');req.on('data', c => (b += c));
    return req.on('end', () => {
      const m = /^data:image\/jpeg;base64,(.+)$/.exec(b), name = (u.searchParams.get('name') || 'snap').replace(/[^\w.-]/g, '_');
      if (!m) return res.writeHead(400).end('нет картинки');
      fs.mkdirSync(OUT, { recursive: true });const file = path.join(OUT, name + '.jpg');
      fs.writeFileSync(file, Buffer.from(m[1], 'base64'));console.log('лист: ' + file);res.writeHead(200).end(file);
    });
  }
  const file = path.join(DIST, decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname));
  if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end('нет файла');
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log(`лист кадров: http://localhost:${PORT}/__snap?deck=<slug>&p=<слайд>:<сцены>  →  ${path.relative(ROOT, OUT) || '.'}/`));
