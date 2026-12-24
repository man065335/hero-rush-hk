'use strict';
// 影相加卡（試用）：鏡頭對準框自動認，或者揀舊相搵晒入面嘅卡；核對版本同張數之後加入卡冊。
// 只有 GAMES 入面有 scan 嘅遊戲認到（索引：data/<遊戲>/scan.json，scripts/build-scan.mjs），其他遊戲就叫人揀返呢幾隻。計法喺 js/scan-core.js。
const Scan = (() => {
  const W = 480, H = 640, FRAME = 0.76; // 鏡頭畫面 3:4，框高佔 76%
  let worker, ids, ready, stream, seq = 0, tick = null, camOn = false;
  const jobs = new Map(), list = []; // list = [{ id, ids: [同編號版本], q, l: 認到嘅語言（中英文唔同圖嗰啲先有） }]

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
    stop();
    $('#scanStage').dataset.mode = 'cam'; say(T('開緊鏡頭…'));
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('none');
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 960 } } });
      if (!$('#scanDlg').open) { s.getTracks().forEach((t) => t.stop()); return; }
      stream = s; camOn = true;
      const v = $('#scanVideo'); v.srcObject = s; await v.play();
      say(T('將卡放入框入面，會自動認。'));
      loop();
    } catch (e) {
      stop();
      say(T(e.name === 'NotAllowedError' ? '未有鏡頭權限。可以喺瀏覽器設定開返，或者直接揀相。' : '呢部機用唔到鏡頭，可以直接揀相。'));
    }
  }
  function stop() {
    camOn = false; stream?.getTracks().forEach((t) => t.stop()); stream = null;
    $('#scanVideo').srcObject = null; $('#scanStage').dataset.mode = '';
  }
  const shot = Object.assign(document.createElement('canvas'), { width: W, height: H });
  async function loop() {
    const v = $('#scanVideo'); let last = null, miss = 0; // last = 上一張卡（連埋同圖嘅編號）
    try { await load(); } catch { stop(); say(T('載入唔到認卡資料，請再試')); return; }
    while (camOn) {
      if (v.videoWidth) {
        // 同畫面一樣：由中間裁 3:4
        const s = Math.min(v.videoWidth / W, v.videoHeight / H), w = W * s, h = H * s;
        shot.getContext('2d', { willReadFrequently: true }).drawImage(v, (v.videoWidth - w) / 2, (v.videoHeight - h) / 2, w, h, 0, 0, W, H);
        let f = []; try { f = await ask(shot, { x: W / 2, y: H / 2, h: H * FRAME }); } catch { stop(); say(T('認卡出錯，請再試')); return; }
        if (!camOn) return;
        const nos = f[0]?.best.map((i) => S.byId.get(ids[i].id)?.number), no = nos?.[0];
        $('#scanStage').classList.toggle('hit', !!no);
        if (no) { miss = 0; if (!last?.includes(no)) { add(f[0]); navigator.vibrate?.(40); } last = nos; } // 同一張卡擺住唔郁只計一次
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
        if (add(r)) n++;
      }
    }
    say(n ? T('搵到 {n} 張卡（綠框），核對下面版本啱唔啱。', { n }) : T('喺張相搵唔到清楚嘅卡。試下影近啲、避開反光，或者用鏡頭對準框影。'));
  }
  const ScanCoreRatio = 63 / 88;

  // ---------- 認到嘅卡 ----------
  function add(r) {
    // 有第二個編號都好似（例如同一幅圖再版），一齊俾人揀
    const all = [...r.best, ...(r.gap < 0.2 ? r.others.slice(0, 3) : [])].map((i) => ids[i]).filter((x) => S.byId.has(x.id));
    if (!all.length) return false;
    const { id } = all[0], c = S.byId.get(id), l = all[0].l && (c.cardType === 'impact' ? S.lang : all[0].l), had = list.find((x) => x.ids.includes(id) && x.l === l); // 衝擊卡兩個語言一模一樣，跟用戶揀嘅語言
    if (had) had.q = Math.min(999, had.q + 1); else list.unshift({ id, ids: [...new Set(all.map((x) => x.id))], q: 1, l });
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
    $('#scanAdd').disabled = !n; $('#scanAdd').textContent = n ? T('加入卡冊（{n} 張）', { n }) : T('加入卡冊');
    $('#scanVer').hidden = !list.some((x) => x.ids.length > 1);
  }

  function open() {
    if (!GAME.scan) { $('#scanDlg').showModal(); return; }
    const L = Object.entries(GAME.langs), sel = $('#scanLang');
    sel.innerHTML = L.map(([k, t]) => `<option value="${k}">${esc(T(t))}</option>`).join(''); sel.value = S.lang; sel.hidden = L.length < 2 || GAME_ID === 'hero-rush'; // Hero Rush 逐張認語言
    draw(); $('#scanDlg').showModal();
    camera();
  }
  function init() {
    for (const b of ['#scanOpen', '#meScan', '#scanQ']) $(b).addEventListener('click', open);
    $('#scanClose').addEventListener('click', () => $('#scanDlg').close());
    $('#scanQ').hidden = !GAME.scan;
    $('#scanGames').innerHTML = Object.entries(GAMES).filter(([, x]) => x.scan).map(([g, x]) => `<a href="/${g}/#view=scan"${g === GAME_ID ? ' class="on"' : ''}>${esc(x.short)}</a>`).join('');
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
    if (location.hash === '#view=scan') { history.replaceState(null, '', location.pathname + location.search); open(); } // 由其他遊戲揀過嚟
  }
  return { init };
})();
