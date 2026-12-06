// Текстовый отчёт о подписях: что написано на куполе в каждой сцене, какого размера (в градусах), где и с чем
// наложилось. Без браузера: сухой прогон движка (как в check.mjs) с учётом преобразований холста и геометрии
// вставок из uniform шейдера. Дешёвая замена скриншотам для проверки читаемости; картинку и цвет не видит.
// node tools/labels.mjs <slug> <слайд> [сцены] [--sec N] [--problems]
//   сцены — «3», «1-4», «1,3,6» (по умолчанию все); --sec — секунд на сцену до снимка (по умолчанию 20);
//   --problems — только замечания. Слайд — номер с 1, как в адресе #s3.
import vm from 'node:vm';
import { loadDeck, renderDeck, makeSandbox } from './lib.mjs';

const args = process.argv.slice(2), flag = n => args.includes(n), opt = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const pos = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1] === '--sec'));
const [slug, slideArg, sceneArg] = pos;
if (!slug || !slideArg) { console.log('node tools/labels.mjs <slug> <слайд> [сцены] [--sec N] [--problems]'); process.exit(1); }
const SEC = +(opt('--sec') || 20), ONLY = flag('--problems'), MIN = 2;   // MIN — минимальный размер подписи, ° (style/STYLE.md)

const deck = await loadDeck(slug), built = await renderDeck(deck), n = +slideArg, s = built.slides[n - 1];
if (!s) { console.log(`нет слайда ${n} (в деке ${built.slides.length})`); process.exit(1); }
const nSteps = Math.max(s.steps || 0, (s.marks || []).reduce((m, k) => Math.max(m, k.step || 0, Number.isFinite(k.end) ? k.end : 0), 0));
const scenes = sceneArg ? sceneArg.split(',').flatMap(r => { const [a, b] = r.split('-').map(Number); return b >= a ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : [a]; }) : Array.from({ length: nSteps + 1 }, (_, i) => i);

const spy = { texts: {}, uni: {} }, sb = makeSandbox([], spy);
sb.win.location.hash = '#s' + n;
const ctx = vm.createContext(sb.win);
[...built.html.matchAll(/<script>([\s\S]*?)<\/script>/g)].forEach((m, i) => vm.runInContext(m[1], ctx, { filename: `script${i + 1}.js` }));
const run = sec => { for (let f = 0; f < sec * 20; f++) sb.step(50); };

const D = 180 / Math.PI, f1 = v => v.toFixed(1).replace('.', ','), TW = 2048, TH = 1152, PLW = 1280, PANEL_K = 2048 / PLW;
const sector = az => { const a = ((az % 360) + 540) % 360 - 180; return Math.abs(a) < 45 ? 'фронт' : Math.abs(a) > 135 ? 'сзади' : a > 0 ? 'справа' : 'слева'; };
const ctr = q => [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2];
// пересечение выпуклых четырёхугольников (теорема о разделяющей оси): зазор меньше tol × высоты меньшей подписи
// (tol > 0 — допуск на неточную ширину, tol < 0 — «тесно»: зазор меньше |tol| высоты; обычный межстрочный 1,2 — не тесно)
function overlap(a, b, tol = .04) {
  for (const P of [a.q, b.q]) for (let i = 0; i < 4; i++) {
    const [x0, y0] = P[i], [x1, y1] = P[(i + 1) % 4], nx = y0 - y1, ny = x1 - x0, L = Math.hypot(nx, ny) || 1;
    const pr = Q => Q.map(([x, y]) => (x * nx + y * ny) / L), A = pr(a.q), B = pr(b.q);
    const g = tol * Math.min(a.h, b.h);
    if (Math.max(...A) <= Math.min(...B) + g || Math.max(...B) <= Math.min(...A) + g) return false;
  }
  return true;
}
// куски одной строки (поля счётчика, слова разного цвета): одна высота и одна линия — стоят рядом нарочно
const sameLine = (a, b) => Math.abs(a.h - b.h) < .05 * a.h && Math.hypot(ctr(a.q)[0] - ctr(b.q)[0], ctr(a.q)[1] - ctr(b.q)[1]) > 0 &&
  Math.abs(((ctr(b.q)[0] - ctr(a.q)[0]) * (a.q[3][0] - a.q[0][0]) + (ctr(b.q)[1] - ctr(a.q)[1]) * (a.q[3][1] - a.q[0][1])) / (Math.hypot(a.q[3][0] - a.q[0][0], a.q[3][1] - a.q[0][1]) || 1)) < .15 * a.h;
// роль холста → поверхность: размер подписи в градусах и место на куполе
function surface(role) {
  const u = spy.uni;
  if (role === 'screen') {
    const a = u.uTilt || 0, hw = u.uHw || Math.tan(38 / D);
    const dir = ([x, y]) => { const uu = (x / TW - .5) * 2 * hw, vv = (.5 - y / TH) * 2 * hw * 9 / 16;
      const d = [uu, -Math.sin(a) + vv * Math.cos(a), Math.cos(a) + vv * Math.sin(a)], L = Math.hypot(...d); return { d: d.map(c => c / L), k: 1 / (1 + uu * uu + vv * vv) }; };
    return { name: `экран (центр ${Math.round(a * D)}° от зенита)`, show: 1,
      deg: r => { const { k } = dir(ctr(r.q)); return r.h * 2 * hw / TW * k * D; },
      where: r => { const { d } = dir(ctr(r.q)); return { z: Math.acos(d[2]) * D, az: Math.atan2(d[0], -d[1]) * D }; } };
  }
  if (role === 'dome' || role === 'sky') {
    const W = r => r.cw || 2048;   // холст неба — CONFIG.skyRes (2048 или 4096), купола — 2048
    return { name: role === 'dome' ? 'купол' : 'небо (поворачивается)', show: role === 'dome' ? (u.uAnimOn ? 1 : 0) : (u.uSkyOn ? 1 : 0),
      deg: r => r.h / (W(r) / 180), where: r => { const [x, y] = ctr(r.q), R = W(r) / 2; return { z: Math.hypot(x - R, y - R) / (R / 90), az: Math.atan2(x - R, y - R) * D }; } };
  }
  const k = +role.slice(5), hw = (u.uPanHw || [])[k] || 1, tl = ((u.uPanTl || [])[k] || 0) * D, az = ((u.uPanAz || [])[k] || 0) * D, al = (u.uPanAl || [])[k] || 0;
  const side = tl >= 59 && Math.abs(az) > 10;   // отодвинутая вставка: мелкий текст там ожидаем
  return { name: `вставка ${k + 1} (${sector(az)}, азимут ${Math.round(az)}°, центр ${Math.round(tl)}° от зенита, ширина ${Math.round(2 * Math.atan(hw) * D)}°${side ? ', отодвинута' : ''})`,
    show: (u.uPanOn ? 1 : 0) * al, side, deg: r => r.h / PANEL_K * 2 * hw / PLW * D, where: null };
}

console.log(`${deck.slug} · слайд ${n} (${s.layout}) · сцены ${scenes.join(', ')} · ${SEC} с на сцену · подписи мельче ${MIN}° — «мелко»`);
run(3);
let at = 0, problems = 0;
const told = new Map();   // замечание → сцена, где оно появилось впервые (неподвижные вставки не повторяем)
for (const S of scenes) {
  while (at < S) { sb.key('ArrowRight'); at++; if (at < S) run(1.5); }
  run(S === 0 ? 1 : SEC);
  const out = [], warn = [];
  for (const role of Object.keys(spy.texts)) {
    const sf = surface(role);
    if (sf.show < .05) continue;
    const seen = new Set(), list = [];
    for (const r of spy.texts[role]) {
      if (r.alpha * sf.show < .35 || r.t.trim().length < 2) continue;   // невидимое и посимвольные заголовки
      const c = ctr(r.q), key = r.t + '@' + Math.round(c[0] / 8) + ',' + Math.round(c[1] / 8);
      if (seen.has(key)) continue; seen.add(key);
      list.push({ ...r, deg: sf.deg(r), w: sf.where && sf.where(r) });
    }
    if (!list.length) continue;
    const fmt = r => `«${r.t}» ${f1(r.deg)}°` + (r.w ? ` (${Math.round(r.w.z)}° от зенита, ${sector(r.w.az)})` : '');
    out.push(`  ${sf.name}: ` + list.map(fmt).join('; '));
    list.forEach(r => {
      if (r.deg < MIN - .05 && !sf.side) warn.push(`мелко: ${fmt(r)} — ${sf.name.split(' (')[0]}`);
      if (r.w && r.w.z > 88) warn.push(`у самого горизонта или за ним: ${fmt(r)}`);
    });
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++)
      if (overlap(list[i], list[j])) warn.push(`наложение: «${list[i].t}» × «${list[j].t}» — ${sf.name.split(' (')[0]}`);
      else if (overlap(list[i], list[j], -.18) && !sameLine(list[i], list[j])) warn.push(`тесно: «${list[i].t}» и «${list[j].t}» — ${sf.name.split(' (')[0]}`);
  }
  const fresh = [...new Set(warn)].filter(w => !told.has(w)), old = new Set(warn.filter(w => told.has(w)).map(w => told.get(w)));
  fresh.forEach(w => told.set(w, S));problems += fresh.length;
  if (!ONLY || fresh.length) console.log(`\nсцена ${S}${fresh.length ? ` — замечаний: ${fresh.length}` : ''}${old.size ? ` (и прежние из сцен ${[...old].join(', ')})` : ''}`);
  if (!ONLY) out.forEach(l => console.log(l));
  fresh.forEach(w => console.log('  ⚠ ' + w));
}
if (sb.win.__errors.length) console.log('\nconsole.error: ' + sb.win.__errors.join('; '));
console.log(`\nИтого замечаний: ${problems}. Ширина текста — оценка (шрифт в Node не измеряется); размер — в центре поверхности, без искажений проекции у краёв.`);
