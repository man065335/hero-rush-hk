'use strict';
// 主頁同行情頁右上角：登入、信箱、設定。視窗用返遊戲頁（app.html）嗰份，唔使寫多次
addEventListener('DOMContentLoaded', async () => {
  try {
    const res = await fetch('/hero-rush/');
    if (!res.ok) throw new Error(res.status);
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    for (const id of ['authDlg', 'setDlg', 'fbDlg', 'chatDlg', 'dealDlg', 'repDlg', 'msgDlg', 'toast']) document.body.append(document.importNode(doc.getElementById(id), true));
  } catch { for (const s of ['#authBtn', '#msgBtn', '#setBtn']) $(s).hidden = true; return; } // 載入唔到就唔好擺啲撳咗冇反應嘅掣
  await Auth.init();
  Settings.init(); Chat.init(); Deals.init();
});
