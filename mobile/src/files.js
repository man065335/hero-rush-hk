// 資料檔（卡表、價錢…）：先用手機存低嘅版本即刻顯示，再向網站問有冇新版。冇網絡就繼續用舊版。
import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { SITE } from './config';

const WEB = Platform.OS === 'web';
let dir = null;
function local(path) {
  if (!dir) { dir = new Directory(Paths.document, 'data'); dir.create({ intermediates: true, idempotent: true }); }
  return new File(dir, path.replace(/^\/data\//, '').replace(/\//g, '_'));
}
async function writeFile(f, text) {
  if (!f.exists) f.create();
  await f.write(text);
}
async function download(path, etag) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 30000);
  try {
    const res = await fetch(SITE + path, { headers: etag ? { 'If-None-Match': etag } : {}, signal: ctl.signal });
    if (res.status === 304) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { text: await res.text(), etag: res.headers.get('etag') };
  } finally { clearTimeout(timer); }
}

// 直接問網站攞最新（背景查價用，唔存低）
export const fetchJson = async (path) => JSON.parse((await download(path)).text);

// 回傳資料；如果用緊舊版而網站有新版，遲啲會 call onFresh(新資料)
export async function getJson(path, onFresh) {
  if (WEB) return JSON.parse((await download(path)).text);
  const f = local(path), tag = local(path + '.etag');
  let old = null;
  if (f.exists) { try { old = JSON.parse(await f.text()); } catch { old = null; } }
  const update = async () => {
    const r = await download(path, old && tag.exists ? await tag.text() : null);
    if (!r) return null;
    const data = JSON.parse(r.text); // 壞檔唔會存低
    // 存唔到（例如手機冇位）都照樣顯示。先刪 etag，寫到一半都唔會配錯版本
    try {
      if (tag.exists) tag.delete();
      await writeFile(f, r.text);
      if (r.etag) await writeFile(tag, r.etag);
    } catch {}
    return data;
  };
  if (!old) return update();
  update().then((d) => { if (d && onFresh) onFresh(d); }).catch(() => {});
  return old;
}
