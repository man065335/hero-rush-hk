// 用共用引擎嘅遊戲（scripts/games/<遊戲>/game.mjs）。加新遊戲只需要開個資料夾，呢度會自動搵到
import { existsSync, readdirSync } from 'node:fs';

const here = new URL('.', import.meta.url);
export const engineGames = async () => Promise.all(readdirSync(here).filter((d) => existsSync(new URL(`${d}/game.mjs`, here))).map(async (d) => (await import(`./${d}/game.mjs`)).default));
