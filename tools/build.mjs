// Сборка: decks/<slug>/deck.js → dist/presentations/dome-<slug>.html (один файл, картинки внутри как data:).
// node tools/build.mjs [slug ...] [--force]   без slug собираются все деки
import fs from 'node:fs';
import path from 'node:path';
import { OUT, ROOT, copyShowKit, listDecks, loadDeck, renderDeck, renderNotes, checkBuilt, printReport } from './lib.mjs';

const args = process.argv.slice(2), force = args.includes('--force');
const slugs = args.filter(a => !a.startsWith('--'));
let failed = 0;
copyShowKit();
for (const slug of slugs.length ? slugs : listDecks()) {
  try {
    process.stdout.write(`… ${slug}: сборка и проверка\r`);
    const deck = await loadDeck(slug);
    const built = await renderDeck(deck);
    const rep = checkBuilt(built, deck);
    const out = path.join(OUT.pres, `dome-${slug}.html`);
    if (rep.errors.length && !force) { failed++; printReport(slug, rep, ' — не записано (--force, чтобы записать всё равно)'); continue; }
    fs.writeFileSync(out, built.html);
    const notes = renderNotes(deck);
    if (notes) fs.writeFileSync(path.join(OUT.notes, `dome-${slug}.md`), notes);
    printReport(slug, rep, ` → ${path.relative(ROOT, out)} (${deck.slides.length} сл., ${(built.html.length / 1024).toFixed(0)} КБ)${notes ? ' + notes' : ''}`);
    if (rep.errors.length) failed++;
  } catch (e) { failed++; console.log(`✗ ${slug}\n   ошибка:  ${e.message}`); }
}
process.exit(failed ? 1 : 0);
