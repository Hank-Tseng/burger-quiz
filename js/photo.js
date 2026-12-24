// 相框拍照：選相框 → 拍照（或選照片）→ 貼貼圖 → 存到手機。照片只在這支手機處理，按「分享到大螢幕」才會上傳。
import { $, $$, esc, sleep } from './common.js';

import { FRAMES as FD, FRAME_CATS, STICKER_CATS } from './photo-data.js?v=9';

const FRAMES = Object.fromEntries(Object.entries(FD).map(([id, f]) => [id, { id, ...f, W: f.s?.[0] || 1080, H: f.s?.[1] || 1440 }]));
const TABS = STICKER_CATS.map((t) => ({ n: t.n, s: t.s.map(([id, n, w]) => ({ id, n, w, u: `img/pb/${id}.webp?v=9` })) }));
const frameUrl = (f) => `img/pb/f${f.id}.webp?v=9`;
const thumbUrl = (f) => `img/pb/th${f.id}.webp?v=9`;
const catOf = (id, cur = -1) => (FRAME_CATS[cur]?.f.includes(id) ? cur : FRAME_CATS.findIndex((c) => c.f.includes(id)));

const UA = navigator.userAgent;
export const isIOS = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
export const isLine = /\bLine\//i.test(UA);
const inApp = isLine || /FBAN|FBAV|Instagram/i.test(UA);

const imgCache = new Map();
function loadImg(u) {
  if (!imgCache.has(u)) {
    const p = new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => { imgCache.delete(u); no(new Error('圖片載入失敗')); }; i.src = u; });
    imgCache.set(u, p);
  }
  return imgCache.get(u);
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// 新貼圖依序放在不同位置，不會疊在一起（比例：看得到的範圍）
const SPOTS = [[0.5, 0.5], [0.24, 0.3], [0.76, 0.3], [0.26, 0.7], [0.74, 0.7], [0.5, 0.2], [0.5, 0.82]];

const ICON = {
  up: '<svg viewBox="0 0 24 24"><path d="M5 15l7-7 7 7"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M5 9l7 7 7-7"/></svg>',
  flip: '<svg viewBox="0 0 24 24"><path d="M4 9a8 8 0 0 1 14-3l2 2M20 3v5h-5M20 15a8 8 0 0 1-14 3l-2-2M4 21v-5h5"/></svg>',
  pic: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="M4 18l5-4 3 2 4-5 4 5"/></svg>',
  timer: '<svg viewBox="0 0 24 24"><circle cx="12" cy="14" r="7.5"/><path d="M12 10v4l2.5 2M9.5 2.5h5"/></svg>',
};

export function createBooth({ closable = true, onClose = null } = {}) {
  const st = { step: 'pick', f: FRAME_CATS[0].f[0], cat: 0, mode: 'sticker', zoom: true, sy: 0, shots: [], items: [], sel: -1, tab: 0, facing: 'user', timer: false, busy: false, cam: 'off' };
  let kids = [];
  let avatar = ''; // 女兒頭像，由主持人開房間時傳來
  let stream = null;
  let camTicket = 0;
  let share = null; // 進了房間才能分享：{ name, send, undo }
  let result = null; // { blob, url, name, sent }
  let opened = false;
  let raf = 0;

  const el = document.createElement('div');
  el.className = 'pb hidden';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', '相框拍照');
  el.innerHTML = `
    <div class="pb-alert hidden" role="alert"><b></b><button type="button" class="btn cheese" data-act="close">回去作答</button></div>
    <div class="pb-top"><h2></h2><div class="pb-seg" role="group" aria-label="貼圖或相框"><button type="button" data-mode="sticker">貼圖</button><button type="button" data-mode="frame">相框</button></div>${closable ? '<button type="button" class="pb-link" data-act="close">回到遊戲</button>' : ''}</div>
    <div class="pb-wrap"><div class="pb-view"><div class="pb-stage">
      <div class="pb-clip">
        <canvas class="pb-photo" width="1080" height="1440"></canvas>
        <video class="pb-video" playsinline muted autoplay></video>
        <img class="pb-frame" alt="" draggable="false">
        <img class="pb-av hidden" alt="" draggable="false">
        <div class="pb-items"></div>
      </div>
      <div class="pb-sel hidden"><i></i>
        <button type="button" class="pb-del" aria-label="刪除貼圖"><svg viewBox="0 0 28 28"><circle cx="14" cy="14" r="13" fill="#B3210F" stroke="#fff" stroke-width="2"/><path d="M9.5 9.5l9 9M18.5 9.5l-9 9" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg></button>
        <button type="button" class="pb-spin" aria-label="轉動和縮放"><svg viewBox="0 0 28 28"><circle cx="14" cy="14" r="13" fill="#4C7A16" stroke="#fff" stroke-width="2"/><path d="M9 14V9h5M19 14v5h-5M9.5 9.5l9 9" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      </div>
      <img class="pb-result hidden" alt="拍好的合照">
    </div>
      <div class="pb-msg hidden"></div>
      <div class="pb-count hidden"></div>
      <div class="pb-flash"></div>
      <div class="pb-nav hidden"><button type="button" data-act="prev" aria-label="上一格">${ICON.up}</button><button type="button" data-act="next" aria-label="下一格">${ICON.down}</button><button type="button" data-act="zoom"></button></div>
    </div></div>
    <div class="pb-panel"></div>
    <div class="pb-sheet hidden"></div>
    <input type="file" class="pb-file" accept="image/*" multiple hidden>`;
  document.body.appendChild(el);
  const q = (s) => $(s, el);
  const view = q('.pb-view');
  const stage = q('.pb-stage');
  const video = q('.pb-video');
  const photo = q('.pb-photo');
  const pctx = photo.getContext('2d');
  const panel = q('.pb-panel');
  const frame = () => FRAMES[st.f];
  const ratio = () => frame().H / frame().W;
  const tall = () => ratio() > 1.6;
  const zoomed = () => tall() && (st.step === 'pick' || (st.step === 'stick' && st.zoom));
  const wins = () => frame().w;
  const activeWin = () => Math.min(st.shots.length, wins().length - 1);

  /* ---------- 版面 ---------- */
  function fit() {
    const box = q('.pb-wrap').getBoundingClientRect();
    if (!box.width) return;
    let w = Math.floor(Math.min(box.width, box.height / ratio()));
    let vh = Math.round(w * ratio());
    if (zoomed()) { w = Math.floor(Math.min(box.width, box.height * 0.85)); vh = Math.min(Math.round(w * ratio()), Math.floor(box.height)); }
    stage.style.width = view.style.width = w + 'px';
    stage.style.height = Math.round(w * ratio()) + 'px';
    view.style.height = vh + 'px';
    view.classList.toggle('tall', zoomed());
    q('.pb-nav').classList.toggle('hidden', !(tall() && st.step === 'stick'));
    q('.pb-nav').classList.toggle('whole', !st.zoom);
    q('[data-act=zoom]').textContent = st.zoom ? '看全圖' : '放大';
    if (st.step === 'pick') centerOn(activeWin()); else scrollTo(st.sy);
    placeSel();
  }
  // 長條相框：放大後只看其中一段，sy 是捲動位置（以寬度為單位）
  const viewH = () => (zoomed() ? view.clientHeight / Math.max(1, view.clientWidth) : ratio());
  function scrollTo(y, smooth = false) {
    st.sy = zoomed() ? clamp(y, 0, ratio() - viewH()) : 0;
    stage.style.transition = smooth ? 'transform .35s cubic-bezier(.3, .9, .4, 1)' : 'none';
    stage.style.transform = `translateY(${-st.sy * stage.clientWidth}px)`;
  }
  const winMid = (i) => { const [, y, , h] = wins()[i]; return (y + h / 2) / frame().W; };
  const centerOn = (i, smooth) => scrollTo(winMid(i) - viewH() / 2, smooth);
  function stepWin(d) {
    const mid = st.sy + viewH() / 2;
    const k = wins().map((_, i) => i).sort((a, b) => Math.abs(winMid(a) - mid) - Math.abs(winMid(b) - mid))[0];
    if (d > 0 && k === wins().length - 1) scrollTo(9, true); else centerOn(clamp(k + d, 0, wins().length - 1), true);
  }
  new ResizeObserver(fit).observe(q('.pb-wrap'));

  function placeVideo() {
    const [x, y, w, h] = wins()[activeWin()];
    const { W, H, c } = frame();
    const poly = c?.[activeWin()]?.map(([a, b]) => [video.classList.contains('mirror') ? 2 * x + w - a : a, b]); // 自拍畫面左右相反，形狀也要跟著反
    Object.assign(video.style, { left: `${x / W * 100}%`, top: `${y / H * 100}%`, width: `${w / W * 100}%`, height: `${h / H * 100}%`, clipPath: poly ? `polygon(${poly.map(([a, b]) => `${(a - x) / w * 100}% ${(b - y) / h * 100}%`).join(',')})` : 'none', filter: frame().fx ? 'grayscale(1) sepia(.35)' : 'none' });
  }

  // 相片放進窗口：填滿窗口，可以拖曳和放大
  function shotRect(s, win) {
    const [x, y, w, h] = win;
    const k = Math.max(w / s.c.width, h / s.c.height) * s.z;
    const dw = s.c.width * k;
    const dh = s.c.height * k;
    s.ox = clamp(s.ox, -(dw - w) / 2, (dw - w) / 2);
    s.oy = clamp(s.oy, -(dh - h) / 2, (dh - h) / 2);
    return [x + w / 2 + s.ox - dw / 2, y + h / 2 + s.oy - dh / 2, dw, dh];
  }
  function drawPhotos(ctx) {
    const { W, H, fx, c } = frame();
    ctx.fillStyle = '#e9d3c6';
    ctx.fillRect(0, 0, W, H);
    wins().forEach((win, i) => {
      const s = st.shots[i];
      if (!s) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(...win);
      ctx.clip();
      if (c) { // 斜放的相紙：照片不能超出自己的窗口
        ctx.beginPath();
        c[i].forEach((p) => ctx.lineTo(...p));
        ctx.closePath();
        ctx.clip();
      }
      ctx.drawImage(s.c, ...shotRect(s, win));
      if (fx) { // 黑白照片，再染上紙的顏色
        ctx.globalCompositeOperation = 'saturation'; ctx.fillStyle = '#808080'; ctx.fillRect(...win);
        ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = fx[0]; ctx.fillRect(...win);
      }
      ctx.restore();
    });
  }
  const redraw = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => drawPhotos(pctx)); };

  /* ---------- 相機 ---------- */
  function stopCam() {
    camTicket += 1;
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    video.srcObject = null;
    video.classList.remove('on');
    st.cam = 'off';
  }
  async function startCam() {
    stopCam();
    const my = camTicket;
    st.cam = 'wait';
    msg('相機準備中…');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('no-camera');
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: st.facing, width: { ideal: 1920 }, height: { ideal: 1440 } } });
      if (my !== camTicket) { s.getTracks().forEach((t) => t.stop()); return; }
      stream = s;
      video.srcObject = s;
      const back = s.getVideoTracks()[0]?.getSettings?.().facingMode === 'environment';
      video.classList.toggle('mirror', !back); placeVideo();
      await video.play().catch(() => {});
      if (my !== camTicket) return;
      st.cam = 'on';
      video.classList.add('on');
      msg('');
    } catch (e) {
      if (my !== camTicket) return;
      st.cam = 'fail';
      const denied = e.name === 'NotAllowedError';
      msg(`<b>${denied ? '相機沒有開啟' : '找不到相機'}</b><span>${denied ? '請在瀏覽器允許使用相機，或直接選一張照片' : '可以直接選一張手機裡的照片'}</span>
        <button type="button" class="btn green" data-act="file">選照片</button>${denied ? '<button type="button" class="pb-link" data-act="recam">再試一次</button>' : ''}`);
    }
    syncPick();
  }
  function msg(html) {
    const m = q('.pb-msg');
    m.innerHTML = html;
    m.classList.toggle('hidden', !html);
  }

  function grab() {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw) return null;
    const k = Math.min(1, 2000 / Math.max(vw, vh));
    const c = document.createElement('canvas');
    c.width = Math.round(vw * k);
    c.height = Math.round(vh * k);
    const x = c.getContext('2d');
    if (video.classList.contains('mirror')) { x.translate(c.width, 0); x.scale(-1, 1); }
    x.drawImage(video, 0, 0, c.width, c.height);
    return c;
  }
  const addShot = (c) => { st.shots.push({ c, z: 1, ox: 0, oy: 0 }); };

  async function countdown() {
    const n = q('.pb-count');
    for (let i = 3; i > 0; i--) {
      if (!opened || st.cam !== 'on') break;
      n.textContent = i;
      n.classList.remove('hidden', 'tick');
      void n.offsetWidth;
      n.classList.add('tick');
      await sleep(900);
    }
    n.classList.add('hidden');
  }
  async function shoot() {
    if (st.busy) return;
    if (st.cam !== 'on') { if (st.cam === 'fail') q('.pb-file').click(); return; }
    st.busy = true;
    syncPick();
    if (st.shots.length >= wins().length) st.shots = [];
    try {
      do {
        if (st.timer) await countdown();
        if (!opened || st.cam !== 'on') break;
        const c = grab();
        if (!c) break;
        const f = q('.pb-flash');
        f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
        if (navigator.vibrate) navigator.vibrate(25);
        addShot(c);
        drawPhotos(pctx);
        placeVideo();
        if (st.shots.length < wins().length) centerOn(activeWin(), true);
        syncPick();
        if (st.timer && st.shots.length < wins().length) await sleep(700);
      } while (st.timer && st.shots.length < wins().length);
    } finally { st.busy = false; }
    if (st.shots.length >= wins().length) { await sleep(180); go('stick'); } else syncPick();
  }

  async function fromFiles(files) {
    if (!files.length) return;
    msg('照片載入中…');
    if (st.shots.length >= wins().length) st.shots = [];
    let bad = false;
    for (const f of files.slice(0, wins().length - st.shots.length)) {
      const u = URL.createObjectURL(f);
      try {
        const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = u; });
        const k = Math.min(1, 2000 / Math.max(im.naturalWidth, im.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.round(im.naturalWidth * k);
        c.height = Math.round(im.naturalHeight * k);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        addShot(c);
      } catch { bad = true; }
      URL.revokeObjectURL(u);
    }
    msg('');
    drawPhotos(pctx);
    if (st.shots.length >= wins().length) return go('stick');
    placeVideo();
    centerOn(activeWin(), true);
    syncPick();
    if (bad) { msg('<b>這張照片打不開</b><span>請換一張試試</span><button type="button" class="btn green" data-act="file">選照片</button>'); } else if (st.cam === 'fail') msg(`<b>還差 ${wins().length - st.shots.length} 張</b><button type="button" class="btn green" data-act="file">選照片</button>`);
  }

  /* ---------- 步驟 ---------- */
  function setFrame(id) {
    const n0 = wins().length;
    const r0 = ratio();
    st.f = id;
    if (ratio() !== r0) st.items.forEach((it) => { it.y *= ratio() / r0; if (tall()) it.w *= 1.15; });
    const n = wins().length;
    if (st.step === 'pick') { if (n !== n0) st.shots = []; } else {
      // 拍好後換相框：格數變多就先重複同一張
      const base = st.shots;
      st.shots = wins().map((_, k) => base[k] || { ...base[k % base.length] });
      if (n < n0) st.spare = base; else if (st.spare && n === st.spare.length) { st.shots = st.spare; st.spare = null; }
      st.shots.forEach((s) => { s.ox = s.oy = 0; s.z = 1; });
    }
    photo.width = frame().W;
    photo.height = frame().H;
    const f = q('.pb-frame');
    const src = frameUrl(frame());
    f.classList.add('loading');
    f.onload = () => f.classList.remove('loading');
    f.src = src;
    if (f.complete && f.naturalWidth) f.classList.remove('loading');
    placeAvatar();
    placeVideo();
    drawPhotos(pctx);
    fit();
    drawItems();
  }
  function placeAvatar() {
    const a = q('.pb-av');
    const { av, W, H } = frame();
    a.classList.toggle('hidden', !av || !avatar);
    if (!av || !avatar) return;
    if (a.getAttribute('src') !== avatar) a.src = avatar;
    Object.assign(a.style, { left: `${(av[0] - av[2]) / W * 100}%`, top: `${(av[1] - av[2]) / H * 100}%`, width: `${av[2] * 2 / W * 100}%`, height: `${av[2] * 2 / H * 100}%` });
  }

  function go(step) {
    st.step = step;
    el.dataset.step = step;
    q('.pb-top h2').textContent = { pick: '選一個相框', stick: '', done: '拍好了！' }[step];
    q('.pb-result').classList.toggle('hidden', step !== 'done');
    st.sel = -1;
    if (step === 'pick') { renderPick(); startCam(); } else stopCam();
    if (step === 'stick') { st.mode = 'sticker'; st.sy = 0; renderStick(); }
    if (step === 'done') renderDone();
    if (step !== 'pick') msg('');
    redraw();
    drawItems();
    fit();
  }

  // 相框分類與縮圖
  const chips = (list, on, attr) => `<div class="pb-strip pb-tabs">${list.map((x, i) => `<button type="button" ${attr}="${i}" aria-pressed="${i === on}">${x.n}</button>`).join('')}</div>`;
  const strip = () => `${chips(FRAME_CATS, st.cat, 'data-cat')}<div class="pb-strip pb-frames">${FRAME_CATS[st.cat].f.map((id) => `<button type="button" data-frame="${id}" aria-label="${FRAMES[id].n}" aria-pressed="${id === st.f}"><img src="${thumbUrl(FRAMES[id])}" alt="" draggable="false" loading="lazy"></button>`).join('')}</div>`;
  const reveal = () => $$('.pb-tabs [aria-pressed=true], .pb-frames [aria-pressed=true]', panel).forEach((b) => { const p = b.parentElement; p.scrollLeft = b.offsetLeft - (p.clientWidth - b.offsetWidth) / 2; });

  function renderPick() {
    st.cat = catOf(st.f, st.cat);
    panel.innerHTML = `<div class="pb-fr">${strip()}</div>
      <div class="pb-bar">
        <div class="pb-side"><button type="button" class="pb-tool" data-act="flip">${ICON.flip}<span>換鏡頭</span></button><button type="button" class="pb-tool" data-act="file">${ICON.pic}<span>選照片</span></button></div>
        <button type="button" class="pb-shutter" data-act="shoot" aria-label="拍照"><img src="img/pb/shutter.webp" alt="" draggable="false"></button>
        <div class="pb-side"><button type="button" class="pb-tool" data-act="timer" aria-pressed="false">${ICON.timer}<span></span></button></div>
      </div>`;
    syncPick();
    reveal();
  }
  function syncPick() {
    if (st.step !== 'pick') return;
    const n = wins().length;
    if (!q('.pb-shutter')) return;
    q('.pb-top h2').textContent = n > 1 ? `連拍 ${n} 張，現在第 ${Math.min(st.shots.length + 1, n)} 張` : '選一個相框';
    const t = q('[data-act=timer]');
    t.setAttribute('aria-pressed', st.timer);
    t.querySelector('span').textContent = st.timer ? '倒數 3 秒' : '不倒數';
    q('.pb-shutter').disabled = st.busy || st.cam === 'wait';
  }

  const tabs = () => [...(kids.length ? [{ n: '漢堡本人', s: kids }] : []), ...TABS];
  function renderStick() {
    const ts = tabs();
    if (st.tab >= ts.length) st.tab = 0;
    const fr = st.mode === 'frame';
    if (fr) st.cat = catOf(st.f, st.cat);
    $$('[data-mode]', el).forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === st.mode));
    panel.innerHTML = `${fr ? `<div class="pb-fr">${strip()}</div>` : `${chips(ts, st.tab, 'data-tab')}<div class="pb-strip pb-tray">${ts[st.tab].s.map((s, i) => `<button type="button" data-add="${i}" aria-label="${esc(s.n)}"><img src="${s.u}" alt="" draggable="false" loading="lazy"></button>`).join('')}</div>`}
      <p class="pb-tip">${fr ? '照片不用重拍，直接換相框試試看' : '點貼圖加上去，用手指拖曳；兩指可以放大、轉動'}</p>
      <div class="pb-btns"><button type="button" class="btn" data-act="retake">重拍</button><button type="button" class="btn green" data-act="finish">完成</button></div>`;
    reveal();
  }

  const keep = () => (!share ? '照片只留在你的手機，不會上傳' : result?.sent ? '這張照片會出現在現場大螢幕' : '按「分享到大螢幕」才會上傳');
  function renderDone() {
    const how = inApp ? '如果沒有存進相簿，長按上面的照片也可以儲存' : isIOS ? '按「存到手機」後，選「儲存影像」就會進相簿' : /Android/.test(UA) ? '照片會存進手機的「下載」，在相簿也找得到' : '照片會存到「下載」資料夾';
    panel.innerHTML = `<button type="button" class="btn green pb-save" data-act="save">存到手機</button>
      ${share ? `<button type="button" class="btn cheese pb-save" data-act="share">${result?.sent ? '已經分享了，要收回嗎？' : '分享到大螢幕'}</button>` : ''}
      <div class="pb-btns even"><button type="button" class="btn" data-act="edit">改貼圖</button><button type="button" class="btn" data-act="again">再拍一張</button></div>
      <p class="pb-tip">${how}<br>${keep()}</p>`;
  }

  /* ---------- 貼圖 ---------- */
  function drawItems() {
    q('.pb-items').innerHTML = st.items.map((it, k) => `<div class="pb-item" data-k="${k}"><img src="${it.u}" alt="${esc(it.n)}" draggable="false"></div>`).join('');
    st.items.forEach((_, k) => placeItem(k));
    placeSel();
  }
  function placeItem(k) {
    const it = st.items[k];
    const d = $(`.pb-item[data-k="${k}"]`, el);
    if (!d) return;
    Object.assign(d.style, { left: `${it.x * 100}%`, top: `${it.y / ratio() * 100}%`, width: `${it.w * 100}%`, aspectRatio: `1 / ${it.r}`, transform: `translate(-50%, -50%) rotate(${it.a}deg)` });
  }
  function placeSel() {
    const box = q('.pb-sel');
    const it = st.items[st.sel];
    box.classList.toggle('hidden', !it || st.step !== 'stick');
    if (!it) return;
    const sw = stage.clientWidth;
    const sh = stage.clientHeight;
    const w = it.w * sw;
    const h = w * it.r;
    Object.assign(q('.pb-sel i').style, { left: it.x * sw + 'px', top: it.y * sw + 'px', width: w + 8 + 'px', height: h + 8 + 'px', transform: `translate(-50%, -50%) rotate(${it.a}deg)` });
    const rad = it.a * Math.PI / 180;
    const corner = (sx, sy) => {
      const dx = sx * (w / 2 + 6);
      const dy = sy * (h / 2 + 6);
      return [clamp(it.x * sw + dx * Math.cos(rad) - dy * Math.sin(rad), 6, sw - 6), clamp(it.x * 0 + it.y * sw + dx * Math.sin(rad) + dy * Math.cos(rad), 6, sh - 6)];
    };
    [['.pb-del', corner(-1, -1)], ['.pb-spin', corner(1, 1)]].forEach(([s, [x, y]]) => Object.assign(q(s).style, { left: x + 'px', top: y + 'px' }));
  }
  async function addItem(s) {
    let r = 1;
    try { const i = await loadImg(s.u); r = i.naturalHeight / i.naturalWidth; } catch { return; }
    const n = st.items.length;
    let w = s.w || 0.36;
    if (!s.id.startsWith('d') && r > 1.25) w *= 0.8;
    const [sx, sy] = SPOTS[n % SPOTS.length];
    st.items.push({ u: s.u, n: s.n, r, w, a: 0, x: sx, y: st.sy + sy * viewH() });
    st.sel = st.items.length - 1;
    drawItems();
  }

  // 手勢：一指拖曳、兩指放大轉動；沒選貼圖時移動的是照片本身
  const pts = new Map();
  const raw = new Map(); // 螢幕上的 y，捲動長條相框用
  let g = null;
  const pos = (e) => { const r = stage.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.width }; };
  function winAt(p) {
    const i = wins().findIndex(([x, y, w, h]) => p.x * frame().W >= x && p.x * frame().W <= x + w && p.y * frame().W >= y && p.y * frame().W <= y + h);
    return i < 0 ? (wins().length === 1 ? 0 : -1) : i;
  }
  function begin(mode) {
    const p = [...pts.values()];
    const it = st.items[st.sel];
    g = { ...(g || {}), mode, moved: g?.moved || p.length > 1 };
    if (mode === 'scroll') { g.sy = st.sy; g.cy = [...raw.values()][0]; return; }
    if (mode === 'spin') { g.it = { ...it }; g.d = Math.max(0.02, Math.hypot(p[0].x - it.x, p[0].y - it.y)); g.t = Math.atan2(p[0].y - it.y, p[0].x - it.x); return; }
    g.c = p.length > 1 ? { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 } : { ...p[0] };
    if (p.length > 1) { g.d = Math.max(0.02, Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y)); g.t = Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x); }
    if (mode === 'item') g.it = { ...it };
    if (mode === 'photo') { g.wi = g.wi ?? winAt(g.c); const s = st.shots[g.wi]; g.s = s ? { z: s.z, ox: s.ox, oy: s.oy } : null; }
  }
  stage.addEventListener('pointerdown', (e) => {
    if (st.step !== 'stick' || pts.size >= 2) return;
    if (e.target.closest('.pb-del')) return;
    e.preventDefault();
    try { stage.setPointerCapture(e.pointerId); } catch { /* 舊瀏覽器 */ }
    pts.set(e.pointerId, pos(e));
    raw.set(e.pointerId, e.clientY);
    if (pts.size === 2) return begin(st.items[st.sel] ? 'item' : 'photo');
    g = null;
    const d = e.target.closest('.pb-item');
    if (e.target.closest('.pb-spin')) return begin('spin');
    if (d) {
      st.sel = Number(d.dataset.k);
      begin('item');
      placeSel();
    } else begin(st.items[st.sel] && !zoomed() ? 'idle' : zoomed() ? 'scroll' : 'photo');
  });
  stage.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId) || !g) return;
    pts.set(e.pointerId, pos(e));
    if (g.mode === 'scroll') {
      const dy = e.clientY - g.cy;
      if (Math.abs(dy) > 5) g.moved = true;
      if (g.moved) scrollTo(g.sy - dy / stage.clientWidth);
      return;
    }
    const p = [...pts.values()];
    const it = st.items[st.sel];
    if (g.mode === 'spin') {
      it.w = clamp(g.it.w * Math.hypot(p[0].x - it.x, p[0].y - it.y) / g.d, 0.08, 1.4);
      it.a = g.it.a + (Math.atan2(p[0].y - it.y, p[0].x - it.x) - g.t) * 180 / Math.PI;
      placeItem(st.sel); placeSel();
      return;
    }
    const c = p.length > 1 ? { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 } : p[0];
    const dx = c.x - g.c.x;
    const dy = c.y - g.c.y;
    if (Math.hypot(dx, dy) > 0.015) g.moved = true;
    const k = p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) / g.d : 1;
    if (g.mode === 'item' && it) {
      it.x = clamp(g.it.x + dx, 0, 1);
      it.y = clamp(g.it.y + dy, 0, ratio());
      if (p.length > 1) { it.w = clamp(g.it.w * k, 0.08, 1.4); it.a = g.it.a + (Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x) - g.t) * 180 / Math.PI; }
      placeItem(st.sel); placeSel();
    } else if (g.mode === 'photo' && g.s && g.moved) {
      const s = st.shots[g.wi];
      s.z = clamp(g.s.z * k, 1, 4);
      s.ox = g.s.ox * (s.z / g.s.z) + dx * frame().W;
      s.oy = g.s.oy * (s.z / g.s.z) + dy * frame().W;
      redraw();
    }
  });
  const up = (e) => {
    raw.delete(e.pointerId);
    if (!pts.delete(e.pointerId)) return;
    if (pts.size) return begin(g?.mode === 'photo' ? 'photo' : st.items[st.sel] ? 'item' : 'photo');
    if (['idle', 'scroll'].includes(g?.mode) && !g.moved) { st.sel = -1; placeSel(); }
    g = null;
  };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  q('.pb-del').onclick = () => { st.items.splice(st.sel, 1); st.sel = -1; drawItems(); };
  // iOS 會把兩指手勢當成整頁縮放，這裡擋掉
  ['gesturestart', 'gesturechange'].forEach((n) => el.addEventListener(n, (e) => e.preventDefault()));
  stage.addEventListener('touchmove', (e) => { if (st.step === 'stick') e.preventDefault(); }, { passive: false });

  /* ---------- 完成與儲存 ---------- */
  async function finish(btn) {
    if (st.busy) return;
    st.busy = true;
    btn.disabled = true;
    btn.textContent = '合成中…';
    try {
      const { W, H, av } = frame();
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const x = c.getContext('2d');
      drawPhotos(x);
      x.drawImage(await loadImg(frameUrl(frame())), 0, 0, W, H);
      if (av && avatar) {
        const im = await loadImg(avatar);
        x.save();
        x.beginPath();
        x.arc(...av, 0, 7);
        x.clip();
        x.drawImage(im, av[0] - av[2], av[1] - av[2], av[2] * 2, av[2] * 2);
        x.restore();
      }
      for (const it of st.items) {
        const im = await loadImg(it.u);
        const w = it.w * W;
        x.save();
        x.translate(it.x * W, it.y * W);
        x.rotate(it.a * Math.PI / 180);
        x.drawImage(im, -w / 2, -w * it.r / 2, w, w * it.r);
        x.restore();
      }
      const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.93));
      if (!blob) throw new Error('toBlob');
      if (result) URL.revokeObjectURL(result.url);
      const d = new Date();
      const p2 = (n) => String(n).padStart(2, '0');
      result = { blob, url: URL.createObjectURL(blob), name: `漢堡周歲合照_${p2(d.getMonth() + 1)}${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}.jpg` };
      q('.pb-result').src = result.url;
      go('done');
    } catch {
      btn.disabled = false;
      btn.textContent = '再試一次';
    } finally { st.busy = false; }
  }
  async function save() {
    const file = new File([result.blob], result.name, { type: 'image/jpeg' });
    if (isIOS && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') tip('沒有存成功，請長按上面的照片儲存'); }
      return;
    }
    const a = document.createElement('a');
    a.href = result.url;
    a.download = result.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    tip(inApp ? '如果沒有存進相簿，請長按上面的照片儲存' : '已經存到「下載」了！');
  }
  const tip = (t) => { const p = q('.pb-tip'); if (p) p.innerHTML = `<b>${t}</b><br>${keep()}`; };

  /* ---------- 分享到大螢幕 ---------- */
  const sheet = q('.pb-sheet');
  const recall = (k, v) => { try { if (v === undefined) return localStorage.getItem(k) || ''; localStorage.setItem(k, v); } catch { /* 無痕模式 */ } return ''; };
  function askShare() {
    sheet.innerHTML = `<form class="card"><h3>分享到大螢幕</h3>
      <label>名字<input name="who" maxlength="12" autocomplete="off" required value="${esc(share.name || recall('burgerShareName'))}"></label>
      <label>給漢堡的一句話（可以不寫）<textarea name="wish" maxlength="40" rows="2"></textarea></label>
      <p>照片和文字會在現場大螢幕播放，Hank 和 Dia 會下載留念，並在派對後刪除雲端的檔案。</p>
      <div class="pb-btns even"><button type="button" class="btn" data-act="noshare">取消</button><button type="submit" class="btn green">分享</button></div></form>`;
    sheet.classList.remove('hidden');
    $('form', sheet).onsubmit = (e) => { e.preventDefault(); sendShare(e.target); };
  }
  async function sendShare(form) {
    const who = form.who.value.trim();
    const wish = form.wish.value.trim().replace(/\s+/g, ' ');
    if (!who) { form.who.focus(); return; }
    document.activeElement?.blur();
    recall('burgerShareName', who);
    share.name = who;
    const r = result;
    const b = $('[type=submit]', form);
    $$('button, input, textarea', form).forEach((x) => { x.disabled = true; });
    b.textContent = '上傳中…';
    const slow = setTimeout(() => { $('p', form).textContent = '網路有點慢，還在上傳，請不要關掉這個畫面。'; }, 9000);
    try {
      r.sent = await share.send(r.blob, who, wish);
      sheet.classList.add('hidden');
      if (st.step === 'done') { renderDone(); tip('分享成功！看看大螢幕'); }
    } catch (e) {
      console.error(e);
      $$('button, input, textarea', form).forEach((x) => { x.disabled = false; });
      b.textContent = '再試一次';
      $('p', form).innerHTML = `<b class="warn">${{ full: '你已經分享 20 張了，收回一張才能再分享', closed: '主持人目前暫停接收照片' }[e.message] || '沒有上傳成功，請檢查網路後再試一次'}</b>`;
    } finally { clearTimeout(slow); }
  }
  async function undoShare(b) {
    if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = '再按一次：從大螢幕收回'; setTimeout(() => { if (b.isConnected) renderDone(); }, 4000); return; }
    b.disabled = true;
    try { await share.undo(result.sent); result.sent = null; renderDone(); tip('已經收回了'); } catch { renderDone(); tip('沒有收回成功，請再試一次'); }
  }

  /* ---------- 按鈕 ---------- */
  const act = {
    close: () => close(),
    flip: () => { if (st.busy) return; st.facing = st.facing === 'user' ? 'environment' : 'user'; startCam(); },
    recam: () => startCam(),
    timer: () => { st.timer = !st.timer; syncPick(); },
    file: () => q('.pb-file').click(),
    shoot,
    retake: () => { st.shots = []; st.spare = null; go('pick'); },
    again: () => { st.shots = []; st.items = []; st.spare = null; go('pick'); },
    edit: () => go('stick'),
    finish: (b) => finish(b),
    prev: () => stepWin(-1),
    next: () => stepWin(1),
    zoom: () => { st.zoom = !st.zoom; st.sy = 0; fit(); },
    save,
    share: (b) => (result.sent ? undoShare(b) : askShare()),
    noshare: () => sheet.classList.add('hidden'),
  };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.act) act[b.dataset.act](b);
    else if (b.dataset.frame) {
      if (st.busy) return;
      setFrame(b.dataset.frame);
      $$('[data-frame]', panel).forEach((x) => x.setAttribute('aria-pressed', x === b));
      syncPick();
    } else if (b.dataset.cat) {
      st.cat = Number(b.dataset.cat);
      q('.pb-fr').innerHTML = strip();
      reveal();
    } else if (b.dataset.mode) { st.mode = b.dataset.mode; renderStick(); } else if (b.dataset.tab) { st.tab = Number(b.dataset.tab); renderStick(); } else if (b.dataset.add) addItem(tabs()[st.tab].s[Number(b.dataset.add)]);
  });
  q('.pb-file').onchange = (e) => { const f = [...e.target.files]; e.target.value = ''; fromFiles(f); };
  document.addEventListener('visibilitychange', () => {
    if (!opened || st.step !== 'pick') return;
    if (document.hidden) stopCam(); else startCam();
  });

  function open() {
    if (opened) return;
    opened = true;
    el.classList.remove('hidden');
    document.body.classList.add('pb-open');
    if (!q('.pb-frame').getAttribute('src')) setFrame(st.f);
    if (st.step === 'pick') go('pick'); else fit();
  }
  function close() {
    opened = false;
    stopCam();
    pts.clear();
    g = null;
    el.classList.add('hidden');
    document.body.classList.remove('pb-open');
    q('.pb-alert').classList.add('hidden');
    onClose?.();
  }
  return {
    open,
    close,
    // 主持人傳來的真人貼圖：{ r01: { n, img }, …, av: 女兒頭像 }
    setKids(v) {
      const ok = (u) => /^data:image\/(webp|png|jpeg);base64,/.test(u || '');
      avatar = ok(v?.av?.img) ? v.av.img : '';
      placeAvatar();
      const had = kids.length;
      kids = Object.keys(v || {}).filter((k) => k !== 'av').sort().map((k) => ({ id: k, n: v[k].n, u: v[k].img, w: 0.4 })).filter((s) => ok(s.u));
      if (!!had !== !!kids.length && st.step === 'stick') st.tab = had ? 0 : st.tab + 1;
      if (st.step === 'stick' && kids.length !== had && st.mode === 'sticker') renderStick();
    },
    // 房間開放分享時才出現「分享到大螢幕」
    setShare(s) { share = s; if (st.step === 'done' && result) renderDone(); if (!s) sheet.classList.add('hidden'); },
    alert(text) {
      const a = q('.pb-alert');
      a.classList.toggle('hidden', !text || !opened);
      if (text && opened) { a.querySelector('b').textContent = text; if (navigator.vibrate) navigator.vibrate([40, 60, 40]); }
    },
  };
}
