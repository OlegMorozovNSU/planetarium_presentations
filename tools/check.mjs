// Проверка без записи: синтаксис, раскладки и темы, лимиты текста, сухой прогон движка с заглушками.
// node tools/check.mjs [slug ...]   без slug проверяются все деки
import { listDecks, loadDeck, renderDeck, checkBuilt, printReport } from './lib.mjs';

const slugs = process.argv.slice(2);
let failed = 0;
for (const slug of slugs.length ? slugs : listDecks()) {
  try {
    process.stdout.write(`… ${slug}: проверка\r`);
    const deck = await loadDeck(slug);
    const rep = checkBuilt(await renderDeck(deck), deck);
    printReport(slug, rep, ` (${deck.slides.length} сл.)`);
    if (rep.errors.length) failed++;
  } catch (e) { failed++; console.log(`✗ ${slug}\n   ошибка:  ${e.message}`); }
}
console.log('\nПримечание: ширина текста оценивается приблизительно; визуально на куполе это не проверка.');
process.exit(failed ? 1 : 0);
