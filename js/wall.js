// 照片牆：賓客分享的合照在主控台投影輪播、管理、打包下載
import { $, $$, esc, avatarImg } from './common.js';
import { isDemo } from './db.js';
import { makeZip } from './zip.js';

const SPEEDS = [3, 5, 7]; // 每張停留秒數，可在工具列切換
const LONG = 7000; // 長條四格要捲完、整面牆一頁有 10 張，固定 7 秒
const PER_PAGE = 10;

export function createWall({ db, stage, toast, drawQR, getAvatar, onCount }) {
  let pin = null;
  let base = '';
  let meta = {};
  let hidden = {};
  let open = false;
  let view = 'slide'; // slide 輪播、grid 整面牆、manage 管理
  let cur = null;
  let page = 0;
  let paused = false;
  let speed = 7;
  try { const v = Number(localStorage.getItem('burgerWallSpeed')); if (SPEEDS.includes(v)) speed = v; } catch { /* 不能存就用預設 */ }
  let timer = null;
  let idle = null;
  let sharing = true;
  let zipped = new Set();
  let fresh = [];
  let known = null;
  let busyZip = false;
  const pics = new Map(); // id → Promise<{ url, blob }>
  const urls = new Map();

  const el = document.createElement('div');
  el.className = 'pw hidden';
  el.innerHTML = '<div class="pw-body"></div><div class="pw-bar"></div><div class="pw-pop hidden" role="dialog" aria-label="拍照 QR Code"></div>';
  stage.appendChild(el);
  const body = $('.pw-body', el);
  const bar = $('.pw-bar', el);
  const pop = $('.pw-pop', el);

  const all = () => Object.keys(meta).sort((a, b) => (meta[a].at || 0) - (meta[b].at || 0) || a.localeCompare(b));
  const shown = () => all().filter((id) => !hidden[id]);
  const photoLink = () => {
    const u = new URL('photo.html', location.href);
    u.search = '';
    u.hash = '';
    u.searchParams.set('pin', pin);
    if (isDemo) u.searchParams.set('demo', '1');
    return u.toString();
  };

  /* ---------- 下載照片：每張只抓一次，同時最多 3 張 ---------- */
  let running = 0;
  const wait = [];
  const slot = async () => { if (running >= 3) await new Promise((ok) => wait.push(ok)); running += 1; };
  const free = () => { running -= 1; wait.shift()?.(); };
  function pic(id) {
    if (!pics.has(id)) {
      const p = (async () => {
        await slot();
        try {
          const d = await db.get(`${base}/d/${id}`);
          if (!/^data:image\/jpeg;base64,/.test(d || '')) throw new Error('沒有照片');
          const bin = atob(d.slice(d.indexOf(',') + 1));
          const u = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
          const blob = new Blob([u], { type: 'image/jpeg' });
          const url = URL.createObjectURL(blob);
          urls.set(id, url);
          return { url, blob };
        } finally { free(); }
      })();
      p.catch(() => pics.delete(id));
      pics.set(id, p);
    }
    return pics.get(id);
  }
  // 圖片載入後補上
  function fill(root) {
    $$('img[data-pic]', root).forEach((im) => {
      pic(im.dataset.pic).then((p) => { im.src = p.url; }).catch(() => { im.alt = '照片載入失敗'; });
    });
  }

  /* ---------- 連線 ---------- */
  let subs = [];
  function start(p) {
    subs.forEach((off) => off());
    if (p !== pin) { pics.clear(); urls.forEach((u) => URL.revokeObjectURL(u)); urls.clear(); meta = {}; hidden = {}; known = null; fresh = []; cur = null; zipped = new Set(); }
    pin = p;
    base = `photos/${pin}`;
    const denied = (e) => { console.error(e); toast('照片牆讀不到資料，請確認 Firebase 規則已更新'); };
    subs = [db.on(`${base}/m`, (v) => {
      meta = v || {};
      const ids = all();
      if (known) fresh.push(...ids.filter((id) => !known.has(id)));
      else known = new Set();
      ids.forEach((id) => known.add(id));
      for (const id of [...pics.keys()]) if (!meta[id]) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); pics.delete(id); }
      fresh = fresh.filter((id) => meta[id]);
      onCount(ids.length);
      changed();
    }, denied),
    db.on(`${base}/h`, (v) => { hidden = v || {}; changed(); }, denied),
    db.on(`rooms/${pin}/share`, (v) => { sharing = v !== false; if (open && view === 'manage') renderManage(); })];
  }
  function changed() {
    if (!open) return;
    if (view === 'manage') return renderManage();
    if (view === 'grid') return renderGrid();
    if (!cur || !meta[cur] || hidden[cur]) next();
    else { const c = $('.pw-n', body); if (c) c.textContent = shown().length; }
  }

  /* ---------- 輪播 ---------- */
  function next(d = 1) {
    const list = shown();
    let isNew = false;
    if (d > 0) {
      let f = fresh.shift();
      while (f && hidden[f]) f = fresh.shift();
      if (f) { cur = f; isNew = true; }
    }
    if (!isNew) cur = list.length ? list[(list.indexOf(cur) + d + list.length) % list.length] : null;
    renderSlide(isNew);
  }
  function plan(ms) { clearTimeout(timer); if (!paused && open) timer = setTimeout(() => (view === 'grid' ? turn(1) : next()), ms); }
  // QR Code 平常不顯示，按「拍照 QR Code」才彈出，點任何地方關閉
  const popOpen = () => !pop.classList.contains('hidden');
  function showQR() {
    pop.innerHTML = '<div class="card pw-qr"><div class="qr"></div><b>掃描跟漢堡拍照</b><span>拍完按「分享到大螢幕」</span><button type="button" class="btn green" data-w="qrclose">關閉</button></div>';
    drawQR($('.qr', pop), photoLink());
    pop.classList.remove('hidden');
    if (!sharing) toast('目前暫停接收照片，請先到「管理」開放');
  }
  function closeQR() { pop.classList.add('hidden'); pop.innerHTML = ''; wake(); }
  function empty() {
    clearTimeout(timer);
    body.className = 'pw-body is-empty';
    body.innerHTML = `<h2>${sharing ? '第一張照片等你來拍！' : '還沒有照片'}</h2>`;
  }
  function renderSlide(isNew = false) {
    if (!cur) return empty();
    const id = cur;
    const m = meta[id];
    const tall = m.h / m.w > 1.6;
    pic(id).then((p) => {
      if (!open || view !== 'slide' || cur !== id) return;
      const tilt = (id.charCodeAt(0) + Number(id.slice(-2))) % 2 ? 1.4 : -1.4;
      const H = 620;
      const W = tall ? 480 : Math.min(600, Math.round(H * m.w / m.h));
      if (!$('.pw-side', body)) {
        body.innerHTML = `<div class="pw-hero"></div><div class="pw-side"><div class="pw-say"></div><div class="pw-total">已經有 <b class="pw-n"></b> 張合照</div></div>`;
      }
      body.className = 'pw-body is-slide';
      $('.pw-n', body).textContent = shown().length;
      const old = $$('.pw-photo', body);
      old.forEach((o) => { o.classList.add('out'); setTimeout(() => o.remove(), 700); });
      const pan = Math.max(0, Math.round(W * m.h / m.w) - H);
      const av = getAvatar(m.uid);
      $('.pw-hero', body).insertAdjacentHTML('beforeend', `<div class="pw-photo ${tall ? 'tall' : ''}" style="--r:${tilt}deg;width:${W}px;height:${H}px;--pan:-${pan}px"><img src="${p.url}" alt=""></div>`);
      $('.pw-say', body).innerHTML = `${isNew ? '<span class="pw-new">新照片</span>' : ''}<div class="pw-name">${av ? avatarImg(av) : ''}<span>${esc(m.name || '')}</span></div>${m.wish ? `<p>${esc(m.wish)}</p>` : ''}`;
      plan(tall ? LONG : speed * 1000);
      const l = shown(); // 先載下一張，切換時不會空白
      const n = fresh[0] || l[(l.indexOf(id) + 1) % l.length];
      if (n && n !== id) pic(n).catch(() => {});
    }).catch(() => { if (cur === id) plan(1500); });
  }

  /* ---------- 整面牆 ---------- */
  function turn(d) { const n = Math.max(1, Math.ceil(shown().length / PER_PAGE)); page = (page + d + n) % n; renderGrid(); }
  function renderGrid() {
    const list = shown().reverse(); // 新的在前面
    if (!list.length) return empty();
    const n = Math.ceil(list.length / PER_PAGE);
    page = Math.min(page, n - 1);
    const now = list.slice(page * PER_PAGE, (page + 1) * PER_PAGE);
    const cols = now.length <= 3 ? now.length : Math.ceil(now.length / 2);
    const key = now.join();
    if (body.dataset.key !== key || !body.classList.contains('is-grid')) {
      body.className = 'pw-body is-grid';
      body.dataset.key = key;
      body.innerHTML = `<div class="pw-grid ${now.length <= 3 ? 'one' : ''}" style="--c:${cols}">${now.map((id, k) => `<figure style="--r:${[-1.6, 1.2, -0.8, 1.8, -1.2][k % 5]}deg;--d:${k * 0.07}s"><img data-pic="${esc(id)}" alt="" style="aspect-ratio:${meta[id].w}/${meta[id].h}"><figcaption>${esc(meta[id].name || '')}</figcaption></figure>`).join('')}</div>`;
      fill(body);
    }
    fresh = [];
    plan(LONG);
  }

  /* ---------- 管理 ---------- */
  function renderManage() {
    clearTimeout(timer);
    const list = all().reverse();
    const hid = list.filter((id) => hidden[id]).length;
    const top = $('.pw-list', body)?.scrollTop || 0;
    body.className = 'pw-body is-manage';
    body.innerHTML = `<div class="pw-head"><h2>照片管理</h2><span>共 ${list.length} 張${hid ? `，隱藏 ${hid} 張` : ''}${sharing ? '' : '。目前暫停接收新照片'}</span></div>
      <div class="pw-list">${list.map((id) => `<div class="pw-cell ${hidden[id] ? 'off' : ''}"><div class="im"><img data-pic="${esc(id)}" alt=""></div><b>${esc(meta[id].name || '')}</b><button type="button" class="btn ${hidden[id] ? 'cheese' : 'white'}" data-hide="${esc(id)}">${hidden[id] ? '恢復顯示' : '隱藏'}</button></div>`).join('') || '<p class="muted">還沒有人分享照片</p>'}</div>`;
    $('.pw-list', body).scrollTop = top;
    fill(body);
    renderBar();
  }
  const hide = (id, on) => db.set(`${base}/h/${id}`, on ? true : null);

  /* ---------- 打包下載 ---------- */
  async function pack(btn) {
    const ids = all();
    if (!ids.length) { toast('還沒有照片可以打包'); return; }
    if (busyZip) return;
    busyZip = true;
    btn.disabled = true;
    try {
      const files = [];
      let bad = 0;
      const got = new Set();
      const rows = [['檔名', '名字', '祝福', '分享時間', '是否隱藏']];
      for (const [i, id] of ids.entries()) {
        btn.textContent = `整理照片 ${i + 1} / ${ids.length}`;
        const m = meta[id];
        if (!m) continue;
        let p;
        try { p = await pic(id); } catch { try { p = await pic(id); } catch { bad += 1; continue; } }
        const d = new Date(m.at);
        const t = [d.getHours(), d.getMinutes()].map((x) => String(x).padStart(2, '0')).join('');
        const who = String(m.name || '賓客').replace(/[\\/:*?"<>|\u0000-\u001f.]/g, '').trim() || '賓客';
        const name = `${hidden[id] ? '隱藏的照片/' : ''}${String(files.length + 1).padStart(3, '0')}_${who}_${t}.jpg`;
        files.push({ name, blob: p.blob, at: m.at });
        got.add(id);
        rows.push([name, m.name || '', m.wish || '', d.toLocaleString('zh-TW'), hidden[id] ? '是' : '']);
      }
      const cell = (v) => { let s = String(v); if (/^[=+\-@]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
      files.push({ name: '名字與祝福.csv', blob: new Blob([`\ufeff${rows.map((r) => r.map(cell).join(',')).join('\r\n')}`]) });
      btn.textContent = '打包中…';
      const zip = await makeZip(files);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(zip);
      a.download = '漢堡周歲合照.zip';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 60000);
      zipped = got;
      toast(bad ? `已打包 ${got.size} 張，有 ${bad} 張沒抓到，請再按一次` : `已下載 ${got.size} 張照片`);
    } catch (e) {
      console.error(e);
      toast('打包沒有成功，請再按一次');
    } finally { busyZip = false; if (open) renderBar(); }
  }

  /* ---------- 工具列與按鍵 ---------- */
  const B = (id, t, c = 'white') => `<button type="button" class="btn ${c}" data-w="${id}">${t}</button>`;
  function renderBar() {
    if (busyZip) return;
    bar.innerHTML = view === 'manage'
      ? B('close', '關閉照片牆') + B('share', sharing ? '暫停接收照片' : '開放接收照片') + B('zip', '打包下載', 'cheese') + B('slide', '開始投影', 'green')
      : B('close', '關閉照片牆') + B('manage', '管理') + B('zip', '打包下載') + B('qr', '拍照 QR Code') + B(view === 'slide' ? 'grid' : 'slide', view === 'slide' ? '整面牆' : '一張一張播')
        + (view === 'slide' ? B('hide', '隱藏這張') + B('speed', `每張 ${speed} 秒`) : '') + B('pause', paused ? '繼續播放' : '暫停', 'cheese') + B('next', '下一張', 'green');
    if (view === 'grid') $('[data-w=next]', bar).textContent = '下一頁';
  }
  function setView(v) {
    view = v;
    body.innerHTML = '';
    delete body.dataset.key;
    renderBar();
    if (v === 'manage') renderManage();
    else if (v === 'grid') renderGrid();
    else { const l = shown(); if (cur && meta[cur] && !hidden[cur]) renderSlide(); else { cur = l.at(-1) || null; renderSlide(); } }
    wake();
  }
  const step = (d) => (view === 'grid' ? turn(d) : next(d));
  const act = {
    close: () => hideWall(),
    manage: () => setView('manage'),
    slide: () => setView('slide'),
    grid: () => { page = 0; setView('grid'); },
    zip: (b) => pack(b),
    share: () => db.set(`rooms/${pin}/share`, !sharing),
    hide: () => { if (cur) { hide(cur, true); toast('已隱藏，可以在「管理」恢復'); } },
    pause: () => { paused = !paused; renderBar(); if (paused) clearTimeout(timer); else step(1); },
    next: () => step(1),
    speed: () => {
      speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
      try { localStorage.setItem('burgerWallSpeed', speed); } catch { /* 不影響使用 */ }
      renderBar();
      if (cur && meta[cur] && meta[cur].h / meta[cur].w <= 1.6) plan(speed * 1000);
    },
    qr: () => showQR(),
    qrclose: () => closeQR(),
  };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b?.dataset.w) { act[b.dataset.w](b); if (b.dataset.w !== 'zip') b.blur(); } else if (b?.dataset.hide) hide(b.dataset.hide, !hidden[b.dataset.hide]);
    else if (e.target.closest('.pw-pop')) closeQR();
  });
  // 投影時工具列自動收起，動一下滑鼠就會出現
  function wake() {
    el.classList.add('awake');
    clearTimeout(idle);
    idle = setTimeout(() => { if (view !== 'manage' && !busyZip) el.classList.remove('awake'); }, 3500);
  }
  el.addEventListener('mousemove', wake);
  el.addEventListener('touchstart', wake, { passive: true });

  function show(v) { if (!pin) return; open = true; el.classList.remove('hidden'); document.body.classList.add('pw-open'); setView(v || 'slide'); }
  function hideWall() { open = false; closeQR(); clearTimeout(timer); el.classList.add('hidden'); el.classList.remove('awake'); document.body.classList.remove('pw-open'); body.innerHTML = ''; }

  return {
    start,
    show,
    hide: hideWall,
    get isOpen() { return open; },
    // 照片牆打開時，簡報筆和方向鍵換照片，不會動到遊戲
    key(k) {
      if (k === 'Escape') { if (popOpen()) closeQR(); else hideWall(); }
      else if (view !== 'manage' && ['ArrowRight', 'PageDown', ' ', 'Enter'].includes(k)) step(1);
      else if (view !== 'manage' && ['ArrowLeft', 'PageUp'].includes(k)) step(-1);
      else return false;
      return true;
    },
    unsaved: () => all().filter((id) => !zipped.has(id)).length,
    clear: (p) => db.remove(`photos/${p}`),
  };
}
