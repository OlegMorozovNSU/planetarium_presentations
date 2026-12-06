// Общие функции сборки и проверки фулдом-презентаций. Внешних зависимостей нет, только Node ≥ 18.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DECKS = path.join(ROOT, 'decks');
export const DIST = path.join(ROOT, 'dist');

const THEME_KEYS = ['bg', 'band', 'bandAmt', 'warm', 'speed', 'text', 'sub', 'glow', 'accent'];
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml' };
// лимиты из style/STYLE.md
export const LIMITS = { label: 20, title: 30, question: 45, subtitle: 45, item: 45, items: 6, caption: 60, textLines: 5, quoteLines: 5 };

/* ---------- деки ---------- */
export function listDecks() {
  if (!fs.existsSync(DECKS)) return [];
  return fs.readdirSync(DECKS, { withFileTypes: true })
    .filter(d => d.isDirectory() && !d.name.startsWith('_') && fs.existsSync(path.join(DECKS, d.name, 'deck.js')))
    .map(d => d.name).sort();
}

export async function loadDeck(slug) {
  const dir = path.join(DECKS, slug);
  const file = path.join(dir, 'deck.js');
  if (!fs.existsSync(file)) throw new Error(`нет файла ${path.relative(ROOT, file)}`);
  const mod = await import(pathToFileURL(file).href + '?t=' + Date.now());
  const deck = mod.default;
  if (!deck || !Array.isArray(deck.slides)) throw new Error(`${slug}/deck.js: нужен export default { title, slides: [...] }`);
  return { slug, dir, ...deck };
}

async function base() {
  const { CONFIG } = await import(pathToFileURL(path.join(ROOT, 'engine/defaults.js')).href);
  const { THEMES } = await import(pathToFileURL(path.join(ROOT, 'style/themes.js')).href);
  return { CONFIG, THEMES };
}

// раскладки, где title — вопрос залу или заголовок обложки: переносятся на две строки, лимит LIMITS.question
export function engineQuestionLayouts() {
  const src = fs.readFileSync(path.join(ROOT, 'engine/engine.js'), 'utf8');
  const block = src.slice(src.indexOf('const LAYOUTS={'), src.indexOf('/* ---------- состояние'));
  const heads = [...block.matchAll(/^\s{2}(\w+)\(s,t,al,th(?:,S,ts)?\)\{/gm)];
  return heads.filter((m, i) => { const body = block.slice(m.index, i + 1 < heads.length ? heads[i + 1].index : undefined); return /question\(q,|wrap\(s\.title/.test(body); }).map(m => m[1]);
}
export function engineLayouts() {
  const src = fs.readFileSync(path.join(ROOT, 'engine/engine.js'), 'utf8');
  const block = src.slice(src.indexOf('const LAYOUTS={'), src.indexOf('/* ---------- состояние'));
  return [...block.matchAll(/^\s{2}(\w+)\(s,t,al,th(?:,S,ts)?\)\{/gm)].map(m => m[1]);
}

// раскладки с анимацией на весь купол (ключи SKY_ANIMS) — им нужны общие модели CONFIG.models
export function engineSkyAnims() {
  const src = fs.readFileSync(path.join(ROOT, 'engine/engine.js'), 'utf8');
  const a = src.indexOf('const SKY_ANIMS={'), b = src.indexOf('// нарисовать видимые анимации купола');
  if (a < 0 || b < 0) return [];
  return [...src.slice(a, b).matchAll(/^\s{2}(\w+)\(s,t,al,th,S,ts\)\{/gm)].map(m => m[1]);
}
// раскладки, которым нужны общие модели: анимации купола + раскладки с пометкой «@models» в комментарии движка
export function engineModelLayouts() {
  const src = fs.readFileSync(path.join(ROOT, 'engine/engine.js'), 'utf8');
  return [...new Set([...engineSkyAnims(), ...[...src.matchAll(/@models\s+(\w+)/g)].map(m => m[1])])];
}

/* ---------- сборка ---------- */
function inlineImage(src, deck, errors, where) {
  if (typeof src !== 'string' || !src) { errors.push(`${where}: нет пути к картинке`); return src; }
  if (src.startsWith('data:')) return src;
  if (/^(https?:)?\/\//.test(src)) { errors.push(`${where}: внешняя картинка ${src} сломает WebGL-текстуру, положите файл в assets/`); return src; }
  const file = path.resolve(deck.dir, src);
  if (!fs.existsSync(file)) { errors.push(`${where}: нет файла ${path.relative(ROOT, file)}`); return src; }
  const mime = MIME[path.extname(file).toLowerCase()];
  if (!mime) { errors.push(`${where}: неизвестный формат картинки ${src}`); return src; }
  return `data:${mime};base64,` + fs.readFileSync(file).toString('base64');
}

const js = v => JSON.stringify(v);
function objLines(obj) {
  return '{\n' + Object.entries(obj).map(([k, v]) => `  ${/^\w+$/.test(k) ? k : js(k)}: ${js(v)},`).join('\n') + '\n}';
}

export async function renderDeck(deck) {
  const { CONFIG, THEMES } = await base();
  const errors = [];
  const config = { ...CONFIG, ...(deck.config || {}) };
  if (config.logo) config.logo = inlineImage(config.logo, { dir: ROOT }, errors, 'config.logo');   // путь от корня проекта
  // общие модели (Солнце, Земля…) встраиваются, только если в деке есть анимации на куполе — иначе лишний вес
  const anims = engineModelLayouts(), usesModels = deck.slides.some(s => anims.includes(s.layout));
  if (config.models) config.models = usesModels
    ? Object.fromEntries(Object.entries(config.models).map(([k, v]) => [k, inlineImage(v, { dir: ROOT }, errors, `config.models.${k}`)]))
    : {};
  const themes = { ...THEMES, ...(deck.themes || {}) };
  const slides = deck.slides.map((s, i) => {
    const rest = { ...s };   // note остаётся: движок его не рисует, а пульт показывает ведущему
    if (rest.layout === 'image') rest.src = inlineImage(rest.src, deck, errors, `слайд ${i + 1}`);
    if (rest.sky !== undefined) rest.sky = inlineImage(rest.sky, deck, errors, `слайд ${i + 1} (sky)`);
    if (rest.images) rest.images = Object.fromEntries(Object.entries(rest.images).map(([k, v]) => [k, inlineImage(v, deck, errors, `слайд ${i + 1} (images.${k})`)]));
    if (rest.marks) rest.marks = rest.marks.map((m, j) => (m && m.type === 'photo' ? { ...m, src: inlineImage(m.src, deck, errors, `слайд ${i + 1}, фото ${j + 1}`) } : m));
    return rest;
  });
  const content = [
    '<script>',
    `/* Собрано из decks/${deck.slug}/deck.js командой: node tools/build.mjs ${deck.slug}. Правьте исходник, а не этот блок. */`,
    `const CONFIG = ${objLines(config)};`,
    `const THEMES = ${objLines(themes)};`,
    `const SLIDES = [\n${slides.map(s => '  ' + js(s) + ',').join('\n')}\n];`,
    '</script>',
  ].join('\n');
  const shell = fs.readFileSync(path.join(ROOT, 'engine/shell.html'), 'utf8');
  const engine = fs.readFileSync(path.join(ROOT, 'engine/engine.js'), 'utf8');
  const title = String(deck.title || deck.slug).replace(/[<&]/g, c => (c === '<' ? '&lt;' : '&amp;'));
  const html = shell
    .replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
    .replace('/*@CONTENT@*/', () => content)
    .replace('/*@ENGINE@*/', () => '<script>\n' + engine + '</script>');
  return { html, config, themes, slides, errors };
}

// комплект показа (сервер, пульт, калибровка) из engine/show/ → dist/
// dist/: presentations/ — страницы, notes/ — текст ведущего, calibration/ и system/ — из engine/show/
export const OUT = { pres: path.join(DIST, 'presentations'), notes: path.join(DIST, 'notes') };
export function copyShowKit() {
  fs.mkdirSync(OUT.pres, { recursive: true });
  fs.mkdirSync(OUT.notes, { recursive: true });
  fs.cpSync(path.join(ROOT, 'engine/show'), DIST, { recursive: true });
}

export function renderNotes(deck) {
  if (!deck.slides.some(s => s.note)) return null;
  const head = s => s.title || s.value && `${s.value} ${s.unit || ''}`.trim() || s.text?.slice(0, 40) || s.caption || s.layout;
  return `# ${deck.title || deck.slug}: текст ведущего\n\n` +
    deck.slides.map((s, i) => `## ${i + 1}. ${head(s)}\n\n${s.note || '—'}\n`).join('\n');
}

/* ---------- проверка ---------- */
// грубая оценка ширины текста системным шрифтом (кириллица, латиница, цифры)
function approxWidth(text, font) {
  const m = /(\d+)\s*px/.exec(font), size = m ? +m[1] : 10;
  const bold = /\b([6-9]00|bold)\b/.test(font);
  let w = 0;
  for (const ch of String(text)) {
    if (ch === ' ') w += .28;
    else if (/[0-9]/.test(ch)) w += .58;
    else if (/[.,:;'!|ilј]/.test(ch)) w += .3;
    else if (/[A-ZА-ЯЁШЩЖМЮ]/.test(ch)) w += .7;
    else w += .56;
  }
  return w * size * (bold ? 1.06 : 1);
}

/* Заглушки браузера для сухого прогона движка в node:vm.
   records — тексты экрана (холст 2048×1152) в исходных координатах, для проверок check.mjs.
   spy (необязательно) — для tools/labels.mjs: spy.texts[роль холста] — тексты с учётом матрицы преобразований
   (углы рамки в пикселях холста), spy.uni — последние значения uniform шейдера по имени (геометрия вставок и экрана).
   Роль холста — по порядку создания в engine.js: экран (tc), небо (sc), анимация купола (ac), четыре вставки (pslots);
   список холста очищается, когда его целиком стирают clearRect. */
const CANVAS_ROLES = ['screen', 'sky', 'dome', 'panel0', 'panel1', 'panel2', 'panel3'];
export function makeSandbox(records, spy) {
  const noop = () => {};
  const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const STATE = ['font', 'textAlign', 'textBaseline', 'fillStyle', 'strokeStyle', 'globalAlpha', 'shadowColor', 'shadowBlur', 'lineWidth', 'globalCompositeOperation'];
  const makeCtx = canvas => ({
    canvas, _m: [1, 0, 0, 1, 0, 0], _stack: [],
    font: '10px sans-serif', textAlign: 'start', textBaseline: 'alphabetic', fillStyle: '', strokeStyle: '',
    shadowColor: '', shadowBlur: 0, lineWidth: 1, globalAlpha: 1,
    measureText(t) { return { width: approxWidth(t, this.font) }; },
    fillText(t, x, y) {
      const w = approxWidth(t, this.font), size = +(/(\d+)\s*px/.exec(this.font) || [0, 10])[1];
      const x0 = this.textAlign === 'center' ? x - w / 2 : this.textAlign === 'right' || this.textAlign === 'end' ? x - w : x;
      if (spy && canvas._role) {
        const yb = this.textBaseline === 'middle' ? [-.5, .5] : this.textBaseline === 'top' ? [0, 1] : this.textBaseline === 'bottom' ? [-1, 0] : [-.8, .2];
        const m = this._m, P = (px, py) => [m[0] * px + m[2] * py + m[4], m[1] * px + m[3] * py + m[5]];
        const q = [P(x0, y + yb[0] * size), P(x0 + w, y + yb[0] * size), P(x0 + w, y + yb[1] * size), P(x0, y + yb[1] * size)];
        (spy.texts[canvas._role] ||= []).push({ t: String(t), q, h: size * Math.hypot(m[2], m[3]), alpha: alphaOf(this.fillStyle) * this.globalAlpha, cw: canvas.width });
      }
      if (this.canvas.height !== 1152) return;   // холст неба не проверяем: там свои координаты
      records.push({ t: String(t), x0, x1: x0 + w, y0: y - size / 2, y1: y + size / 2, size, alpha: alphaOf(this.fillStyle) });
    },
    clearRect(x, y, w, h) { if (spy && canvas._role && x <= 0 && y <= 0 && x + w >= canvas.width && y + h >= canvas.height) spy.texts[canvas._role] = []; },
    save() { const s = { _m: this._m }; STATE.forEach(k => (s[k] = this[k])); this._stack.push(s); },
    restore() { const s = this._stack.pop(); if (s) Object.assign(this, s); },
    translate(x, y) { this._m = mul(this._m, [1, 0, 0, 1, x, y]); },
    rotate(a) { const c = Math.cos(a), s = Math.sin(a); this._m = mul(this._m, [c, s, -s, c, 0, 0]); },
    scale(x, y) { this._m = mul(this._m, [x, 0, 0, y, 0, 0]); },
    setTransform(a, b, c, d, e, f) { this._m = typeof a === 'object' ? [a.a, a.b, a.c, a.d, a.e, a.f] : [a, b, c, d, e, f]; },
    transform(a, b, c, d, e, f) { this._m = mul(this._m, [a, b, c, d, e, f]); },
    resetTransform() { this._m = [1, 0, 0, 1, 0, 0]; },
    createRadialGradient: () => ({ addColorStop: noop }), createLinearGradient: () => ({ addColorStop: noop }),
    beginPath: noop, ellipse: noop, arc: noop, stroke: noop, fill: noop,
    drawImage: noop, globalCompositeOperation: 'source-over',
    moveTo: noop, lineTo: noop, closePath: noop, setLineDash: noop, lineCap: 'butt', lineJoin: 'miter', fillRect: noop, strokeRect: noop, clip: noop, putImageData: noop, arcTo: noop, rect: noop,
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  });
  const alphaOf = s => { const m = /,\s*([\d.e-]+)\)$/.exec(s); return m ? +m[1] : 1; };
  const gl = new Proxy({}, {
    get(_, k) {
      if (k === 'getParameter') return p => (p === 'MAX_VIEWPORT_DIMS' ? [4096, 4096] : 4096);
      if (/^[A-Z_0-9]+$/.test(k)) return k;   // константы
      if (k === 'getShaderParameter' || k === 'getProgramParameter') return () => true;
      if (k === 'getAttribLocation') return () => 0;
      if (k === 'getUniformLocation') return (p, name) => name;
      if (spy && /^uniform\d/.test(k)) return (loc, v) => { if (typeof loc === 'string') spy.uni[loc] = Array.isArray(v) || ArrayBuffer.isView(v) ? [...v] : v; };
      return () => ({});
    },
  });
  let nCanvas = 0;
  const el = id => ({
    id, style: {}, textContent: '', disabled: false, onclick: null, width: 0, height: 0,
    classList: { toggle: noop, contains: () => false, add: noop, remove: noop },
    addEventListener: noop, click() { this.onclick && this.onclick(); },
    getContext(k) { return k === '2d' ? (this._ctx ||= makeCtx(this)) : gl; }, toBlob: noop,
  });
  const els = {};
  const listeners = {};
  let raf = null, now = 0;
  const win = {
    console: { log: noop, warn: noop, error: (...a) => win.__errors.push(a.join(' ')) },
    __errors: [], __domeDryRun: true,
    document: {
      getElementById: id => (els[id] ||= el(id)),
      createElement: tag => { const e = el(tag); if (tag === 'canvas') e._role = CANVAS_ROLES[nCanvas++]; return e; },
      body: el('body'), documentElement: { requestFullscreen: () => Promise.resolve() },
      fullscreenElement: null,
    },
    location: { hash: '', pathname: '/dome-test.html', protocol: 'file:' }, history: { replaceState: noop },
    innerWidth: 1920, innerHeight: 1080,
    addEventListener: (t, f) => { (listeners[t] ||= []).push(f); },
    requestAnimationFrame: f => { raf = f; },
    performance: { now: () => now },
    Image: class { set src(v) { this._src = v; this.width = this.height = 1400; if (this.onload) this.onload(); } get src() { return this._src; } },
    URL: { createObjectURL: () => '' },
    Math, Float32Array, String, Number, Object, Array, JSON, Promise,
  };
  win.window = win;
  return {
    win,
    key: k => (listeners.keydown || []).forEach(f => f({ key: k })),
    step(ms) { now += ms; const f = raf; raf = null; if (!f) throw new Error('requestAnimationFrame не был вызван'); f(now); },
  };
}

export function checkBuilt(built, deck) {
  const errors = [...built.errors], warnings = [];
  const { html, themes, slides, config } = built;
  const layouts = engineLayouts(), qLayouts = engineQuestionLayouts();

  // структура страницы: ровно два скрипта, синтаксис
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  if (scripts.length !== 2) errors.push(`в странице ${scripts.length} блоков script вместо 2 (нет ли тега script в комментарии?)`);
  scripts.forEach((src, i) => { try { new vm.Script(src, { filename: `script${i + 1}.js` }); } catch (e) { errors.push(`синтаксис script ${i + 1}: ${e.message}`); } });
  if (errors.some(e => e.startsWith('синтаксис') || e.includes('блоков script'))) return { errors, warnings };
  const before = errors.length;

  // темы и раскладки
  if (!themes[config.defaultTheme]) errors.push(`CONFIG.defaultTheme='${config.defaultTheme}' нет в THEMES`);
  for (const [name, th] of Object.entries(themes)) {
    const miss = THEME_KEYS.filter(k => th[k] === undefined);
    if (miss.length) errors.push(`тема ${name}: нет полей ${miss.join(', ')}`);
  }
  slides.forEach((s, i) => {
    const n = `слайд ${i + 1} (${s.layout})`;
    if (!layouts.includes(s.layout)) errors.push(`${n}: раскладки нет в LAYOUTS (есть: ${layouts.join(', ')})`);
    if (s.theme && !themes[s.theme]) errors.push(`${n}: темы '${s.theme}' нет в THEMES`);
    if (s.labels) {
      if (!s.sky) errors.push(`${n}: labels работают только вместе с sky`);
      s.labels.forEach((L, j) => {
        if (!L || typeof L.t !== 'string' || !Number.isFinite(L.x) || !Number.isFinite(L.y)) errors.push(`${n}: подпись ${j + 1}: нужны t, x, y`);
        else if (L.t.length > LIMITS.label) warnings.push(`${n}: подпись «${L.t}» длиннее ${LIMITS.label} знаков`);
        if (L && L.side && !['left', 'right', 'above', 'below', 'center'].includes(L.side)) errors.push(`${n}: подпись ${j + 1}: side='${L.side}' неизвестно`);
      });
    }
    if (s.marks) {
      if (!s.sky) errors.push(`${n}: marks работают только вместе с sky`);
      const P = s.points || {}, ok = v => (typeof v === 'string' ? Array.isArray(P[v]) : Array.isArray(v) && v.length === 2);
      s.marks.forEach((m, j) => {
        const w = `${n}: разметка ${j + 1} (${m && m.type})`;
        if (!m || !['path', 'arrow', 'circle', 'label', 'photo'].includes(m.type)) { errors.push(`${w}: неизвестный type`); return; }
        const refs = m.type === 'path' ? m.pts || [] : m.type === 'arrow' ? [m.from, m.to] : m.type === 'photo' ? [m.at, m.pos] : [m.at];
        if (m.type === 'photo' && m.t && m.t.length > LIMITS.label) warnings.push(`${w}: подпись «${m.t}» длиннее ${LIMITS.label} знаков`);
        refs.forEach(r => { if (!ok(r)) errors.push(`${w}: нет точки ${js(r)} (в points или [x, y])`); });
        if (m.type === 'label' && typeof m.t !== 'string') errors.push(`${w}: нет текста t`);
        if (m.type === 'label' && m.t && m.t.length > LIMITS.label) warnings.push(`${w}: подпись «${m.t}» длиннее ${LIMITS.label} знаков`);
        if (Number.isFinite(m.end) && m.end <= (m.step || 0)) errors.push(`${w}: end (${m.end}) должен быть больше step (${m.step || 0})`);
      });
    }
    if (s.layout === 'cover' && !s.logo && !config.logo) warnings.push(`${n}: на обложке нет логотипа (config.logo)`);
    if (s.deco) warnings.push(`${n}: поля deco больше нет (украшения убраны из движка) — удалить`);
    if (s.reveal && !['fade', 'rise', 'letters', 'none'].includes(s.reveal)) errors.push(`${n}: reveal='${s.reveal}' неизвестно`);
    const long = (f, lim) => { if (s[f] && String(s[f]).length > lim) warnings.push(`${n}: ${f} длиннее ${lim} знаков (${String(s[f]).length})`); };
    long('title', qLayouts.includes(s.layout) ? LIMITS.question : LIMITS.title); long('subtitle', LIMITS.subtitle); long('caption', LIMITS.caption);
    long('part', LIMITS.subtitle); long('lecturer', LIMITS.subtitle);
    if (s.items) {
      if (s.items.length > LIMITS.items) warnings.push(`${n}: ${s.items.length} пунктов, максимум ${LIMITS.items}`);
      s.items.forEach((it, j) => { if (it.length > LIMITS.item) warnings.push(`${n}: пункт ${j + 1} длиннее ${LIMITS.item} знаков (${it.length})`); });
    }
  });
  if (errors.length > before) return { errors, warnings };

  // сухой прогон движка с заглушками: каждый слайд 4 секунды
  const records = [];
  const sb = makeSandbox(records);
  const ctx = vm.createContext(sb.win);
  try {
    scripts.forEach((src, i) => vm.runInContext(src, ctx, { filename: `script${i + 1}.js` }));
    const TW = 2048, TH = 1152, M = 140;
    const nSteps = s => Math.max(s.steps || 0, (s.marks || []).reduce((m, k) => Math.max(m, k.step || 0, Number.isFinite(k.end) ? k.end : 0), 0));
    for (let i = 0; i < slides.length; i++) {
      if (i > 0) sb.key('ArrowRight');
      for (let k = 0; k < nSteps(slides[i]); k++) { for (let f = 0; f < 60; f++) sb.step(50); sb.key('ArrowRight'); }
      for (let f = 0; f < 80; f++) { records.length = 0; sb.step(50); }
      const n = `слайд ${i + 1} (${slides[i].layout})`;
      const vis = records.filter(r => r.alpha > .5);
      const out = vis.filter(r => r.x0 < 0 || r.x1 > TW || r.y0 < 0 || r.y1 > TH);
      const edge = vis.filter(r => !out.includes(r) && (r.x0 < M - 20 || r.x1 > TW - M + 20));
      const uniq = a => [...new Set(a.map(r => r.t.length > 1 ? r.t : null).filter(Boolean))];
      if (out.length) warnings.push(`${n}: текст, вероятно, обрезается краем экрана: ${uniq(out).slice(0, 3).map(js).join(', ') || 'посимвольный заголовок'}`);
      else if (edge.length) warnings.push(`${n}: текст заходит в безопасное поле M=${M}px: ${uniq(edge).slice(0, 3).map(js).join(', ') || 'посимвольный заголовок'}`);
      const s = slides[i];
      if (s.layout === 'text' || s.layout === 'quote') {
        const size = s.layout === 'text' ? 62 : 78, lines = vis.filter(r => r.size === size).length;
        const lim = s.layout === 'text' ? LIMITS.textLines : LIMITS.quoteLines;
        if (lines > lim) warnings.push(`${n}: ${lines} строк, рекомендуется не больше ${lim}`);
      }
    }
    if (sb.win.__errors.length) errors.push('console.error: ' + sb.win.__errors.join('; '));
  } catch (e) {
    errors.push('исключение при прогоне: ' + (e.stack || e.message).split('\n').slice(0, 3).join(' | '));
  }
  return { errors, warnings };
}

export function printReport(slug, { errors, warnings }, extra = '') {
  const mark = errors.length ? '✗' : warnings.length ? '!' : '✓';
  console.log(`${mark} ${slug}${extra}`);
  errors.forEach(e => console.log('   ошибка:  ' + e));
  warnings.forEach(w => console.log('   внимание: ' + w));
}
