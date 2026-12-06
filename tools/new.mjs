// Новая дека: node tools/new.mjs <slug> "Название"
import fs from 'node:fs';
import path from 'node:path';
import { DECKS, ROOT } from './lib.mjs';

const [slug, title = 'Новая презентация'] = process.argv.slice(2);
if (!slug || !/^[a-z0-9-]+$/.test(slug)) { console.log('Использование: node tools/new.mjs <slug латиницей-через-дефис> "Название"'); process.exit(1); }
const dir = path.join(DECKS, slug);
if (fs.existsSync(dir)) { console.log(`Уже есть: ${path.relative(ROOT, dir)}`); process.exit(1); }
fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
const q = JSON.stringify;
fs.writeFileSync(path.join(dir, 'deck.js'), `// ${title}. Поля раскладок — CLAUDE.md, стиль — style/STYLE.md.
// Сборка: node tools/build.mjs ${slug}
export default {
  title: ${q(title)},
  config: {},   // перекрытие engine/defaults.js (темы по умолчанию: обложки — night, остальное — nightBlack)
  themes: {},
  slides: [
    { layout: 'cover', title: ${q(title)}, part: 'Часть 1: …', lecturer: 'Лектор: Морозов Олег Павлович', note: '' },
    // … слайды части; каждая следующая часть начинается с cover; в конце — слайд «Изображения» (pages), если есть чужие снимки
    { layout: 'cover', title: 'С наступающим …!', lecturer: 'Лектор: Морозов Олег Павлович', note: '' },   // финал: обложка без part
  ],
};
`);
fs.writeFileSync(path.join(dir, 'brief.md'), `# ${title}

- **Тема и цель:**
- **Аудитория:** (возраст, подготовка)
- **Длительность / число слайдов:**
- **Язык:** русский
- **Исходный текст от заказчика:** (вставить дословно ниже, если есть)

## Исходный материал

## Решения и заметки
`);
console.log(`Создано: decks/${slug}/ (deck.js, brief.md, assets/)`);
