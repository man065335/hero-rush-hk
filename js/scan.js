'use strict';
// 影相認卡（試用）：鏡頭對準框自動認，或者揀舊相搵晒入面嘅卡；核對版本同張數之後加入卡冊，或者直接放售（js/market.js 嘅 openScan）。
// 只有 GAMES 入面有 scan 嘅遊戲認到（索引：data/<遊戲>/scan.json，scripts/build-scan.mjs），其他遊戲就叫人揀返呢幾隻。計法喺 js/scan-core.js。
const Scan = (() => {
  const W = 480, H = 640, FRAME = 0.76; // 鏡頭畫面 3:4，框高佔 76%
  let worker, ids, ready, stream, seq = 0, tick = null, camOn = false, camRun = 0, sell = false; // sell = 由放帖入嚟
  const jobs = new Map(), list = []; // list = [{ id, ids: [同編號版本], q, l: 認到嘅語言（中英文唔同圖嗰啲先有）, src: 喺邊張相嘅邊個位（放售剪相用） }]

  const load = () => (ready ||= (async () => {
    const r = await fetch(`${GAME.data}scan.json`); if (!r.ok) throw new Error(r.status);
    const d = await r.json(), bin = (s) => s && Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer, at = new Map(d.ids.map((k, i) => [k, i]));
    ids = d.ids.map((k) => { const [id, l] = k.split('|'); return { id, l }; });
    worker = new Worker('/js/scan-worker.js');
    worker.onmessage = ({ data: m }) => { const j = jobs.get(m.id); if (!j) return; if (m.p) { tick?.(m.p); return; } jobs.delete(m.id); j.ok(m.found); };
    worker.onerror = (e) => { for (const j of jobs.values()) j.bad(e); jobs.clear(); };
    // pair = 同一張卡嘅另一個語言喺邊
    worker.postMessage({ codes: bin(d.b), mask: bin(d.m), detail: bin(d.f), dmask: bin(d.fm), text: bin(d.t), pair: d.t && ids.map((x) => at.get(`${x.id}|${x.l === 'en' ? 'zh' : 'en'}`) ?? -1), nums: ids.map((x) => S.byId.get(x.id)?.number || x.id) });
  })().catch((e) => { ready = null; throw e; }));
  const ask = (cv, frame) => new Promise((ok, bad) => {
    const px = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cv.width, cv.height).data.buffer, id = ++seq;
    jobs.set(id, { ok, bad }); worker.postMessage({ id, px, w: cv.width, h: cv.height, frame }, [px]);
  });
  const say = (t) => { $('#scanMsg').textContent = t; };

  // ---------- 鏡頭 ----------
  async function camera() {
    stop(); const run = camRun; // 等緊鏡頭嗰陣用戶已經揀咗相或者收埋咗，就當冇開過
    $('#scanStage').dataset.mode = 'cam'; say(T('開緊鏡頭…'));
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('none');
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 960 } } });
      if (run !== camRun) { s.getTracks().forEach((t) => t.stop()); return; }
      stream = s; camOn = true;
      const v = $('#scanVideo'); v.srcObject = s; await v.play();
      say(T('將卡放入框入面，會自動認。'));
      loop();
    } catch (e) {
      if (run !== camRun) return;
      stop();
      say(T(e.name === 'NotAllowedError' ? '未有鏡頭權限。可以喺瀏覽器設定開返，或者直接揀相。' : '呢部機用唔到鏡頭，可以直接揀相。'));
    }
  }
  function stop() {
    camRun++; camOn = false; stream?.getTracks().forEach((t) => t.stop()); stream = null;
    $('#scanVideo').srcObject = null; $('#scanStage').dataset.mode = '';
  }
  const shot = Object.assign(document.createElement('canvas'), { width: W, height: H }), full = document.createElement('canvas'); // full = 同一格畫面，原本大細，剪相用
  async function loop() {
    const v = $('#scanVideo'); let last = null, miss = 0; // last = 上一張卡（連埋同圖嘅編號）
    try { await load(); } catch { stop(); say(T('載入唔到認卡資料，請再試')); return; }
    while (camOn) {
      if (v.videoWidth) {
        // 同畫面一樣：由中間裁 3:4
        const s = Math.min(v.videoWidth / W, v.videoHeight / H), w = W * s, h = H * s;
        full.width = w; full.height = h; full.getContext('2d').drawImage(v, (v.videoWidth - w) / 2, (v.videoHeight - h) / 2, w, h, 0, 0, w, h);
        shot.getContext('2d', { willReadFrequently: true }).drawImage(full, 0, 0, W, H);
        let f = []; try { f = await ask(shot, { x: W / 2, y: H / 2, h: H * FRAME }); } catch { stop(); say(T('認卡出錯，請再試')); return; }
        if (!camOn) return;
        const nos = f[0]?.best.map((i) => S.byId.get(ids[i].id)?.number), no = nos?.[0];
        $('#scanStage').classList.toggle('hit', !!no);
        if (no) { miss = 0; if (!last?.includes(no)) { add(f[0], { f: await new Promise((r) => full.toBlob(r, 'image/jpeg', 0.92)), w: W }); navigator.vibrate?.(40); } last = nos; } // 同一張卡擺住唔郁只計一次
        else if (++miss > 3 && last) { last = null; say(T('將下一張卡放入框入面。')); }
      }
      await new Promise((r) => setTimeout(r, 120));
    }
  }

  // ---------- 揀相 ----------
  async function photos(files) {
    stop();
    $('#scanStage').dataset.mode = 'pic';
    let n = 0;
    try { say(T('載入緊…')); await load(); } catch { say(T('載入唔到認卡資料，請再試')); return; }
    for (const [i, f] of files.entries()) {
      const cv = $('#scanPic'); let bmp;
      try { bmp = await createImageBitmap(f, { imageOrientation: 'from-image' }); } catch { say(T('呢張相開唔到，請試另一張。')); continue; }
      const s = Math.min(1, H / Math.max(bmp.width, bmp.height)), g = cv.getContext('2d', { willReadFrequently: true });
      cv.width = Math.round(bmp.width * s); cv.height = Math.round(bmp.height * s); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, cv.width, cv.height); bmp.close();
      const at = files.length > 1 ? `（${i + 1}/${files.length}）` : '';
      tick = (p) => say(T('搵緊相入面嘅卡…') + ` ${Math.round(p * 100)}%${at}`); tick(0);
      let found = []; try { found = await ask(cv); } catch { say(T('認卡出錯，請再試')); return; } finally { tick = null; }
      if (!$('#scanDlg').open || $('#scanStage').dataset.mode !== 'pic') return;
      g.lineWidth = 5; g.strokeStyle = '#3ccf7a';
      for (const r of found) {
        const { x, y, h, a } = r.pose, w = h * ScanCoreRatio;
        g.save(); g.translate(x, y); g.rotate(a); g.strokeRect(-w / 2, -h / 2, w, h); g.restore();
        if (add(r, { f, w: cv.width })) n++;
      }
    }
    say(n ? T('搵到 {n} 張卡（綠框），核對下面版本啱唔啱。', { n }) : T('喺張相搵唔到清楚嘅卡。試下影近啲、避開反光，或者用鏡頭對準框影。'));
  }
  const ScanCoreRatio = 63 / 88;

  // ---------- 認到嘅卡 ----------
  function add(r, src) {
    // 有第二個編號都好似（例如同一幅圖再版），一齊俾人揀
    const all = [...r.best, ...(r.gap < 0.2 ? r.others.slice(0, 3) : [])].map((i) => ids[i]).filter((x) => S.byId.has(x.id));
    if (!all.length) return false;
    const { id } = all[0], c = S.byId.get(id), l = all[0].l && (c.cardType === 'impact' ? S.lang : all[0].l), had = list.find((x) => x.ids.includes(id) && x.l === l); // 衝擊卡兩個語言一模一樣，跟用戶揀嘅語言
    if (had) had.q = Math.min(999, had.q + 1); else list.unshift({ id, ids: [...new Set(all.map((x) => x.id))], q: 1, l, src: [] });
    (had || list[0]).src.push({ ...src, box: r.box });
    say(T(had ? '再加一張：{c}' : '認到：{c}', { c: `${c.number} ${nm(c, l || lang({}))}` }));
    draw();
    return true;
  }
  const lang = (x) => x.l || $('#scanLang').value || S.lang;
  const nm = (c, l) => (l === 'en' ? c.nameEn || c.nameZh : c.nameZh || c.nameEn) || c.id;
  function draw() {
    const pic = (c, l) => esc(HR_IMG((l === 'zh' && c.imageUrlZh) || c.imageUrl));
    $('#scanList').innerHTML = list.map((x, i) => {
      const c = S.byId.get(x.id), l = lang(x), v = Own.value(GAME_ID, x.id, l);
      return `<li data-i="${i}"><img src="${pic(c, l)}" alt=""><div class="n"><small data-noi18n>${esc(c.number)} ${rarTag(c.rarity)}</small><b data-noi18n>${esc(nm(c, l))}</b>
        <small>${v ? money(v) : T('未有價')}</small>
        ${x.l ? `<select data-l aria-label="${T('語言版本')}">${Object.entries(GAME.langs).map(([k, t]) => `<option value="${k}"${k === l ? ' selected' : ''}>${esc(T(t))}</option>`).join('')}</select>` : ''}</div>
        <div class="q"><button type="button" data-q="-1" aria-label="${T('減一張')}">−</button><b data-noi18n>${x.q}</b><button type="button" data-q="1" aria-label="${T('加一張')}">＋</button></div>
        ${x.ids.length > 1 ? `<div class="scanVers" role="group" aria-label="${T('揀版本')}">${x.ids.map((k) => { const d = S.byId.get(k); return `<button type="button" data-v="${esc(k)}" class="${k === x.id ? 'on' : ''}" aria-pressed="${k === x.id}" aria-label="${esc(`${d.number} ${d.rarity} ${nm(d, l)}`)}"><img loading="lazy" src="${pic(d, l)}" alt=""><small data-noi18n>${esc(`${setCode(d.set)} ${d.rarity}`)}</small></button>`; }).join('')}</div>` : ''}</li>`;
    }).join('');
    const n = list.reduce((a, x) => a + x.q, 0);
    $('#scanAdd').disabled = $('#scanSell').disabled = !n; $('#scanAdd').textContent = n ? T('加入卡冊（{n} 張）', { n }) : T('加入卡冊'); $('#scanSell').textContent = n ? T('放售（{n} 張）', { n }) : T('放售');
    $('#scanVer').hidden = !list.some((x) => x.ids.length > 1);
  }

  // 放售：由原相剪卡出嚟（轉正）。每張卡一張，俾「逐張分開放帖」用；每張原相再剪一張淨係得啲卡嗰忽，俾「合併做一個帖」用。同一張相淨係開一次
  async function* cuts(rows) {
    const by = new Map();
    for (const r of rows) for (const s of r.src.slice(0, Math.min(4, r.q))) by.set(s.f, [...(by.get(s.f) || []), [r, s]]);
    for (const [f, l] of by) {
      const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' }), k = bmp.width / l[0][1].w;
      for (const [r, s] of l) yield [r, cut(bmp, k, s.box)];
      const e = l.map(([, { box: b }]) => { const c = Math.abs(Math.cos(b.a)), s = Math.abs(Math.sin(b.a)), w = (b.w * c + b.h * s) / 2, h = (b.w * s + b.h * c) / 2; return [b.x - w, b.y - h, b.x + w, b.y + h]; });
      const x0 = Math.max(0, Math.min(...e.map((x) => x[0]))), y0 = Math.max(0, Math.min(...e.map((x) => x[1]))), x1 = Math.min(bmp.width / k, Math.max(...e.map((x) => x[2]))), y1 = Math.min(bmp.height / k, Math.max(...e.map((x) => x[3])));
      yield [null, cut(bmp, k, { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0, a: 0 })];
      bmp.close();
    }
  }
  function cut(bmp, k, b) {
    const z = Math.min(k, 1600 / Math.max(b.w, b.h)), cv = document.createElement('canvas'), g = cv.getContext('2d');
    cv.width = Math.round(b.w * z); cv.height = Math.round(b.h * z); g.imageSmoothingQuality = 'high';
    g.translate(cv.width / 2, cv.height / 2); g.scale(z, z); g.rotate(-b.a); g.translate(-b.x, -b.y); g.drawImage(bmp, 0, 0, bmp.width / k, bmp.height / k);
    return cv;
  }
  const clear = (keys) => { for (const k of keys) { const i = list.findIndex((x) => `${x.id}|${lang(x)}` === k); if (i >= 0) list.splice(i, 1); } draw(); };

  // 影相放帖而家係試用期免費。之後要收費，就喺 forSell = true 呢條路加檢查（真正把關要喺資料庫做，網頁程式人人改得到）
  function open(forSell = false) {
    sell = forSell; $('#scanT').textContent = T(sell ? '影相放售（試用）' : '影相加卡（試用）'); $('#scanFree').hidden = !sell;
    $('#scanSell').classList.toggle('primary', sell); $('#scanAdd').classList.toggle('primary', !sell); $('#scanFoot').classList.toggle('sell', sell);
    document.querySelectorAll('#scanGames a').forEach((a) => { a.href = a.pathname + '#view=scan' + (sell ? 'sell' : ''); });
    if (!GAME.scan) { $('#scanDlg').showModal(); return; }
    const L = Object.entries(GAME.langs), sel = $('#scanLang');
    sel.innerHTML = L.map(([k, t]) => `<option value="${k}">${esc(T(t))}</option>`).join(''); sel.value = S.lang; sel.hidden = L.length < 2 || GAME_ID === 'hero-rush'; // Hero Rush 逐張認語言
    draw(); $('#scanDlg').showModal();
    camera();
  }
  function init() {
    for (const b of ['#scanOpen', '#meScan', '#scanQ']) $(b).addEventListener('click', () => open());
    for (const b of ['#pfScan', '#meScanSell']) $(b).addEventListener('click', () => { $('#postDlg').close(); open(true); });
    $('#scanClose').addEventListener('click', () => $('#scanDlg').close());
    $('#scanQ').hidden = !GAME.scan;
    $('#scanGames').innerHTML = Object.entries(GAMES).filter(([, x]) => x.scan).map(([g, x]) => `<a href="/${g}/#view=scan"${g === GAME_ID ? ' class="on"' : ''}>${esc(x.short)}</a>`).join('');
    const hash = /^#view=scan(sell)?$/.exec(location.hash); // 由其他遊戲揀過嚟
    if (hash) { history.replaceState(null, '', location.pathname + location.search); setTimeout(() => open(!!hash[1]), 0); }
    if (!GAME.scan) { $('#scanDlg .scanCols').hidden = $('#scanFoot').hidden = true; $('#scanGo').hidden = false; return; }
    $('#scanGames .on').addEventListener('click', (e) => e.preventDefault());
    $('#scanDlg').addEventListener('close', stop); // 收埋就即刻熄鏡頭；未加入嘅卡留住，再開都仲喺度
    document.addEventListener('visibilitychange', () => { if (document.hidden && camOn) { stop(); say(T('鏡頭已熄。撳「開鏡頭」繼續。')); } });
    $('#scanCam').addEventListener('click', camera);
    $('#scanFile').addEventListener('change', (e) => { const f = [...e.target.files].slice(0, 10); e.target.value = ''; if (f.length) photos(f); });
    $('#scanLang').addEventListener('change', draw);
    $('#scanList').addEventListener('change', (e) => { if (e.target.matches('[data-l]')) { list[+e.target.closest('li').dataset.i].l = e.target.value; draw(); } });
    $('#scanList').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const i = +b.closest('li').dataset.i, x = list[i];
      if (b.dataset.v) x.id = b.dataset.v;
      else if ((x.q += +b.dataset.q) < 1) list.splice(i, 1);
      else x.q = Math.min(999, x.q);
      draw();
    });
    $('#scanAdd').addEventListener('click', () => {
      const n = list.reduce((a, x) => a + x.q, 0);
      if (!Own.add(list.map((x) => ({ g: GAME_ID, c: x.id, l: lang(x), q: x.q })))) return;
      list.length = 0; $('#scanDlg').close(); switchView('own'); toast(T('已加入卡冊：{n} 張', { n }));
    });
    $('#scanSell').addEventListener('click', () => { const l = list.map((x) => ({ c: x.id, l: lang(x), q: x.q, src: x.src })); $('#scanDlg').close(); Market.openScan(l); });
  }
  return { init, cuts, clear };
})();
