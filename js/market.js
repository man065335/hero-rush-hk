'use strict';
// 交易區：玩家放售／徵求（放帖要登入）。有設定 Supabase 就用雲端，否則用示範模式（只存喺本機瀏覽器）。

// 未開交易區嘅遊戲：Market = undefined，app.js 會自動略過
const Market = !GAME.trade ? undefined : (() => {
  const cfg = window.HR_CONFIG || {};
  const CLOUD = !!(cfg.supabaseUrl && cfg.supabaseAnonKey);
  const DEMO_KEY = 'hr_market_demo';
  const MINE_KEY = 'hr_mykeys';
  const COND = { mint: T('美品'), offcenter: T('有大細邊'), binder: T('入簿品'), new: T('全新'), near: T('近全新'), played: T('有使用痕跡') }; // 後三個淨係舊帖先有
  const NEED_PHOTO = ['mint', 'offcenter']; // 呢兩種卡況一定要放相（資料庫 create_listing 都會查）
  const CONTACT = { whatsapp: 'WhatsApp', ig: 'Instagram', fb: 'Facebook', telegram: 'Telegram', other: T('其他'), dm: T('站內私訊') };
  let all = [], loaded = false; // loaded：交易區讀取成功先可以話賣家落咗架
  let typeFilter = '';

  // ---------- data layer ----------
  const mine = () => { try { return JSON.parse(localStorage.getItem(MINE_KEY)) || {}; } catch { return {}; } };
  const saveMine = (m) => localStorage.setItem(MINE_KEY, JSON.stringify(m));
  const demoAll = () => { try { return JSON.parse(localStorage.getItem(DEMO_KEY)) || []; } catch { return []; } };
  const demoSave = (l) => localStorage.setItem(DEMO_KEY, JSON.stringify(l));
  // ---------- Cloudflare Turnstile（防洗版）----------
  // 資料庫會向 Cloudflare 驗證 token；冇設定 site key 就唔用（示範模式／未啟用）
  const TS_KEY = CLOUD ? cfg.turnstileSiteKey || '' : '';
  let tsLoading = null;
  const loadTurnstile = () => (tsLoading ||= new Promise((res, rej) => {
    const sc = document.createElement('script');
    sc.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    sc.async = true; sc.onload = () => res(); sc.onerror = () => { tsLoading = null; rej(new Error(T('載入真人驗證失敗，請檢查網絡'))); };
    document.head.appendChild(sc);
  }));
  async function turnstileToken() {
    if (!TS_KEY) return null;
    await loadTurnstile();
    return new Promise((resolve, reject) => {
      // 放喺目前打開嘅對話框入面，否則會被對話框遮住
      const host = document.querySelector('dialog[open] form') || document.body;
      const box = document.createElement('div');
      box.className = 'tsBox';
      box.innerHTML = `<span class="hint">${T('真人驗證中…')}</span><div></div>`;
      host.appendChild(box);
      let id;
      const finish = (fn, v) => { try { window.turnstile.remove(id); } catch {} box.remove(); fn(v); };
      id = window.turnstile.render(box.lastChild, {
        sitekey: TS_KEY, appearance: 'interaction-only', action: 'market',
        callback: (t) => finish(resolve, t),
        'error-callback': () => finish(reject, new Error(T('真人驗證失敗，請再試'))),
        'timeout-callback': () => finish(reject, new Error(T('真人驗證逾時，請再試'))),
      });
    });
  }
  const withTs = async (body) => (TS_KEY ? { ...body, p_ts: await turnstileToken() } : body);

  // ---------- 交易帖相片（Supabase Storage：listing-photos）----------
  const PHOTO_MAX = 4;
  const photoUrl = (p) => `${cfg.supabaseUrl}/storage/v1/object/public/listing-photos/${p}`;
  const picked = { pf: [], bf: [] }; // [{ blob, url, k }]。k 淨係影相放售有：張相係邊款卡（'*' = 合併放帖用嗰張），而且未印水印，放嗰陣先印
  // 水印：中間斜印會員編號（淡），右下角再寫清楚。買家見到水印同賣家編號唔同，就知張相唔係佢影
  function stamp(g, W, H, no) {
    const F = 'system-ui, "Microsoft JhengHei", "PingFang TC", sans-serif', txt = 'M' + no, big = Math.round(Math.min(W, H) / 6), small = Math.max(14, Math.round(W / 34));
    g.save();
    g.translate(W / 2, H / 2); g.rotate(-Math.PI / 7); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `800 ${big}px ${F}`; g.lineWidth = big / 22; g.strokeStyle = 'rgba(0,0,0,.18)'; g.fillStyle = 'rgba(255,255,255,.26)';
    g.strokeText(txt, 0, 0); g.fillText(txt, 0, 0);
    g.restore(); g.save();
    const line = `會員 ${txt} · TCG單卡格價網`;
    g.font = `700 ${small}px ${F}`; g.textAlign = 'right'; g.textBaseline = 'bottom';
    const w = g.measureText(line).width;
    g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(W - w - small * 1.2, H - small * 1.8, w + small * 1.2, small * 1.8);
    g.fillStyle = '#fff'; g.fillText(line, W - small * 0.6, H - small * 0.4);
    g.restore();
  }
  // 縮細（長邊 1600px）、印水印，再轉 JPEG：會順手清走 EXIF（GPS 位置等），亦確保少過 1 MB
  async function shrink(file) {
    const no = await Settings.memberNo();
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    let max = 1600, q = 0.82, blob;
    for (let i = 0; i < 5; i++) {
      const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
      const cv = document.createElement('canvas');
      cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
      const g = cv.getContext('2d');
      g.drawImage(bmp, 0, 0, cv.width, cv.height);
      stamp(g, cv.width, cv.height, no);
      blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', q));
      if (blob && blob.size < 950e3) break;
      max = Math.round(max * 0.8); q = Math.max(0.6, q - 0.08);
    }
    bmp.close?.();
    return blob;
  }
  // 影相放售：分開放帖用逐張卡嘅相，合併就用成張相；剔走咗嘅卡唔使放相
  const inUse = (x) => !x.k || (bulkEach() ? bulkItems().some((it) => it.k === x.k) : x.k === '*');
  function renderPicked(p) {
    $(`#${p}PhotoPrev`).innerHTML = picked[p].map((x, i) => !inUse(x) ? '' : `<span class="ph"><img src="${x.url}" alt=""><button type="button" data-ph-del="${p}:${i}" aria-label="${T('移除')}">×</button></span>`).join('');
  }
  function clearPicked(p) { picked[p].forEach((x) => URL.revokeObjectURL(x.url)); picked[p] = []; renderPicked(p); clearIn(p); }
  const clearIn = (p) => { $(`#${p}PhotoIn`).value = $(`#${p}PhotoCam`).value = ''; };
  async function addPhotos(p, files) {
    if (needLogin()) return clearIn(p);
    try { await Settings.memberNo(); } catch { clearIn(p); return toast(T('攞唔到你嘅會員編號，請檢查網絡再試')); } // 冇編號就印唔到水印
    for (const file of files) {
      if (picked[p].filter((x) => !x.k).length >= PHOTO_MAX) { toast(T('每個帖最多 {n} 張相', { n: PHOTO_MAX })); break; }
      if (!/^image\//.test(file.type)) continue;
      try { const blob = await shrink(file); picked[p].push({ blob, url: URL.createObjectURL(blob) }); }
      catch { toast(T('讀取唔到呢張相：{f}', { f: file.name })); }
    }
    clearIn(p); renderPicked(p);
  }
  // 上載到隨機資料夾，回傳檔名清單（例如 ["3f9c…/0.jpg"]）
  async function uploadOne(blob, name = `${newKey().slice(0, 32)}/0.jpg`) {
    const res = await fetch(`${cfg.supabaseUrl}/storage/v1/object/listing-photos/${name}`, {
      method: 'POST',
      headers: { ...(await authHeaders()), 'Content-Type': 'image/jpeg', 'x-upsert': 'false' },
      body: blob,
    });
    if (!res.ok) { let m = res.statusText; try { m = JSON.parse(await res.text()).message || m; } catch {} throw new Error(T('上載相片失敗：') + m); }
    return name;
  }
  async function uploadPicked(p) {
    if (!picked[p].length) return null;
    const dir = newKey().slice(0, 32), names = [];
    for (const [i, x] of picked[p].entries()) names.push(await uploadOne(x.blob, `${dir}/${i}.jpg`));
    return names;
  }
  function photosHTML(l) {
    if (!CLOUD || !l.photos?.length) return '';
    return `<div class="mkPhotos">${l.photos.filter((p) => /^[0-9a-f]{32}\/[0-3]\.(jpg|webp)$/.test(p)).map((p, i) =>
      `<a href="${esc(photoUrl(p))}" target="_blank" rel="noopener" title="${T('睇大圖')}"><img src="${esc(photoUrl(p))}" alt="${T('賣家相片 {n}', { n: i + 1 })}" loading="lazy"></a>`).join('')}</div>${l.no && !l.mine ? `<p class="hint">${T('相片水印應該係 {n}，唔同就可能係偷相', { n: 'M' + l.no })}</p>` : ''}`;
  }

  const newKey = () => [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');

  // 登入咗就帶住用戶 token（資料庫用嚟認放帖人）；未登入：舊式 anon key（eyJ 開頭）要放喺 Authorization，新式 sb_publishable_ key 只用 apikey
  async function authHeaders() {
    const tok = await Auth.token();
    return { apikey: cfg.supabaseAnonKey, ...(tok ? { Authorization: `Bearer ${tok}` } : cfg.supabaseAnonKey.startsWith('eyJ') ? { Authorization: `Bearer ${cfg.supabaseAnonKey}` } : {}) };
  }
  async function api(path, body) {
    const res = await fetch(`${cfg.supabaseUrl}/rest/v1/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    if (!res.ok) {
      let msg = res.statusText; try { msg = JSON.parse(text).message || msg; } catch {}
      if (msg === 'captcha failed') msg = T('真人驗證失敗，請重新再試');
      if (msg === 'bad photos') msg = T('相片上載唔完整，請再試');
      if (msg === 'login required') msg = T('請先登入');
      if (msg === 'too many posts, try later') msg = T('放帖太密，請 10 分鐘後再試');
      if (/listings_game_check/.test(msg)) msg = T('呢隻遊戲嘅交易區仲未開放，過一陣再試');
      throw new Error(msg);
    }
    return text ? JSON.parse(text) : null;
  }
  const fromRow = (r) => ({
    id: r.id, createdAt: r.created_at, type: r.type, card: r.card_id, lang: r.lang, price: r.price == null ? null : Number(r.price),
    qty: r.qty, condition: r.condition, area: r.area, contactType: r.contact_type, contact: r.contact, nickname: r.nickname, note: r.note,
    items: r.items || null, photos: r.photos || null, mine: !!r.mine, expiresAt: r.expires_at || null, seller: r.seller || null, no: r.member_no || null,
  });

  const db = {
    async list() {
      if (CLOUD) return (await api(`public_listings?select=*&game=eq.${GAME_ID}&order=created_at.desc&limit=2000`)).map(fromRow);
      const now = Date.now();
      return demoAll().filter((l) => l.status === 'active' && now - new Date(l.createdAt) < 30 * 864e5 && (l.reports || 0) < 3)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    async create(l) {
      const key = newKey();
      let id;
      if (CLOUD) {
        id = await api(l.scan ? 'rpc/create_scan_listing' : 'rpc/create_listing', await withTs({ // 影相放售另外記數：supabase/usage.sql
          p_key: key, p_type: l.type, p_card_id: l.card, p_lang: l.lang, p_price: l.price, p_qty: l.qty, p_condition: l.condition,
          p_area: l.area, p_contact_type: l.contactType, p_contact: l.contact, p_nickname: l.nickname, p_note: l.note,
          p_items: l.items || null, ...(l.photos ? { p_photos: l.photos } : {}), p_game: GAME_ID,
        }));
      } else {
        id = 'demo-' + newKey().slice(0, 12);
        demoSave([...demoAll(), { ...l, id, key, status: 'active', reports: 0, createdAt: new Date().toISOString() }]);
      }
      const m = mine(); m[id] = key; saveMine(m);
      return id;
    },
    async update(id, patch) {
      const key = mine()[id];
      if (CLOUD) return api('rpc/update_listing', { p_id: id, p_key: key ?? null, p_price: patch.price, p_qty: patch.qty, p_note: patch.note });
      demoSave(demoAll().map((l) => (l.id === id && l.key === key ? { ...l, ...patch, createdAt: new Date().toISOString() } : l)));
    },
    async close(id) {
      const key = mine()[id];
      if (CLOUD) await api('rpc/close_listing', { p_id: id, p_key: key ?? null });
      else demoSave(demoAll().map((l) => (l.id === id && l.key === key ? { ...l, status: 'done' } : l)));
      const m = mine(); delete m[id]; saveMine(m);
      dropPhotos(all.find((l) => l.id === id));
    },
    async report(id, reason) {
      if (CLOUD) return api('rpc/report_listing', await withTs({ p_id: id, p_reason: reason }));
      demoSave(demoAll().map((l) => (l.id === id ? { ...l, reports: (l.reports || 0) + 1 } : l)));
    },
  };

  // ---------- helpers ----------
  // 落咗架：刪走自己上載嘅相（逐張分開放帖嗰陣幾個帖會共用同一批相，仲有其他帖用緊就留低）
  async function dropPhotos(l) {
    if (!CLOUD || !l?.mine || !l.photos?.length || all.some((x) => x.id !== l.id && x.photos?.some((p) => l.photos.includes(p)))) return;
    await Auth.deletePhotos(l.photos);
  }
  // 電話、社交帳號唔會公開：登入之後逐個攞（資料庫：supabase/privacy.sql）
  async function reveal(id) {
    if (CLOUD && !Auth.user()) return Auth.open(T('睇聯絡方法要先登入，咁樣可以防止有人用程式抄走大家嘅電話。'));
    const l = [all, ...Object.values(other).map((x) => x.posts)].flat().find((x) => x.id === id);
    try { l.contact = await Chat.rpc('listing_contact', { p_id: id }); } catch (e) { return oops(T('睇唔到聯絡方法'), e); }
    render(); if ($('#cardDlg').open) renderCard(S.dlgCard); if ($('#outDlg').open) renderCheckout();
  }
  const revealBtn = (l) => (l.contactType === 'dm' || l.contact ? '' : `<button type="button" data-reveal="${esc(l.id)}">${T('顯示 {c}', { c: CONTACT[l.contactType] })}</button>`);
  function contactLink(type, v) {
    v = String(v || '').trim();
    // 只容許常見社交平台連結，避免有人放可疑網址
    if (/^https:\/\//i.test(v)) {
      try {
        const host = new URL(v).hostname.replace(/^(www|m)\./, '');
        return /^(wa\.me|instagram\.com|facebook\.com|fb\.com|m\.me|t\.me|carousell\.com\.hk)$/.test(host) ? v : null;
      } catch { return null; }
    }
    const h = v.replace(/^@/, '');
    if (type === 'whatsapp') { const d = v.replace(/\D/g, ''); return d.length >= 8 ? `https://wa.me/${d.length === 8 ? '852' + d : d}` : null; }
    if (type === 'ig') return /^[\w.]+$/.test(h) ? `https://instagram.com/${h}` : null;
    if (type === 'fb') return /^[\w.]+$/.test(h) ? `https://facebook.com/${h}` : null;
    if (type === 'telegram') return /^\w+$/.test(h) ? `https://t.me/${h}` : null;
    return null;
  }
  function ago(t) {
    const m = Math.round((Date.now() - new Date(t)) / 6e4);
    if (m < 60) return T('{n} 分鐘前', { n: Math.max(1, m) });
    if (m < 1440) return T('{n} 小時前', { n: Math.round(m / 60) });
    return T('{n} 日前', { n: Math.round(m / 1440) });
  }
  // 自己嘅帖：呢部機有修改密鑰（舊帖），或者係登入帳戶放嘅
  const isMine = (id) => !!mine()[id] || !!all.find((l) => l.id === id)?.mine;
  // 單卡帖都當成 1 項，方便統一處理
  const itemsOf = (l) => (l.items && l.items.length ? l.items : [{ c: l.card, q: l.qty, p: l.price }]).filter((it) => S.byId.has(it.c));
  const isMulti = (l) => !!(l.items && l.items.length > 1);

  // 交易區放售帖亦會出現喺比價（來源：本站交易區）
  function syncOffers() {
    S.market = {};
    S.shops.market = { id: 'market', name: T('本站交易區'), platform: 'market' };
    all.filter((l) => l.type === 'sell').forEach((l) => itemsOf(l).forEach((it) => {
      if (!it.p) return;
      (S.market[it.c] ||= []).push({ shop: 'market', price: it.p, inStock: true, lang: l.lang, kind: 'listing', seller: l.nickname, url: contactLink(l.contactType, l.contact), listingId: l.id });
    }));
  }

  // 平過卡舖幾多（%）；冇卡舖價、寶可夢海外參考價或者平少過 5% 就唔顯示
  function dealOf(l, it) {
    const q = l.type === 'sell' && it.p && Own.quote(GAME_ID, it.c, l.lang);
    return q && !q.os && it.p <= q.p * 0.95 ? Math.round((1 - it.p / q.p) * 100) : 0;
  }
  const dealTag = (l, it) => { const d = dealOf(l, it); return d ? ` <span class="deal-tag">${T('平過卡舖 {n}%', { n: d })}</span>` : ''; };
  // 自己嘅帖：幾時過期、幾多人睇過；最後 7 日可以續期
  const daysLeft = (l) => (isMine(l.id) && l.expiresAt ? Math.max(0, Math.ceil((new Date(l.expiresAt) - Date.now()) / 864e5)) : null);
  const expiryHTML = (l) => { const d = daysLeft(l); return d == null ? '' : `<div class="hint">${T('仲有 {n} 日過期', { n: d })}</div>${Me.statsHTML(l)}`; };
  // 一個帖嘅操作掣。cards = 加入購物車嘅卡；card = 喺邊張卡嘅詳情撳
  function actsHTML(l, cards, card = '') {
    const own = isMine(l.id), d = daysLeft(l);
    return `<div class="mkActions">${contactHTML(l, card)}${pickBtn(l, cards)}${own ? `<button type="button" data-mk-edit="${esc(l.id)}">${T('修改')}</button>${d != null && d <= 7 ? `<button type="button" data-mk-renew="${esc(l.id)}">${T('續期 30 日')}</button>` : ''}<button type="button" data-mk-close="${esc(l.id)}">${T('已成交／落架')}</button>`
      : `${Me.followBtn(l)}<button type="button" class="ghost" data-mk-report="${esc(l.id)}">${T('檢舉')}</button>`}</div>`;
  }
  const metaHTML = (l) => `<div class="mkMeta">${[l.condition && COND[l.condition], l.area && '📍' + esc(l.area), esc(l.nickname || T('匿名')), l.no && 'M' + l.no, ago(l.createdAt)].filter(Boolean).join(' · ')}</div>${Deals.repHTML(l)}${l.note ? `<div class="mkNote">${esc(l.note)}</div>` : ''}${expiryHTML(l)}`;
  // 聯絡賣家：站內私訊，加埋賣家自己填嘅 WhatsApp 等。card = 喺邊張卡嘅詳情撳
  const contactHTML = (l, card = '') => {
    const link = contactLink(l.contactType, l.contact), dm = l.seller && !isMine(l.id);
    return (dm ? `<button type="button" class="btn primary" data-dm="${esc(l.id)}" data-dm-card="${esc(card)}">${ico('chatbubble-ellipses')}${T(l.type === 'sell' ? '私訊賣家' : '私訊買家')}</button>${l.type === 'sell' ? `<button type="button" data-offer="${esc(l.id)}" data-dm-card="${esc(card)}">${T('出價')}</button>` : ''}` : '')
      + (link ? `<a class="btn${dm ? '' : ' primary'}" href="${esc(link)}" target="_blank" rel="noopener nofollow">${T('聯絡 {c}', { c: CONTACT[l.contactType] })}</a>` : l.contactType === 'dm' ? '' : l.contact ? `<span class="hint">${CONTACT[l.contactType]}：${esc(l.contact)}</span>` : revealBtn(l));
  };
  function dmDraft(l, card, offer) {
    const its = itemsOf(l), it = its.find((x) => x.c === card) || (its.length === 1 ? its[0] : null), c = it && S.byId.get(it.c);
    const x = c ? `${c.number} ${c.rarity || ''} ${name(c)}（${LANG_LABEL[l.lang]}${it.p ? '，' + money(it.p) : ''}）` : T('你個多卡帖（{k} 款）', { k: its.length });
    return offer ? T('你好，{x} 我出 HK${p}，得唔得？', { x, p: offer }) : T(l.type === 'sell' ? '你好，想問下 {x} 仲有冇？' : '你好，見到你徵求 {x}，我有。', { x });
  }

  // ---------- render ----------
  function multiHTML(l) {
    const its = itemsOf(l), total = its.reduce((a, it) => a + (it.p || 0) * it.q, 0);
    const rows = its.map((it) => { const c = S.byId.get(it.c); return `<li><button type="button" data-open="${esc(c.id)}"><img src="${esc(img(c))}" alt="" loading="lazy"><span>${it.q}× ${esc(c.number)} ${rarTag(c.rarity)} ${esc(name(c))}</span><b>${it.p ? money(it.p) : T('可議')}</b></button>${pickBtn(l, [it.c])}</li>`; });
    return `<div class="mkItem multi ${l.type}" data-lid="${esc(l.id)}">
      <div class="mkBody">
        <div class="mkTop"><span class="mkType">${T(l.type === 'sell' ? '出售' : '徵求')}</span><span class="tag">${LANG_LABEL[l.lang]}</span><span class="tag">${T('多卡帖（共 {k} 款）', { k: its.length })}</span></div>
        <div class="mkPrice">${total ? T('合共 {m}', { m: money(total) }) : T('價錢可議')}</div>
        ${metaHTML(l)}
      </div>
      <ul class="mkRows">${rows.slice(0, 3).join('')}</ul>${rows.length > 3 ? `<details class="mkMoreRows"><summary>${T('睇晒 {n} 款', { n: rows.length })}</summary><ul class="mkRows">${rows.slice(3).join('')}</ul></details>` : ''}
      ${photosHTML(l)}
      ${actsHTML(l, its.map((it) => it.c))}</div>`;
  }

  function itemHTML(l) {
    if (isMulti(l)) return multiHTML(l);
    const c = S.byId.get(l.card);
    if (!c) return '';
    return `<div class="mkItem ${l.type}" data-lid="${esc(l.id)}">
      <img src="${esc(img(c))}" alt="" loading="lazy" data-open="${esc(c.id)}">
      <div class="mkBody">
        <div class="mkTop"><span class="mkType">${T(l.type === 'sell' ? '出售' : '徵求')}</span>
          <span class="num">${esc(c.number)}</span>${rarTag(c.rarity)}<span class="tag">${LANG_LABEL[l.lang]}</span></div>
        <div class="mkName" data-open="${esc(c.id)}">${esc(name(c))}</div>
        <div class="mkPrice">${l.price ? money(l.price) : T('價錢可議')} <small>${T('× {n} 張', { n: l.qty })}</small>${dealTag(l, { c: l.card, p: l.price })}</div>
        ${metaHTML(l)}
      </div>
      ${photosHTML(l)}
      ${actsHTML(l, [c.id])}</div>`;
  }

  // 配對：有人徵求我卡冊有嘅卡；有人放售我收藏咗嘅卡；追蹤緊嘅賣家
  let match = '';
  const MATCH = {
    want: { t: '有 {n} 個帖徵求你卡冊入面嘅卡', hit: (l) => l.type === 'want' && !isMine(l.id) && itemsOf(l).some((it) => Owned.load().some((r) => r.g === GAME_ID && r.c === it.c && r.l === l.lang)) },
    fav: { t: '你收藏嘅卡有 {n} 個放售帖', hit: (l) => l.type === 'sell' && !isMine(l.id) && itemsOf(l).some((it) => S.watch[`${it.c}|${l.lang}`]) },
    follow: { t: '你追蹤嘅賣家有 {n} 個放售帖', hit: (l) => l.type === 'sell' && Me.follows(l.seller) },
  };
  function renderMatch() {
    const n = Object.fromEntries(Object.entries(MATCH).map(([k, m]) => [k, all.filter(m.hit).length]));
    if (match && !n[match]) match = '';
    $('#mkMatch').innerHTML = Object.entries(MATCH).filter(([k]) => n[k]).map(([k, m]) => `<button type="button" data-match="${k}" aria-pressed="${match === k}">${T(m.t, { n: n[k] })}</button>`).join('');
    const areas = [...new Set(all.map((l) => l.area).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-HK')), sel = $('#mkArea'), was = areas.includes(sel.value) ? sel.value : '';
    sel.innerHTML = `<option value="">${T('全部地區')}</option>` + areas.map((a) => `<option>${esc(a)}</option>`).join(''); sel.value = was;
  }
  const lowOf = (l) => Math.min(...itemsOf(l).map((it) => it.p || Infinity));
  const SORTS = { new: null, low: (a, b) => lowOf(a) - lowOf(b), high: (a, b) => (lowOf(b) === Infinity ? -1 : lowOf(b)) - (lowOf(a) === Infinity ? -1 : lowOf(a)), deal: (a, b) => bestDeal(b) - bestDeal(a) };
  const bestDeal = (l) => Math.max(0, ...itemsOf(l).map((it) => dealOf(l, it)));
  function filteredList() {
    const area = $('#mkArea').value, cond = $('#mkCond').value, sort = SORTS[$('#mkSort').value];
    const list = filterBase().filter((l) => (!area || l.area === area) && (!cond || l.condition === cond) && (!match || MATCH[match].hit(l)));
    return sort ? list.sort(sort) : list;
  }
  function filterBase() {
    const q = $('#mkQ').value.trim().toLowerCase();
    const deckOnly = $('#mkDeck').checked;
    const lang = $('#mkLang').value;
    return all.filter((l) => {
      const its = itemsOf(l);
      if (!its.length) return false;
      if (typeFilter && l.type !== typeFilter) return false;
      if (lang && l.lang !== lang) return false;
      if (deckOnly && !its.some((it) => qtyOf(it.c))) return false;
      if (q) {
        const hay = its.map((it) => { const c = S.byId.get(it.c); return `${c.id} ${c.nameEn} ${c.nameZh}`; }).join(' ') + ` ${l.area || ''} ${l.nickname || ''}`;
        if (!hay.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }
  function render() {
    renderMatch();
    const list = filteredList();
    $('#mkList').innerHTML = list.map(itemHTML).join('') || `<p class="empty">${T(all.length ? '搵唔到符合條件嘅帖子' : '暫時未有帖子。做第一個放帖嘅人啦！')}</p>`;
    $('#mkCount').textContent = T('{n} 個帖子', { n: list.length });
    // 手機篩選：掣上面有幾多個條件，視窗底有幾多個帖
    const on = ['#mkArea', '#mkLang', '#mkCond'].filter((s) => $(s).value).length + ($('#mkSort').selectedIndex > 0) + $('#mkDeck').checked;
    $('#mkFilterN').textContent = on || ''; $('#mkFilter').classList.toggle('primary', on > 0); $('#mkDone').textContent = T('睇 {n} 個帖子', { n: list.length });
    Me.watchViews($('#mkList'), isMine);
    const mineList = all.filter((l) => isMine(l.id));
    $('#mkDeals').hidden = !Auth.user();
    $('#mkMine').innerHTML = mineList.map(itemHTML).join('') || `<p class="empty">${T('你未有帖子。登入之後撳「放帖」。')}</p>`;
    $('#mkBadge').textContent = all.length;
    $('#mkFeedN').textContent = all.length;
    $('#mkMineN').textContent = mineList.length; $('#meMineN').textContent = mineList.length || '';
    renderSL();
  }
  function setTab(t) {
    document.querySelectorAll('[data-mk-tab]').forEach((b) => b.classList.toggle('on', b.dataset.mkTab === t));
    document.querySelectorAll('.mkPane').forEach((p) => { p.hidden = p.dataset.pane !== t; });
    history.replaceState({ ...history.state, tab: t }, '');
  }

  // ---------- 卡牌詳情：玩家放售 ----------
  function pmRow(l, id) {
    const it = itemsOf(l).find((x) => x.c === id);
    return `<div class="mkItem multi pm ${l.type}" data-lid="${esc(l.id)}">
      <div class="mkBody">
        <div class="mkTop"><span class="mkType">${T(l.type === 'sell' ? '出售' : '徵求')}</span><span class="tag">${LANG_LABEL[l.lang]}</span>${isMulti(l) ? `<span class="tag">${T('多卡帖（共 {k} 款）', { k: itemsOf(l).length })}</span>` : ''}</div>
        <div class="mkPrice">${it.p ? money(it.p) : T('價錢可議')} <small>${T('× {n} 張', { n: it.q })}</small>${dealTag(l, it)}</div>
        ${metaHTML(l)}
      </div>
      ${photosHTML(l)}
      ${actsHTML(l, [id], id)}</div>`;
  }
  function renderCard(id) {
    const ls = all.filter((l) => itemsOf(l).some((it) => it.c === id));
    const price = (l) => itemsOf(l).find((x) => x.c === id).p ?? Infinity;
    const sells = ls.filter((l) => l.type === 'sell').sort((a, b) => price(a) - price(b));
    const wants = ls.filter((l) => l.type === 'want').sort((a, b) => (price(b) === Infinity ? -1 : price(b)) - (price(a) === Infinity ? -1 : price(a)));
    $('#dlgPM').hidden = false;
    $('#dlgPMCount').textContent = ls.length ? T('{s} 個出售 · {w} 個徵求', { s: sells.length, w: wants.length }) : '';
    $('#dlgMarket').innerHTML = ls.length
      ? [...sells, ...wants].map((l) => pmRow(l, id)).join('')
      : `<p class="empty">${T('暫時未有玩家放售呢張卡。有卡想賣？撳「出售」做第一個！')}</p>`;
    markPicked();
    Me.watchViews($('#dlgMarket'), isMine);
    renderBuy(id, wants);
  }
  // ---------- 賣俾卡舖定賣俾玩家：卡舖最高收價，對放售建議價同其他玩家嘅徵求價（App：mobile/src/own.js 一致） ----------
  function sellAdvice(shop, player, want) {
    const p = Math.max(player || 0, want || 0), d = p - shop, n = Math.round((d / shop) * 100);
    if (want > shop) return ['player', T('有玩家出 {p} 徵求緊，高過卡舖 {d}，可以直接搵佢。', { p: money(want), d: money(want - shop) })];
    if (!p) return ['shop', T('未有售價可以比較，暫時知道賣俾卡舖有呢個價。')];
    if (d <= 0) return ['shop', T('卡舖收得唔低過市面售價，賣俾卡舖着數。')];
    if (d < 5) return ['shop', T('只係差 {d}，夾埋幾張一齊賣俾卡舖會慳時間。', { d: money(d) })];
    if (n <= 20) return ['', T('放俾玩家大約多收 {d}（多 {n}%）。想即刻收錢就賣俾卡舖，唔急就放售。', { d: money(d), n })];
    return ['player', T(n > 200 ? '放俾玩家大約多收 {d}，不過要等到買家先收到錢。' : '放俾玩家大約多收 {d}（多 {n}%），不過要等到買家先收到錢。', { d: money(d), n })];
  }
  function renderBuy(id, wants) {
    const el = $('#dlgBuy'), l = Own.buys(GAME_ID, id, S.lang), s = suggest(id, S.lang);
    const want = Math.max(0, ...wants.filter((w) => w.lang === S.lang && !isMine(w.id)).map((w) => itemsOf(w).find((x) => x.c === id).p || 0));
    const head = `<h4>${T('賣俾卡舖定賣俾玩家？')}</h4>`;
    if (!l.length) { el.innerHTML = head + `<p class="hint">${T('暫時未有卡舖喺網上公開收呢張卡嘅價錢。可以放售俾玩家，或者直接問卡舖。')}</p>`; return; }
    const top = l[0], [win, say] = sellAdvice(top.p, s?.p, want), left = (x) => (x.left ? T('仲收 {n} 張', { n: x.left }) : '');
    el.innerHTML = `${head}
      <div class="vs"><div class="${win === 'shop' ? 'win' : ''}"><small>${T('賣俾卡舖')}</small><b>${money(top.p)}</b><small>${[esc(T(top.name)), left(top)].filter(Boolean).join(' · ')}</small></div>
        <div class="${win === 'player' ? 'win' : ''}"><small>${T('賣俾玩家')}</small><b>${s ? T('約 {p}', { p: money(s.p) }) : '—'}</b><small>${want ? T('玩家徵求價 {p}', { p: money(want) }) : s ? T(s.os && !s.player ? '跟海外參考價' : '放售建議價') : T('未有售價')}</small></div></div>
      <p class="say">${say}</p>
      <ul>${l.map((x) => `<li><a class="offer" href="${esc(x.url)}" target="_blank" rel="noopener"><span class="n"><span>${esc(T(x.name))}</span><small>${left(x)}</small></span><span class="r"><b>${money(x.p)}</b></span></a></li>`).join('')}</ul>
      <p class="hint">${T('收卡價係卡舖喺網上公布嘅參考價，以全新無瑕計，實際以舖面驗卡為準。')}${top.p >= 3000 ? T('貴價卡出手前最好問多幾間。') : ''}</p>`;
  }

  // ---------- 購物車（三隻遊戲共用，儲存同同步喺 cart.js）----------
  // 其他遊戲嘅卡、價錢同放售帖：購物車有嗰隻遊戲嘅卡先載入
  const other = {}, loading = {};
  async function loadOther(g) {
    const conf = GAMES[g], json = (f) => fetch(conf.data + f).then((x) => x.json());
    try {
      const [cards, prices, posts] = await Promise.all([json('cards.json').then(Pack.cards), json('prices.json').then(Pack.prices).catch(() => ({})),
        CLOUD ? api(`public_listings?select=*&game=eq.${g}&type=eq.sell&order=created_at.desc&limit=2000`).then((x) => x.map(fromRow)).catch(() => null) : null]);
      const saved = localStorage.getItem(conf.store + 'lang'), lang = conf.langs[saved] ? saved : Object.keys(conf.langs)[0];
      const byId = new Map(cards.map((c) => [c.id, c]));
      const sells = {}; // 玩家放售價都計入最平價，同嗰隻遊戲自己嗰版一致
      (posts || []).forEach((l) => (l.items?.length ? l.items : [{ c: l.card, p: l.price }]).forEach((it) => { if (it.p) (sells[it.c] ||= []).push({ price: it.p, inStock: true, lang: l.lang }); }));
      const shopOffers = (id) => prices.prices?.[id] || [];
      const best = (id) => {
        const o = (prices.prices?.[id] || []).concat(sells[id] || []).filter((x) => (x.lang || 'en') === lang && x.region !== 'overseas').sort((a, b) => a.price - b.price);
        return o.find((x) => x.inStock) || o[0] || null;
      };
      other[g] = { byId, lang, best, shopOffers, buy: prices.buy, posts: posts || [], ok: !!posts };
      renderSL();
    } catch {} finally { delete loading[g]; }
  }
  const needGame = async (g) => { if (!info(g)) await (loading[g] ||= loadOther(g)); return info(g); };
  const info = (g) => (g === GAME_ID ? { byId: S.byId, lang: S.lang, best, shopOffers: (id) => S.prices[id] || [], buy: S.buy, posts: all, ok: loaded } : other[g]);
  const gameTitle = (g) => GAMES[g].title.replace(/^Marvel | Card Game$/gi, '');
  const verOf = (g, lang) => T(GAMES[g].langs[lang] || lang);
  const cardOf = (r) => info(r.g)?.byId.get(r.c);
  const nameOf = (r) => { const c = cardOf(r); return c ? (info(r.g).lang === 'en' ? c.nameEn || c.nameZh : c.nameZh || c.nameEn) || c.id : T('載入緊…'); };
  const imgOf = (r) => { const c = cardOf(r); return c ? HR_IMG(info(r.g).lang === 'zh' ? c.imageUrlZh || c.imageUrl : c.imageUrl) : ''; };
  // 撳卡圖：呢隻遊戲就開卡牌詳情，其他遊戲就轉過去
  const openAttr = (r) => (r.g === GAME_ID ? `data-open="${esc(r.c)}"` : `data-go="/${esc(r.g)}/#card=${esc(encodeURIComponent(r.c))}"`);
  const gameTag = (r) => (r.g === GAME_ID ? '' : `<span class="tag">${esc(gameTitle(r.g))}</span> `);
  // 認唔到嘅遊戲或者卡（例如舊版頁面未有嘅新遊戲）唔顯示，但照留低
  const known = (r) => GAMES[r.g] && (!info(r.g) || cardOf(r));
  const slLoad = () => Cart.load().filter(known);
  const slSave = (l) => Cart.save([...Cart.load().filter((r) => !known(r)), ...l]);
  const slKey = Cart.key;
  const plain = (l) => l.filter((r) => !r.l);
  function slAdd(id, q = 1) {
    const l = slLoad();
    const r = l.find((x) => x.g === GAME_ID && x.c === id && !x.l);
    if (r) r.q = Math.min(99, r.q + q); else l.push({ g: GAME_ID, c: id, q, p: null });
    slSave(l);
    return l.length;
  }
  // 賣家帖子入面嗰張卡（價錢、數量以帖子為準）；帖子落咗架就係 null
  function sellerOf(r) {
    const post = info(r.g)?.posts.find((l) => l.id === r.l && l.type === 'sell');
    const it = post && (post.items?.length ? post.items : [{ c: post.card, q: post.qty, p: post.price }]).find((x) => x.c === r.c);
    return it ? { post, p: it.p, max: it.q } : null;
  }
  // 揀某個賣家嘅卡：如果購物車已經有同一張「未揀賣家」嘅卡，就將嗰啲張數轉過去
  function pickSeller(lid, ids) {
    const l = slLoad();
    for (const c of ids) {
      const s = sellerOf({ g: GAME_ID, c, l: lid });
      if (!s || l.some((r) => r.c === c && r.l === lid)) continue;
      const g = l.find((r) => r.g === GAME_ID && r.c === c && !r.l), q = Math.min(s.max, g ? g.q : 1);
      if (g) g.q -= q;
      l.push({ g: GAME_ID, c, q, p: null, l: lid });
    }
    slSave(l.filter((r) => r.q > 0));
  }
  function markPicked() {
    const has = new Set(slLoad().map(slKey));
    document.querySelectorAll('[data-pick]').forEach((b) => {
      const on = b.dataset.pick.split(',').every((c) => has.has(slKey({ g: GAME_ID, c, l: b.dataset.lid })));
      const t = on ? T('✓ 已喺購物車') : T(b.dataset.pick.includes(',') ? '全部加入購物車' : '加入購物車'), small = b.closest('.mkRows');
      b.disabled = on; b.innerHTML = small ? ico(on ? 'checkmark' : 'cart-outline') : (on ? '' : ico('cart-outline')) + t; b.setAttribute('aria-label', t);
    });
  }
  const pickBtn = (l, ids) => (l.type === 'sell' && !isMine(l.id) ? `<button type="button" class="pickBtn" data-lid="${esc(l.id)}" data-pick="${esc(ids.join(','))}"></button>` : '');
  // 手機冇右邊欄，要講聲去邊度結算
  const cartMsg = (n) => toast(T(!PHONE.matches ? '已放入購物車（{n} 款）' : '已放入購物車（{n} 款），去「交易 → 購物車」結算', { n }));
  const addCart = (id) => cartMsg(slAdd(id));
  // 賣家名／已落架／有幾多個賣家可以揀
  function sellerLine(r) {
    if (r.l) {
      const s = sellerOf(r);
      if (!s && !info(r.g)?.ok) return '';
      return s ? `<span class="who">${T('賣家：{s}', { s: esc(s.post.nickname || T('匿名')) })}</span>` : `<span class="who gone">${T('賣家已落架')}</span>`;
    }
    const n = (info(r.g)?.posts || []).filter((l) => l.type === 'sell' && !l.mine && !isMine(l.id) && (l.items?.length ? l.items.some((it) => it.c === r.c) : l.card === r.c)).length;
    return n ? `<a class="who" href="/${esc(r.g)}/#card=${esc(encodeURIComponent(r.c))}"${r.g === GAME_ID ? ` data-seller-of="${esc(r.c)}"` : ''}>${T('揀賣家（{n} 個放售）', { n })}</a>` : '';
  }
  const priceOf = (r) => (r.l ? sellerOf(r)?.p : r.p ?? info(r.g)?.best(r.c)?.price);
  const cartSum = (l) => l.reduce((a, r) => a + (priceOf(r) || 0) * r.q, 0);
  const cartCount = (l) => l.reduce((a, r) => a + r.q, 0);
  function slSummary(l) {
    $('#slBar').hidden = !l.length;
    $('#slSummary').innerHTML = `<span>${T('共 {k} 款、{n} 張', { k: l.length, n: cartCount(l) })}</span><b>${money(cartSum(l))}</b>`;
  }
  function renderSL() {
    const l = slLoad();
    new Set(l.map((r) => r.g)).forEach((g) => { if (!info(g)) loading[g] ||= loadOther(g); });
    $('#slN').textContent = l.length; $('#meCartN').textContent = l.length || '';
    $('#slClear').disabled = !l.length;
    $('#slEmpty').hidden = !!l.length;
    $('#slRows').innerHTML = l.map((r) => {
      const c = cardOf(r), b = info(r.g)?.best(r.c), s = r.l && sellerOf(r), k = esc(slKey(r));
      return `<li class="slRow" data-k="${k}">
        <img src="${esc(imgOf(r))}" alt="" ${openAttr(r)}>
        <div class="n"><span class="num">${gameTag(r)}${esc(c?.number || r.c)} ${c ? rarTag(c.rarity) : ''}</span><b data-noi18n>${esc(nameOf(r))}</b>${sellerLine(r)}
          <div class="ed"><span class="qty"><button type="button" data-cart-q="-1" data-min="1" data-k="${k}" aria-label="${T('減一張')}">−</button><input type="number" class="slQ" min="1" max="${s ? s.max : 99}" value="${r.q}" aria-label="${T('數量')}"><button type="button" data-cart-q="1" data-k="${k}" aria-label="${T('加一張')}">＋</button></span>
            ${r.l ? `<b class="p">${s?.p ? money(s.p) : '—'}</b>` : `<input type="number" class="slP" min="1" max="100000" step="0.5" value="${r.p ?? ''}" placeholder="${b ? T('參考 {p}', { p: b.price }) : 'HK$'}" aria-label="${T('你的單價')} HK$">`}</div></div>
        <button type="button" class="ghost" data-sl-del="${k}" title="${T('移除')}" aria-label="${T('移除')}">${ico('trash-outline')}</button></li>`;
    }).join('');
    slSummary(l);
    renderCart(l);
    markPicked();
  }
  // 比價頁右邊嘅購物車欄（電腦版）
  function renderCart(l) {
    $('#cartTotal').textContent = T('{n} 張 · {m}', { n: cartCount(l), m: money(cartSum(l)) });
    $('#cartList').innerHTML = l.map((r) => {
      const c = cardOf(r), p = priceOf(r), k = esc(slKey(r));
      return `<li><img src="${esc(imgOf(r))}" alt="" ${openAttr(r)}>
        <div class="n"><span>${gameTag(r)}${esc(c?.number || r.c)} ${c ? rarTag(c.rarity) : ''}</span><span class="nm" title="${esc(nameOf(r))}">${esc(nameOf(r))}</span>${sellerLine(r)}<b>${p ? money(p * r.q) : T('暫無報價')}</b></div>
        <div class="q"><button type="button" data-cart-q="-1" data-k="${k}" aria-label="${T('減一張')}">−</button><span>${r.q}</span><button type="button" data-cart-q="1" data-k="${k}" aria-label="${T('加一張')}">＋</button></div>
        <button type="button" class="ghost" data-sl-del="${k}" title="${T('移除')}" aria-label="${T('移除')}">✕</button></li>`;
    }).join('') || `<li class="hint">${T('撳卡圖上面嘅購物車掣，將卡放入嚟')}</li>`;
    document.querySelectorAll('[data-cart-out]').forEach((b) => { b.disabled = !l.length; });
    document.querySelectorAll('[data-cart-sell]').forEach((b) => { b.disabled = !plain(l).length; });
  }
  let typing = false;
  function slFromInputs() {
    const l = slLoad();
    document.querySelectorAll('#slRows li').forEach((tr) => {
      const r = l.find((x) => slKey(x) === tr.dataset.k), p = tr.querySelector('.slP');
      if (!r) return;
      r.q = Math.min(Number(tr.querySelector('.slQ').max), Math.max(1, Math.round(Number(tr.querySelector('.slQ').value)) || 1));
      if (p) r.p = p.value ? Number(p.value) : null;
    });
    typing = true; slSave(l); typing = false;
    renderCart(l);
    slSummary(l);
  }

  // ---------- 結算：按賣家分開，逐個聯絡；未揀賣家嘅卡按遊戲放帖（一個帖只可以屬於一隻遊戲）----------
  let groups = [], outMode = 'want';
  const ownGame = (l) => plain(l).every((r) => r.g === GAME_ID);
  function checkout() {
    const l = slLoad();
    if (!l.length) return toast(T('購物車未有卡'));
    if (l.some((r) => r.l && !info(r.g)?.ok)) return toast(T('交易區未載入到，請重新整理再試'));
    if (plain(l).length === l.length && ownGame(l)) return openBulk('want', 'list');
    openOut('want');
  }
  function sellCart() { return ownGame(slLoad()) ? openBulk('sell', 'list') : openOut('sell'); }
  function openOut(mode) {
    outMode = mode;
    $('#outTitle').textContent = T(mode === 'sell' ? '放售' : '結算');
    $('#outHint').textContent = T(mode === 'sell' ? '一個帖只可以放一隻遊戲嘅卡，請逐隻遊戲放。' : '逐個賣家聯絡，確認有貨同交收方式。本站唔會代收錢，賣家要收到你嘅訊息先知。');
    renderCheckout();
    $('#outDlg').showModal();
  }
  function renderCheckout() {
    const l = slLoad(), by = new Map(), rest = plain(l), sell = outMode === 'sell';
    const gone = sell ? [] : l.filter((r) => r.l && !sellerOf(r));
    if (!sell) l.filter((r) => r.l && sellerOf(r)).forEach((r) => {
      const { post } = sellerOf(r), k = post.seller || post.id;
      if (!by.has(k)) by.set(k, { post, rows: [] });
      by.get(k).rows.push(r);
    });
    groups = [...by.values()];
    const ver = (r) => verOf(r.g, sellerOf(r).post.lang), num = (r) => cardOf(r)?.number || r.c, rar = (r) => cardOf(r)?.rarity || '';
    const line = (r) => { const p = priceOf(r); return `<li><span>${r.q}× ${esc(num(r))} ${rarTag(rar(r))} ${esc(nameOf(r))} <span class="tag">${esc(gameTitle(r.g))}</span>${r.l && sellerOf(r) ? ` <span class="tag">${ver(r)}</span>` : ''}</span><b>${p ? money(p * r.q) : T('暫無報價')}</b></li>`; };
    groups.forEach((g) => {
      g.text = [T('你好，我喺「TCG單卡格價網」見到你放售，想買：'),
        ...g.rows.map((r) => { const p = priceOf(r); return `${r.q}× ${gameTitle(r.g)} ${num(r)} ${rar(r)} ${nameOf(r)}（${ver(r)}）${p ? ' ' + money(p * r.q) : ''}`; }),
        T('合共 {m}', { m: money(cartSum(g.rows)) }), T('請問仲有冇貨？點樣交收？')].join('\n');
    });
    $('#outBody').innerHTML = groups.map((g, i) => {
      const { post } = g;
      let link = contactLink(post.contactType, post.contact);
      if (link?.startsWith('https://wa.me/')) link = link.split('?')[0] + '?text=' + encodeURIComponent(g.text);
      return `<section class="outGrp"><h4><span>${T('賣家：{s}', { s: esc(post.nickname || T('匿名')) })}${post.area ? ` <small>📍${esc(post.area)}</small>` : ''}</span><b>${money(cartSum(g.rows))}</b></h4>
        <ul>${g.rows.map(line).join('')}</ul>
        ${link || post.contactType === 'dm' || !post.contact ? '' : `<p class="hint">${CONTACT[post.contactType]}：${esc(post.contact)}</p>`}
        <div class="mkActions">${post.seller ? `<button type="button" class="btn primary" data-out-dm="${i}">${T('私訊賣家')}</button>` : ''}${link ? `<a class="btn${post.seller ? '' : ' primary'}" href="${esc(link)}" target="_blank" rel="noopener nofollow">${T('聯絡 {c}', { c: CONTACT[post.contactType] })}</a>` : ''}
          ${revealBtn(post)}<button type="button" data-out-copy="${i}">${T('複製訊息')}</button><button type="button" class="ghost" data-out-done="${i}">${T('已聯絡，移出購物車')}</button></div></section>`;
    }).join('')
      + (gone.length ? `<section class="outGrp"><h4>${T('賣家已落架')}</h4><ul>${gone.map(line).join('')}</ul></section>` : '')
      + [...new Set(rest.map((r) => r.g))].map((g) => {
        const rows = rest.filter((r) => r.g === g);
        return `<section class="outGrp"><h4><span>${sell ? esc(gameTitle(g)) : `${T('未揀賣家')} <small>${esc(gameTitle(g))}</small>`}</span><b>${money(cartSum(rows))}</b></h4><ul>${rows.map(line).join('')}</ul><div class="mkActions"><button type="button" class="primary" data-out-post="${esc(g)}">${T(sell ? '放售' : '放帖徵求')}</button></div></section>`;
      }).join('');
    $('#outTotal').innerHTML = T('合共 {m}', { m: `<b>${money(cartSum([...groups.flatMap((g) => g.rows), ...rest]))}</b>` });
  }

  async function refresh() {
    try { [all] = await Promise.all([db.list(), Deals.loadRep(), Me.loadStats()]); loaded = true; } catch (e) { loaded = false; console.warn('market:', e.message); toast(T('交易區暫時載入唔到，請過一陣再試')); all = []; }
    syncOffers();
    render();
    renderDeckAll();
  }

  // ---------- post form ----------
  // 雲端交易區放帖要登入（示範模式唔使）
  const needLogin = () => { if (CLOUD && !Auth.user()) { Auth.open(T('放帖要先登入。登入之後喺任何裝置都可以改價同落架。')); return true; } return false; };
  // pre：{ lang, qty }，由我的卡冊撳放售會帶埋語言同張數
  function openPost(cardId, type = 'sell', pre = {}) {
    if (needLogin()) return;
    const f = $('#postForm');
    f.reset();
    $('#pfType').value = type; clearPicked('pf');
    $('#pfCard').value = cardId ? `${cardId} ${name(S.byId.get(cardId))}` : '';
    $('#pfSet').value = '';
    syncPick();
    $('#pfLang').value = pre.lang || S.lang;
    $('#pfQty').value = Math.min(99, pre.qty || 1);
    fillContact('#pf');
    typeChanged(); $('#pickBox').classList.remove('open');
    $('#postDlg').showModal(); $('#postDlg').scrollTop = 0;
  }
  // 放帖揀卡：遊戲 → 系列 → 卡；同搜尋欄互相跟住變
  const optLabel = (c) => {
    const v = /_([pr])(\d+)$/.exec(c.id), sp = UI === 'en' ? ' ' : '';
    return [c.number, c.rarity, v ? T(v[1] === 'p' ? '異畫' : '再版') + sp + v[2] : c.variant > 1 ? T('版本') + sp + c.variant : '', name(c)].filter(Boolean).join(' ');
  };
  function fillSel(id = '') {
    const set = $('#pfSet').value;
    $('#pfSel').innerHTML = `<option value="">${T(set ? '揀卡' : '先揀系列')}</option>` + S.cards.filter((c) => c.set === set).map((c) => `<option value="${esc(c.id)}">${esc(optLabel(c))}</option>`).join('');
    $('#pfSel').disabled = !set;
    $('#pfSel').value = id;
    const c = S.byId.get(id), b = c && best(id);
    $('#pfItem').hidden = !c; scanEntry(); $('#pfPick span').textContent = T(c ? '換第二張卡' : '揀卡牌');
    if (c) { $('#pfImg').src = img(c); $('#pfNum').innerHTML = `${esc(c.number)} ${rarTag(c.rarity)}`; $('#pfName').textContent = name(c); $('#pfPrice').placeholder = b ? T('參考 {p}', { p: b.price }) : 'HK$'; $('#pickBox').classList.remove('open'); }
  }
  const scanEntry = () => { $('#pfScanBox').hidden = !$('#pfItem').hidden || $('#pfType').value === 'want'; };
  function syncPick() {
    const c = S.byId.get(resolveId($('#pfCard').value.trim().split(/\s+/)[0]));
    if (c) $('#pfSet').value = c.set;
    fillSel(c?.id);
  }
  function typeChanged() {
    const want = $('#pfType').value === 'want';
    document.querySelectorAll('[data-pf-type]').forEach((b) => b.classList.toggle('on', b.dataset.pfType === $('#pfType').value));
    $('#pfPrice').setAttribute('aria-label', T(want ? '預算 HK$（可留空）' : '售價 HK$'));
    $('#pfCondWrap').hidden = want; scanEntry();
    condChanged('pf');
    showSuggest();
  }
  // ---------- 放售建議價：卡舖最低價同其他玩家最低價，揀平嗰個；有大細邊再減一成，美品同入簿品唔減 ----------
  const COND_RATE = { offcenter: 0.9, near: 0.9, played: 0.7 };
  function suggest(id, lang, cond) {
    const q = Own.quote(GAME_ID, id, lang), shop = q?.p;
    const ps = all.filter((l) => l.type === 'sell' && l.lang === lang && !isMine(l.id)).flatMap(itemsOf).filter((it) => it.c === id && it.p && !(shop && it.p < shop / 2)).map((it) => it.p); // 平過卡舖一半：當佢亂開價
    const player = ps.length ? Math.min(...ps) : null;
    if (!shop && !player) return null;
    const p = Math.min(shop || Infinity, player || Infinity) * (COND_RATE[cond] || 1);
    return { p: Math.max(1, p >= 20 ? Math.round(p) : Math.round(p * 2) / 2), shop, player, os: q?.os };
  }
  const whyOf = (s, id, lang, cond) => { const buy = Own.buys(GAME_ID, id, lang)[0]; return [s.shop && T(s.os ? '海外參考價 {p}' : '卡舖最低 {p}', { p: 'HK$' + s.shop }), s.player && T('其他玩家最低 {p}', { p: 'HK$' + s.player }), buy && T(buy.p > s.p && (!cond || cond === 'mint') ? '卡舖收 {p}，高過建議價，可以考慮直接賣俾卡舖' : '卡舖收 {p}', { p: 'HK$' + buy.p }), COND_RATE[cond] && T('{c}減 {n}%', { c: COND[cond], n: Math.round((1 - COND_RATE[cond]) * 100) })].filter(Boolean).join(' · '); };
  // 出售要揀卡況；美品、有大細邊要放相。回傳仲欠啲咩，齊晒就係空字串
  const condMissing = (p) => {
    const v = $(`#${p}Cond`).value;
    return !v ? T('出售請揀卡況') : NEED_PHOTO.includes(v) && !picked[p].length ? T('「{c}」一定要放相，請加最少一張卡牌相片', { c: COND[v] }) : '';
  };
  function condChanged(p) {
    const need = $(`#${p}Type`).value === 'sell' && NEED_PHOTO.includes($(`#${p}Cond`).value);
    if (p === 'bf' && $('#bulkForm').classList.contains('scan')) $('#bfPhotoLabel').textContent = T(bulkEach() ? '卡牌相片：由你張相剪出嚟，每個帖用返自己嗰張' : '卡牌相片：由你張相剪出嚟，淨係得啲卡');
    else $(`#${p}PhotoLabel`).textContent = T(need ? '卡牌相片（一定要放，最多 4 張）' : '卡牌相片（可留空，最多 4 張）');
  }
  function showSuggest() {
    const id = resolveId($('#pfCard').value.trim().split(/\s+/)[0]), cond = $('#pfCond').value;
    const s = $('#pfType').value === 'sell' && id && suggest(id, $('#pfLang').value, cond), el = $('#pfSuggest');
    el.hidden = !s;
    if (!s) return;
    el.value = s.p; el.innerHTML = `<b>${T('建議 {p}，撳一下填入', { p: 'HK$' + s.p })}</b><small>${whyOf(s, id, $('#pfLang').value, cond)}</small>`;
  }
  async function submitPost(e) {
    e.preventDefault();
    const card = $('#pfCard').value.trim().split(/\s+/)[0];
    const id = resolveId(card);
    if (!id) return oops(T('放唔到帖'), T('請由清單揀選卡牌'));
    if ($('#pfType').value === 'sell' && !$('#pfPrice').value) return oops(T('放唔到帖'), T('請填售價'));
    const l = {
      type: $('#pfType').value, card: id, lang: $('#pfLang').value,
      price: $('#pfPrice').value ? Number($('#pfPrice').value) : null, qty: Number($('#pfQty').value) || 1,
      condition: $('#pfType').value === 'sell' ? $('#pfCond').value : null, area: $('#pfArea').value.trim() || null,
      contactType: $('#pfContactType').value, contact: contactOf('#pf'),
      nickname: $('#pfNick').value.trim() || null, note: $('#pfNote').value.trim() || null,
    };
    const miss = l.type === 'sell' && condMissing('pf');
    if (miss) return oops(T('放唔到帖'), miss);
    if (l.contact.length < 2) return oops(T('放唔到帖'), T('請填寫聯絡方法'));
    localStorage.setItem('hr_contact', JSON.stringify({ type: l.contactType, contact: l.contact, nickname: l.nickname, area: l.area, cond: l.condition || undefined }));
    const btn = $('#pfSubmit'); btn.disabled = true;
    try {
      l.photos = await uploadPicked('pf');
      await db.create(l);
      clearPicked('pf');
      $('#postDlg').close();
      toast(T('已放帖！可以喺「我的帖子」修改或落架'));
      await refresh();
      renderGrid(false);
    } catch (err) { oops(T('放唔到帖'), err); }
    finally { btn.disabled = false; }
  }

  // ---------- 由牌組一鍵放帖 ----------
  // 次序：上次放帖用嘅 → 會員資料
  function fillContact(prefix) {
    const saved = JSON.parse(localStorage.getItem('hr_contact') || '{}'), me = Settings.info();
    $(prefix + 'ContactType').value = saved.type || (CLOUD ? 'dm' : 'whatsapp');
    $(prefix + 'Contact').value = saved.type === 'dm' ? '' : saved.contact || '';
    $(prefix + 'Nick').value = saved.nickname || me.nickname || '';
    $(prefix + 'Area').value = saved.area || me.area || '';
    contactType(prefix);
  }
  // 只用站內私訊就唔使填聯絡資料；揀 WhatsApp 而未填，就用會員資料嘅手機號碼
  function contactType(prefix) {
    const t = $(prefix + 'ContactType').value, c = $(prefix + 'Contact');
    c.closest('label').hidden = t === 'dm'; c.required = t !== 'dm';
    if (t === 'whatsapp' && !c.value) c.value = Settings.info().phone || '';
  }
  const contactOf = (prefix) => ($(prefix + 'ContactType').value === 'dm' ? 'dm' : $(prefix + 'Contact').value.trim());
  let bulkFrom = 'deck';
  // from = 'set'：齊卡進度嗰邊欠嘅卡（ids）；'scan'：影相認到嘅卡（ids = [{ c, l, q, src }]），未登入都睇到結果，放嗰陣先要登入
  function openBulk(type, from = 'deck', ids = []) {
    const sc = from === 'scan';
    if (!sc && needLogin()) return;
    const rows = sc ? ids.map((r) => ({ ...r, c: S.byId.get(r.c), q: Math.min(99, r.q), b: best(r.c) })) : from === 'set' ? ids.map((id) => ({ c: S.byId.get(id), q: 1, b: best(id) })) : from === 'list'
      ? plain(slLoad()).filter((r) => r.g === GAME_ID).map((r) => ({ c: S.byId.get(r.c), q: r.q, b: best(r.c), custom: r.p != null, p: r.p }))
      : deckRows();
    if (!rows.length) return toast(T(from === 'list' ? '購物車未有卡' : '牌組未有卡牌'));
    bulkFrom = from;
    $('#bulkForm').reset(); $('#bulkForm').classList.toggle('scan', sc); $('#bulkForm').classList.remove('more');
    $('#bfType').value = type;
    if (sc) $('#bfHint').after($('#bfAreaWrap')); else $('#bfNickWrap').before($('#bfAreaWrap')); // 影相放售要填嘅就係價錢同地區，擺最頂
    $('#bfHint').textContent = T(sc ? '寫低喺邊度交收，改好價錢，就放得。唔放嘅卡可以撳 × 移走。' : '剔走已經有嘅卡、改數量同價錢，所有卡會合併成一個帖。');
    $('#bfTitle').textContent = T(sc ? '影相放售' : from === 'set' ? '齊卡：一次過徵求欠嘅卡' : from === 'list' ? (type === 'sell' ? '購物車：一次過放售' : '購物車：一次過放帖徵求') : type === 'sell' ? '由牌組一鍵出售' : '由牌組一鍵徵求');
    document.querySelector(`[name=bfSplit][value=${type === 'sell' && !(sc && rows.length > 10) ? 'each' : 'one'}]`).checked = true;
    $('#bfLang').value = S.lang;
    $('#bfCondWrap').hidden = type !== 'sell'; $('#bfSuggest').hidden = type !== 'sell' || sc;
    $('#bfPriceHead').textContent = T(type === 'sell' ? '售價' : '預算');
    $('#bfRows').innerHTML = rows.map((r) => {
      const ref = sc ? 'HK$' : r.b ? T('參考 {p}', { p: r.b.price }) : '';
      return `<tr data-c="${esc(r.c.id)}"${sc ? ` data-l="${esc(r.l)}"` : ''}>
        <td><input type="checkbox" class="bfOn" checked${sc ? ' hidden' : ''}>${sc ? `<button type="button" class="ghost" data-bf-del aria-label="${T('移除')}">${ico('close')}</button>` : ''}</td>
        <td><img src="${esc(r.l === 'zh' && r.c.imageUrlZh ? HR_IMG(r.c.imageUrlZh) : img(r.c))}" alt=""></td>
        <td>${esc(r.c.number)} ${rarTag(r.c.rarity)}${sc ? ` <span class="tag">${LANG_LABEL[r.l]}</span>` : ''}<br><span class="hint">${esc(name(r.c))}</span></td>
        <td>${sc ? `<span class="qty"><button type="button" data-bf-q="-1" aria-label="${T('減一張')}">−</button>` : ''}<input type="number" class="bfQ" min="1" max="99" value="${r.q}" aria-label="${T('數量')}">${sc ? `<button type="button" data-bf-q="1" aria-label="${T('加一張')}">＋</button></span>` : ''}</td>
        <td><input type="number" class="bfP" min="1" max="100000" step="0.5" value="${r.custom ? r.p : ''}" placeholder="${ref || (type === 'want' ? T('可議') : '')}"></td>${sc ? '<td class="why"></td>' : ''}</tr>`;
    }).join('');
    fillContact('#bf');
    if (sc) { $('#bfCond').value = JSON.parse(localStorage.getItem('hr_contact') || '{}').cond || 'binder'; autoPrice(); }
    clearPicked('bf');
    condChanged('bf');
    bulkSummary();
    $('#bulkDlg').showModal(); $('#bulkDlg').scrollTop = 0;
    cutting = sc ? cutPhotos(rows) : null;
  }
  // 影相放售：建議價自動填好，轉卡況會重新計；用戶改過嘅唔郁
  function autoPrice() {
    const cond = $('#bfCond').value;
    document.querySelectorAll('#bfRows tr[data-l]').forEach((tr) => {
      const { c, l } = tr.dataset, i = tr.querySelector('.bfP'), s = suggest(c, l, cond);
      if (i.value === (i.dataset.auto || '')) i.value = i.dataset.auto = s ? s.p : '';
      const y = tr.querySelector('.why'); y.dataset.p = s ? s.p : '';
      y.innerHTML = s ? `<b></b><small>${whyOf(s, c, l, cond)}</small>` : `<small>${T('暫時未有參考價，請自己填')}</small>`;
    });
  }
  // 由原相剪返每張卡出嚟做帖子相片
  let cutting = null, cutRun = 0;
  async function cutPhotos(rows) {
    const run = ++cutRun, ks = rows.map((r) => ({ ...r, k: `${r.c.id}|${r.l}` })); let whole = 0;
    $('#bfPhotoWait').hidden = false;
    try {
      for await (const [r, cv] of Scan.cuts(ks)) {
        if (!r && ++whole > PHOTO_MAX) continue;
        const blob = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.92));
        if (run !== cutRun || !$('#bulkDlg').open) return;
        picked.bf.push({ blob, url: URL.createObjectURL(blob), k: r ? r.k : '*' }); renderPicked('bf');
      }
    } catch (e) { console.warn('cut:', e.message); toast(T('有啲相剪唔到，可以自己加相')); }
    finally { if (run === cutRun) $('#bfPhotoWait').hidden = true; }
  }
  function bulkItems() {
    return [...document.querySelectorAll('#bfRows tr')].filter((tr) => tr.querySelector('.bfOn').checked).map((tr) => ({
      tr, c: tr.dataset.c, l: tr.dataset.l, k: `${tr.dataset.c}|${tr.dataset.l}`,
      q: Math.min(99, Math.max(1, Number(tr.querySelector('.bfQ').value) || 1)),
      p: tr.querySelector('.bfP').value ? Number(tr.querySelector('.bfP').value) : null,
    }));
  }
  const bulkEach = () => bulkItems().length < 2 || document.querySelector('[name=bfSplit]:checked').value === 'each';
  function bulkSummary() {
    const its = bulkItems(), sc = $('#bulkForm').classList.contains('scan');
    if (sc) document.querySelectorAll('#bfRows .why b').forEach((b) => { const { p } = b.parentElement.dataset; b.textContent = T(b.closest('tr').querySelector('.bfP').value === p ? '建議 {p}（已填）' : '建議 {p}，撳一下填入', { p: 'HK$' + p }); });
    const total = its.reduce((a, it) => a + (it.p || 0) * it.q, 0);
    $('#bfSummary').textContent = T(sc ? '共 {k} 款、{n} 張' : '已揀 {k} 款、共 {n} 張', { k: its.length, n: its.reduce((a, it) => a + it.q, 0) }) + (total ? T('，合共 {m}', { m: money(total) }) : '');
  }
  // ---------- 匯出圖片：將表格入面嘅卡、價錢、卡況、交收、備註砌做一張圖，放去其他地方用（App：mobile/src/postpic.js 一致）。唔會印聯絡資料 ----------
  const hkd = (n) => Cur.fmt(n, 'HKD');
  function picData(p) { // pf = 一張卡嘅表格，bf = 一次過放
    const v = (k) => $(`#${p}${k}`).value.trim(), id = p === 'pf' && resolveId(v('Card').split(/\s+/)[0]), type = v('Type');
    const rows = p === 'bf' ? bulkItems() : id ? [{ c: id, q: Number(v('Qty')) || 1, p: Number(v('Price')) || null }] : [];
    return { type, rows: rows.map((r) => ({ ...r, l: r.l || v('Lang'), c: S.byId.get(r.c) })), cond: type === 'sell' && COND[v('Cond')], area: v('Area'), note: v('Note').replace(/\s+/g, ' '), nick: v('Nick') };
  }
  async function drawPost({ type, rows, cond, area, note, nick }) {
    const W = 1080, P = 36, G = 18, n = rows.length, cols = n < 4 ? n : n === 4 ? 2 : n < 10 ? 3 : n < 17 ? 4 : n < 31 ? 5 : 6;
    const cw = Math.min(480, (W - P * 2 - G * (cols - 1)) / cols), ch = cw * 1.4, ps = Math.max(24, Math.min(40, cw / 8)), ts = Math.max(15, Math.min(24, cw / 14)), rh = ch + ps + ts * 3.2 + 30, x0 = (W - cols * cw - G * (cols - 1)) / 2;
    const ims = await Promise.all(rows.map(({ c, l }) => { const u = (l === 'zh' && c.imageUrlZh) || c.imageUrl; return u ? loadImg(HR_IMG(u)) : null; }));
    const cv = document.createElement('canvas'), g = cv.getContext('2d'), langs = [...new Set(rows.map((r) => r.l))], total = rows.every((r) => r.p) ? rows.reduce((a, r) => a + r.p * r.q, 0) : 0;
    const put = (t, x, y, s, c, b, max) => { do g.font = `${b ? 'bold ' : ''}${s}px ${FONT}`; while (max && g.measureText(t).width > max && --s > 13); g.fillStyle = c; max ? fitText(g, t, x, y, max) : g.fillText(t, x, y); };
    const lines = (t) => { g.font = `28px ${FONT}`; const o = ['']; for (const k of t) { if (g.measureText(o.at(-1) + k).width > W - P * 2 - 210) o.push(''); o[o.length - 1] += k; } return o; };
    const info = [[T('卡況'), cond], [T('交收'), area], [T('備註'), note]].filter((x) => x[1]).map(([k, t]) => [k, lines(t)]);
    const top = 180, end = top + Math.ceil(n / cols) * rh, box = info.length && info.reduce((a, x) => a + x[1].length * 40, 0) + 34;
    cv.width = W; cv.height = Math.round(end + box + 104);
    g.fillStyle = '#0f1117'; g.fillRect(0, 0, W, cv.height);
    const gr = g.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, '#b31217'); gr.addColorStop(1, '#e23636'); g.fillStyle = gr; g.fillRect(0, 0, W, 144); g.fillStyle = '#f5c518'; g.fillRect(0, 144, W, 6);
    put(GAME.logo, P, 46, 24, '#fff', 1); put(T(type === 'sell' ? '放售卡牌' : '徵求卡牌'), P, 112, 54, '#fff', 1);
    g.textAlign = 'right'; put(T('{k} 款 · {n} 張', { k: n, n: rows.reduce((a, r) => a + r.q, 0) }), W - P, 62, 32, '#fff', 1);
    put([langs.length < 2 && Object.keys(GAME.langs).length > 1 && LANG_LABEL[langs[0]], n > 1 && total && T('合共 {m}', { m: hkd(total) })].filter(Boolean).join(' · '), W - P, 108, 28, '#fff'); g.textAlign = 'left';
    rows.forEach((r, i) => {
      const x = x0 + (i % cols) * (cw + G), y = top + Math.floor(i / cols) * rh, rar = r.c.rarity || '';
      if (ims[i]) g.drawImage(ims[i], x, y, cw, ch); else { g.fillStyle = '#20242f'; g.fillRect(x, y, cw, ch); put(r.c.number || '', x + 10, y + 30, ts, '#8b93a7', 0, cw - 20); }
      if (r.q > 1) { g.fillStyle = '#e23636'; roundRect(g, x + cw - 72, y + ch - 50, 64, 42, 21); g.fill(); g.textAlign = 'center'; put('×' + r.q, x + cw - 40, y + ch - 20, 26, '#fff', 1); g.textAlign = 'left'; }
      let ty = y + ch + ps + 4; put(!r.p ? T(type === 'sell' ? '未定價' : '可議') : r.q > 1 ? T('{p} / 張', { p: hkd(r.p) }) : hkd(r.p), x, ty, ps, '#f5c518', 1, cw);
      ty += ts * 1.6; g.font = `bold 14px ${FONT}`; const rw = rar ? g.measureText(rar).width + 20 : 0; put(r.c.number || r.c.id, x, ty, ts, '#8b93a7', 0, cw - rw); rarBadge(g, rar, x + Math.min(g.measureText(r.c.number || r.c.id).width, cw - rw) + 8, ty - 17);
      put((langs.length > 1 ? LANG_LABEL[r.l] + ' · ' : '') + name(r.c), x, ty + ts * 1.6, ts, '#e8eaf0', 1, cw);
    });
    if (box) { g.fillStyle = '#181b24'; roundRect(g, P, end, W - P * 2, box, 14); g.fill(); let y = end + 46; for (const [k, l] of info) { put(k, P + 24, y, 26, '#8b93a7', 0, 150); for (const t of l) { put(t, P + 186, y, 28, '#e8eaf0'); y += 40; } } }
    const no = Settings.info().no; put([nick, no && T('會員 {n}', { n: 'M' + no }), new Date().toLocaleDateString(UI === 'en' ? 'en-GB' : 'zh-HK')].filter(Boolean).join(' · '), P, cv.height - 60, 24, '#8b93a7');
    put(`${T('TCG單卡格價網')} · ${location.host}`, P, cv.height - 26, 24, '#8b93a7');
    return new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.92));
  }
  let picFile = null; const picShare = () => matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [picFile] }); // 手機開分享選單（可以儲存入相簿），電腦就下載
  async function exportPic(b) {
    const d = picData(b.dataset.pic); if (!d.rows.length) return toast(T(b.dataset.pic === 'pf' ? '請由清單揀選卡牌' : '請至少揀一張卡'));
    b.disabled = true; toast(T('正在生成圖片…'));
    try {
      picFile = new File([await drawPost(d)], `${GAME_ID}-${d.type}.jpg`, { type: 'image/jpeg' });
      URL.revokeObjectURL($('#picImg').src); $('#picImg').src = URL.createObjectURL(picFile); $('#picGo').textContent = T(picShare() ? '分享或者儲存' : '下載圖片'); $('#picDlg').showModal();
    } catch (e) { oops(T('出唔到圖，請再試'), e); } finally { b.disabled = false; }
  }
  async function submitBulk(e) {
    e.preventDefault();
    const type = $('#bfType').value;
    const items = bulkItems();
    if (!items.length) return oops(T('放唔到帖'), T('請至少揀一張卡'));
    if (items.length > 60) return oops(T('放唔到帖'), T('一個帖最多 60 款卡'));
    if (type === 'sell' && items.some((it) => !it.p)) return oops(T('放唔到帖'), T('出售請為每張已揀嘅卡填售價'));
    const btn = $('#bfSubmit');
    if (cutting) { btn.disabled = true; btn.textContent = T('準備緊相片…'); await cutting; btn.disabled = false; btn.textContent = T('放帖'); if (!$('#bulkDlg').open) return; }
    const miss = type === 'sell' && condMissing('bf');
    if (miss) return oops(T('放唔到帖'), miss);
    const contact = contactOf('#bf');
    if (contact.length < 2) return oops(T('放唔到帖'), T('請填寫聯絡方法'));
    const each = bulkEach(), lang = $('#bfLang').value;
    if (each && items.length > 10) return oops(T('放唔到帖'), T('逐張分開放帖一次最多 10 款，請揀「合併做一個帖」或者分批放'));
    // 分開 = 每款一個帖；合併 = 一個帖（影相放售認到中英文都有，就每個語言一個）
    const by = new Map(); items.forEach((it) => { const k = each ? it.k : it.l || lang; by.set(k, [...(by.get(k) || []), it]); });
    const posts = [...by.values()], photosOf = (its) => [...picked.bf.filter((x) => x.k && x.k === (each ? its[0].k : '*')), ...picked.bf.filter((x) => !x.k)].slice(0, PHOTO_MAX);
    if (needLogin()) return;
    const cond = type === 'sell' ? $('#bfCond').value : null, l = {
      type, condition: cond,
      area: $('#bfArea').value.trim() || null, contactType: $('#bfContactType').value, contact,
      nickname: $('#bfNick').value.trim() || null, note: $('#bfNote').value.trim() || null,
    };
    localStorage.setItem('hr_contact', JSON.stringify({ type: l.contactType, contact, nickname: l.nickname, area: l.area, cond: cond || undefined }));
    btn.disabled = true; let n = 0;
    try {
      for (const its of posts) {
        const pics = photosOf(its), photos = [], one = its.length === 1;
        if (NEED_PHOTO.includes(cond) && !pics.length) throw new Error(T('「{c}」一定要放相，請加最少一張卡牌相片', { c: COND[cond] }));
        if (posts.length > 1) btn.textContent = T('放緊 {i}／{n}…', { i: n + 1, n: posts.length });
        for (const x of pics) photos.push(x.name ||= await uploadOne(x.k ? await shrink(x.blob) : x.blob)); // 傳咗嘅記低名：幾個帖共用，或者失敗再撳，都唔使傳多次
        await db.create({
          ...l, scan: bulkFrom === 'scan', lang: its[0].l || lang, card: its[0].c, qty: Math.min(99, its.reduce((a, it) => a + it.q, 0)),
          price: one ? its[0].p : null, items: one ? null : its.map(({ c, q, p }) => ({ c, q, p })), photos: photos.length ? photos : null,
        });
        // 放咗嘅即刻剔走：中途斷網再撳，唔會放多次
        n++; its.forEach((it) => it.tr.remove());
        if (bulkFrom === 'list') { const done = new Set(its.map((it) => it.c)); slSave(slLoad().filter((r) => r.l || r.g !== GAME_ID || !done.has(r.c))); }
        if (bulkFrom === 'scan') Scan.clear(its.map((it) => it.k));
      }
      clearPicked('bf');
      $('#bulkDlg').close();
      await refresh();
      renderGrid(false); renderDeckAll();
      toast(posts.length > 1 ? T('已放 {n} 個帖', { n }) : T('已放帖：{t} {n} 款卡', { t: T(type === 'sell' ? '出售' : '徵求'), n: items.length }));
      switchView('trade');
      setTab('mine');
    } catch (err) { oops(n ? T('放咗 {n} 個帖，仲有 {m} 個未放', { n, m: posts.length - n }) : T('放唔到帖'), err); if (n) { bulkSummary(); renderPicked('bf'); refresh(); } }
    finally { btn.disabled = false; btn.textContent = T('放帖'); }
  }

  function bind() {
    for (const p of ['#pf', '#bf']) $(p + 'ContactType').addEventListener('change', () => contactType(p));
    document.body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-dm]'), l = b && all.find((x) => x.id === b.dataset.dm);
      if (l) Chat.start(l.id, dmDraft(l, b.dataset.dmCard));
    });
    for (const p of ['pf', 'bf']) for (const k of ['In', 'Cam']) $(`#${p}Photo${k}`).addEventListener('change', (e) => addPhotos(p, [...e.target.files]));
    document.body.addEventListener('click', (e) => {
      const d = e.target.closest('[data-ph-del]'); if (!d) return;
      const [p, i] = d.dataset.phDel.split(':');
      URL.revokeObjectURL(picked[p][i].url); picked[p].splice(Number(i), 1); renderPicked(p);
    });
    document.body.addEventListener('click', (e) => { const b = e.target.closest('[data-reveal]'); if (b) { b.disabled = true; reveal(b.dataset.reveal).finally?.(() => { b.disabled = false; }); } });
    $('#deckWant').addEventListener('click', () => openBulk('want'));
    $('#deckSell').addEventListener('click', () => openBulk('sell'));
    $('#pfGame').addEventListener('change', (e) => { location.href = `/${e.target.value}/#post=${$('#pfType').value}`; });
    $('#pfSet').addEventListener('change', () => { $('#pfCard').value = ''; fillSel(); });
    $('#pfSel').addEventListener('change', (e) => { const c = S.byId.get(e.target.value); $('#pfCard').value = c ? `${c.id} ${name(c)}` : ''; fillSel(c?.id); });
    $('#pfCard').addEventListener('change', syncPick);
    $('#pfPick').addEventListener('click', () => $('#pickBox').classList.add('open'));
    $('#pfItem').addEventListener('click', (e) => { const b = e.target.closest('[data-pf-q]'), i = $('#pfQty'); if (b) i.value = Math.min(99, Math.max(1, (Number(i.value) || 1) + Number(b.dataset.pfQ))); });
    $('#bfCancel').addEventListener('click', () => $('#bulkDlg').close());
    $('#bulkForm').addEventListener('submit', submitBulk);
    $('#bulkForm').addEventListener('input', bulkSummary);
    $('#bulkForm').addEventListener('change', (e) => { if (e.target.matches('.bfOn, #bfAll, [name=bfSplit]')) { renderPicked('bf'); condChanged('bf'); } });
    $('#bfCond').addEventListener('change', () => { autoPrice(); bulkSummary(); });
    $('#bfRows').addEventListener('click', (e) => { // 影相放售嘅行：加減、移除、用返建議價
      const tr = e.target.closest('tr'), b = e.target.closest('button'), i = tr?.querySelector('.bfQ'); if (!tr) return;
      if (b?.dataset.bfQ) i.value = Math.min(99, Math.max(1, (Number(i.value) || 1) + Number(b.dataset.bfQ)));
      else if (b && 'bfDel' in b.dataset) { tr.remove(); renderPicked('bf'); condChanged('bf'); }
      else if (e.target.closest('.why[data-p]')?.dataset.p) tr.querySelector('.bfP').value = tr.querySelector('.why').dataset.p; else return;
      bulkSummary();
    });
    $('#bfMore').addEventListener('click', () => $('#bulkForm').classList.add('more'));
    document.querySelectorAll('[data-pic]').forEach((b) => b.addEventListener('click', () => exportPic(b)));
    $('#picClose').addEventListener('click', () => $('#picDlg').close());
    $('#picGo').addEventListener('click', () => (picShare() ? navigator.share({ files: [picFile] }).catch((e) => { if (e.name !== 'AbortError') download(picFile.name, picFile); }) : download(picFile.name, picFile)));
    $('#bfAll').addEventListener('change', (e) => { document.querySelectorAll('.bfOn').forEach((x) => { x.checked = e.target.checked; }); bulkSummary(); });
    document.querySelectorAll('[data-mk-type]').forEach((b) => b.addEventListener('click', () => {
      typeFilter = b.dataset.mkType;
      document.querySelectorAll('[data-mk-type]').forEach((x) => x.classList.toggle('on', x === b));
      render();
    }));
    ['#mkQ', '#mkDeck', '#mkLang', '#mkSort', '#mkArea', '#mkCond'].forEach((s) => $(s).addEventListener('input', render));
    $('#mkFilter').addEventListener('click', () => $('#mkMore').classList.toggle('open'));
    $('#mkReset').addEventListener('click', () => { for (const s of ['#mkArea', '#mkLang', '#mkCond']) $(s).value = ''; $('#mkSort').selectedIndex = 0; $('#mkDeck').checked = false; render(); });
    $('#mkMatch').addEventListener('click', (e) => { const b = e.target.closest('[data-match]'); if (b) { match = match === b.dataset.match ? '' : b.dataset.match; render(); } });
    let bid = null; // 出價：寫好訊息，用戶睇過先撳傳送
    document.body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-offer]'), l = b && all.find((x) => x.id === b.dataset.offer); if (!l) return;
      if (!Auth.user()) return Auth.open(T('私訊要先登入。'));
      bid = [l, b.dataset.dmCard]; $('#bidP').value = ''; $('#bidDlg').showModal();
    });
    $('#bidX').addEventListener('click', () => $('#bidDlg').close());
    $('#bidForm').addEventListener('submit', (e) => { e.preventDefault(); $('#bidDlg').close(); Chat.start(bid[0].id, dmDraft(...bid, Number($('#bidP').value))); });
    $('#edCancel').addEventListener('click', () => $('#editDlg').close());
    $('#editForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const l = all.find((x) => x.id === $('#editDlg').dataset.id), one = !isMulti(l), p = $('#edPrice').value, b = $('#edGo');
      b.disabled = true;
      try {
        await db.update(l.id, { price: one ? (p === '' ? null : Number(p)) : null, qty: one ? Math.min(99, Math.max(1, Math.round(Number($('#edQty').value)) || 1)) : l.qty, note: $('#edNote').value.trim() || null });
        $('#editDlg').close(); toast(T('已更新，有效期重新計 30 日')); await afterChange();
      } catch (err) { oops(T('操作唔成功'), err); } finally { b.disabled = false; }
    });
    document.querySelectorAll('.mkNew').forEach((b) => b.addEventListener('click', () => openPost(null)));
    $('#mkRefresh').addEventListener('click', refresh);
    $('#pfTypeSeg').addEventListener('click', (e) => { const b = e.target.closest('[data-pf-type]'); if (b) { $('#pfType').value = b.dataset.pfType; typeChanged(); } });
    ['pf', 'bf'].forEach((p) => $(`#${p}Cond`).addEventListener('change', () => condChanged(p)));
    ['#pfCard', '#pfSet', '#pfSel', '#pfLang', '#pfCond'].forEach((s) => $(s).addEventListener('change', showSuggest));
    $('#pfSuggest').addEventListener('click', (e) => { $('#pfPrice').value = e.currentTarget.value; });
    // 一次過放多張：未填價嘅先填
    $('#bfSuggest').addEventListener('click', () => {
      let n = 0;
      document.querySelectorAll('#bfRows tr').forEach((tr) => {
        const i = tr.querySelector('.bfP'), s = !i.value && suggest(tr.dataset.c, $('#bfLang').value, $('#bfCond').value);
        if (s) { i.value = s.p; n++; }
      });
      bulkSummary();
      toast(n ? T('已填 {n} 款建議價，記得睇一次先放帖', { n }) : T('冇卡需要填：已經有價，或者暫時冇參考價'));
    });
    $('#postForm').addEventListener('submit', submitPost);
    $('#pfCancel').addEventListener('click', () => $('#postDlg').close());
    $('#dlgSell').addEventListener('click', () => { $('#cardDlg').close(); openPost(S.dlgCard, 'sell'); });
    $('#dlgAddList').addEventListener('click', () => addCart(S.dlgCard));
    document.querySelectorAll('[data-mk-tab]').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.mkTab)));
    const slAddQ = () => {
      const id = resolveId($('#slQ').value.trim().split(/\s+/)[0]);
      if (!id) return toast(T('請由清單揀選卡牌'));
      slAdd(id); $('#slQ').value = '';
    };
    $('#slAddBtn').addEventListener('click', slAddQ);
    $('#slQ').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); slAddQ(); } });
    $('#slFromDeck').addEventListener('click', () => {
      const rows = deckRows();
      if (!rows.length) return toast(T('牌組未有卡牌'));
      rows.forEach((r) => slAdd(r.c.id, r.q));
      toast(T('已由牌組加入 {n} 款', { n: rows.length }));
    });
    $('#slClear').addEventListener('click', () => { if (confirm(T('清空購物車？'))) slSave([]); });
    $('#slRows').addEventListener('input', slFromInputs);
    $('#slRows').addEventListener('change', renderSL); // 超過賣家張數會改返啱嘅數
    document.body.addEventListener('click', (e) => { const a = e.target.closest('[data-go]'); if (a) location.href = a.dataset.go; });
    document.body.addEventListener('click', (e) => {
      const t = e.target.closest('[data-sl-del],[data-cart-q],[data-cart-out],[data-cart-sell],[data-seller-of]'); if (!t) return;
      if ('cartOut' in t.dataset) return checkout();
      if ('cartSell' in t.dataset) return sellCart();
      if (t.dataset.sellerOf) { e.preventDefault(); openCard(t.dataset.sellerOf); return $('#dlgPM').scrollIntoView(); }
      if (t.dataset.slDel) return slSave(slLoad().filter((r) => slKey(r) !== t.dataset.slDel));
      const l = slLoad(), r = l.find((x) => slKey(x) === t.dataset.k);
      if (!r) return;
      const max = r.l ? sellerOf(r)?.max ?? r.q : 99;
      if (r.q >= max && t.dataset.cartQ > 0) return toast(T('賣家只有 {n} 張', { n: max }));
      r.q = Math.max(Number(t.dataset.min) || 0, Math.min(max, r.q + Number(t.dataset.cartQ)));
      slSave(l.filter((x) => x.q > 0));
    });
    document.body.addEventListener('click', (e) => {
      const a = e.target.closest('[data-sl-add]'); if (!a) return;
      e.stopPropagation();
      addCart(a.dataset.slAdd);
    });
    // 喺帖子（包括卡牌詳情入面）揀呢個賣家；用 capture 免得同時打開卡牌詳情
    document.body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pick]'); if (!b) return;
      e.stopPropagation(); e.preventDefault();
      pickSeller(b.dataset.lid, b.dataset.pick.split(','));
      cartMsg(slLoad().length);
    }, true);
    $('#outClose').addEventListener('click', () => $('#outDlg').close());
    $('#outBody').addEventListener('click', (e) => {
      const t = e.target.closest('[data-out-copy],[data-out-done],[data-out-post],[data-out-dm]'); if (!t) return;
      if (t.dataset.outDm) { const g = groups[t.dataset.outDm]; return Chat.start(g.post.id, g.text.slice(0, 1000)); }
      if (t.dataset.outPost) {
        if (t.dataset.outPost !== GAME_ID) { location.href = `/${t.dataset.outPost}/#cart=${outMode}`; return; } // 去嗰隻遊戲開放帖表格
        $('#outDlg').close(); return openBulk(outMode, 'list');
      }
      if (t.dataset.outCopy) return copy(groups[t.dataset.outCopy].text, T('已複製')).then(() => { t.textContent = T('✓ 已複製'); });
      const del = new Set(groups[t.dataset.outDone].rows.map(slKey));
      slSave(slLoad().filter((r) => !del.has(slKey(r))));
      if (slLoad().length) renderCheckout(); else $('#outDlg').close();
    });
    $('#dlgWant').addEventListener('click', () => { $('#cardDlg').close(); openPost(S.dlgCard, 'want'); });

    document.body.addEventListener('click', async (e) => {
      const t = e.target.closest('[data-mk-edit],[data-mk-close],[data-mk-report],[data-mk-renew]');
      if (!t) return;
      try {
        if (t.dataset.mkEdit) {
          const l = all.find((x) => x.id === t.dataset.mkEdit), one = !isMulti(l);
          document.querySelector('.editOne').hidden = !one;
          $('#edPriceLabel').textContent = T(l.type === 'want' ? '預算 HK$（可留空）' : '售價 HK$');
          $('#edPrice').required = one && l.type === 'sell'; $('#edPrice').value = l.price ?? ''; $('#edQty').value = l.qty; $('#edNote').value = l.note || '';
          $('#editDlg').dataset.id = l.id; $('#editDlg').showModal();
          return;
        } else if (t.dataset.mkRenew) {
          const l = all.find((x) => x.id === t.dataset.mkRenew);
          await db.update(l.id, { price: l.price, qty: l.qty, note: l.note });
          toast(T('已更新，有效期重新計 30 日'));
        } else if (t.dataset.mkClose) {
          const l = all.find((x) => x.id === t.dataset.mkClose);
          if (CLOUD && l?.mine) return Deals.close(l, itemsOf(l), afterChange); // 登入咗：可以記低成交
          if (!confirm(T('確定將呢個帖標為已成交／落架？'))) return;
          await db.close(t.dataset.mkClose);
          toast(T('已落架'));
        } else if (t.dataset.mkReport) {
          if (CLOUD && !Auth.user()) return Auth.open(T('檢舉要先登入，免得有人亂咁檢舉。'));
          const why = await askReason();
          if (!why) return;
          await db.report(t.dataset.mkReport, why);
          toast(T('多謝檢舉'));
        }
        await afterChange();
      } catch (err) { oops(T('操作唔成功'), err); }
    });
  }

  // 檢舉原因；撳取消 = null
  const askReason = () => new Promise((ok) => {
    const d = $('#reportDlg');
    d.returnValue = ''; d.addEventListener('close', () => ok(d.returnValue || null), { once: true });
    d.showModal();
  });
  async function afterChange() { await refresh(); renderGrid(false); if ($('#cardDlg').open) renderCard(S.dlgCard); }

  async function init() {
    $('#mkMode').hidden = CLOUD;
    // 相片要雲端（Supabase Storage）；示範模式唔顯示
    document.querySelectorAll('.photoField').forEach((x) => { x.hidden = !CLOUD; });
    // 版本選項跟遊戲（Hero Rush：英文／簡中；One Piece：日文）
    const langOpts = Object.keys(GAME.langs).map((k) => `<option value="${k}">${esc(LANG_LABEL[k])}</option>`).join('');
    $('#pfLang').innerHTML = $('#bfLang').innerHTML = langOpts;
    $('#mkLang').innerHTML = `<option value="">${T('全部版本')}</option>` + langOpts; $('#mkLang').closest('label').hidden = Object.keys(GAME.langs).length < 2;
    // 打字先出最多 50 個選項：有啲遊戲幾萬張卡，一次過整晒會拖慢成頁
    for (const s of ['#pfCard', '#slQ']) $(s).addEventListener('input', (e) => {
      const q = e.target.value.trim().toLowerCase(), hit = [];
      if (q) for (const c of S.cards) if (cardText(c).includes(q) && hit.push(c) >= 50) break;
      $('#pfCards').innerHTML = hit.map((c) => `<option value="${esc(c.id)} ${esc(c.nameEn)}${c.nameZh ? ' ' + esc(c.nameZh) : ''}">`).join('');
    });
    $('#pfGame').innerHTML = GAME_LIST.map(([g]) => `<option value="${g}"${g === GAME_ID ? ' selected' : ''}>${esc(gameTitle(g))}</option>`).join('');
    $('#pfSet').innerHTML = `<option value="">${T('揀系列')}</option>` + [...new Set(S.cards.map((c) => c.set))].map((s) => { const n = setTitle(s); return `<option value="${esc(s)}">${esc(setCode(s))}${n && n !== s ? ' ' + esc(n) : ''}</option>`; }).join('');
    bind();
    Auth.onChange(refresh); // 登入／登出後重新載入，「我的帖子」會跟住變
    Cart.onChange(() => { if (!typing) renderSL(); });
    Chat.init();
    Deals.init();
    Settings.init();
    Me.init();
    await refresh();
    Cart.init();
    // 由另一隻遊戲嘅結算轉過嚟：打開放帖表格
    const cm = location.hash.match(/^#cart=(want|sell)$/);
    if (cm) { history.replaceState(null, '', location.pathname + location.search); openBulk(cm[1], 'list'); }
    // 放帖表格轉咗遊戲
    const pm = location.hash.match(/^#post=(want|sell)(?:&card=([^&]+)&lang=([a-z]{2})&q=(\d+))?$/);
    if (pm) { history.replaceState(null, '', location.pathname + location.search); switchView('trade'); openPost(pm[2] && resolveId(decodeURIComponent(pm[2])), pm[1], { lang: pm[3], qty: Number(pm[4]) }); }
  }

  // 牌組頁：交易區有幾多帖同牌組入面嘅卡有關
  function deckMatches() {
    const sell = all.filter((l) => l.type === 'sell' && !isMine(l.id) && itemsOf(l).some((it) => qtyOf(it.c))).length;
    const want = all.filter((l) => l.type === 'want' && !isMine(l.id) && itemsOf(l).some((it) => qtyOf(it.c))).length;
    return { sell, want };
  }

  return { init, refresh, render, renderCard, deckMatches, setTab, openPost, openWant: (ids) => openBulk('want', 'set', ids), openScan: (rows) => openBulk('sell', 'scan', rows), closePost: (id) => db.close(id), dropPhotos, gameInfo: (g) => info(g), needGame };
})();
