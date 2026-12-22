// 用法：node scripts/games/run.mjs catalog|prices|all [遊戲…] [--skip-heavy]   （冇寫遊戲 = 全部）
// 逐隻遊戲獨立行，一隻出錯唔影響其他。
import { runCatalog, runPrices } from './engine.mjs';
import { engineGames } from './list.mjs';

const [mode, ...rest] = process.argv.slice(2), skipHeavy = rest.includes('--skip-heavy'), want = rest.filter((a) => !a.startsWith('--'));
const all = await engineGames();
let failed = 0;
for (const G of all.filter((g) => !want.length || want.includes(g.id))) for (const [m, f] of [['catalog', runCatalog], ['prices', (g) => runPrices(g, skipHeavy)]]) {
  if (mode !== m && mode !== 'all') continue;
  try { await f(G); } catch (e) { failed++; console.log(`${G.id} ${m}: FAILED (${e.message})`); }
}
process.exitCode = failed && want.length ? 1 : 0;
