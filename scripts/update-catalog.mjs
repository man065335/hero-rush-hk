// 每日檢查官方卡表：重新攞一次，安全先至覆蓋 data/cards.json
// 用法：node scripts/update-catalog.mjs
// 唔覆蓋嘅情況（保留舊卡表，唔會令網站壞）：
//   - 官方網站連唔到／出錯
//   - 新卡表少過舊卡表 95%（官方 API 可能半壞）
//   - 舊卡有卡消失（牌組、分享連結、卡頁會用到舊卡號）
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = new URL('..', import.meta.url);
const target = new URL('data/cards.json', root);
const tmp = join(tmpdir(), `cards-${Date.now()}.json`);
const old = JSON.parse(readFileSync(target, 'utf8'));

try {
  execFileSync(process.execPath, [fileURLToPath(new URL('scripts/build-catalog.mjs', root)), tmp], { stdio: 'inherit', timeout: 10 * 60e3 });
} catch (e) {
  console.log(`catalog: FAILED (${e.message.split('\n')[0]}), keeping old card list`);
  process.exit(0);
}
const now = JSON.parse(readFileSync(tmp, 'utf8'));
rmSync(tmp, { force: true });

const newIds = new Set(now.map((c) => c.id));
const gone = old.filter((c) => !newIds.has(c.id)).map((c) => c.id);
const oldIds = new Set(old.map((c) => c.id));
const added = now.filter((c) => !oldIds.has(c.id)).map((c) => c.id);

if (now.length < old.length * 0.95) {
  console.log(`catalog: only ${now.length} cards vs ${old.length} before — looks broken, keeping old card list`);
} else if (gone.length) {
  console.log(`catalog: ${gone.length} existing card(s) would disappear (${gone.slice(0, 10).join(', ')}) — keeping old card list; check by hand`);
} else {
  writeFileSync(target, JSON.stringify(now, null, 1));
  console.log(`catalog: ${now.length} cards, ${added.length} new${added.length ? ': ' + added.slice(0, 30).join(', ') : ''}`);
}
