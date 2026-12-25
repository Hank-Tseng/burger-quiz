// 主控台：Hank 的筆電接投影機使用
import { connect, isDemo } from './db.js';
import { OPTS, SPEED, MAX_PLAYERS, $, $$, esc, roomPath, rankList, speedBucket, avatarImg, itemImg, mascot, trophyImg, roundName, fitText, phrase, confettiBurst } from './common.js';
import { computeResults, optionStats } from './scoring.js';
import { downloadExports } from './export.js';
import { withZZItems } from './zz-items.js?v=10';
import { createWall } from './wall.js?v=13';

const main = $('#main');
const controls = $('#controls');

// 畫面固定以 1280×720 設計，依視窗大小等比縮放
const stage = $('#stage');
const fitStage = () => { stage.style.setProperty('--sc', Math.min(innerWidth / 1280, innerHeight / 720)); };
addEventListener('resize', fitStage);
fitStage();
document.fonts?.ready.then(() => fitAll());
['bg', 'bun-top', 'bun-bottom', 's0', 's1', 's2', 's3', 'timer', 'ring', 'board', 'm-happy', 'm-wow', 'm-win', 'm-sleep'].forEach((n) => { new Image().src = `img/${n}.webp`; });

function fitAll() {
  $$('[data-fit]').forEach((el) => { const [a, b] = el.dataset.fit.split(','); fitText(el, Number(a), Number(b)); });
}
if (isDemo) $('#demoBanner').classList.remove('hidden');

const db = await connect();

let game = null;
let flat = [];
const photoFiles = new Map();
let stickerFiles = []; // 檔名「貼圖_」開頭的真人貼圖，開房間時傳給賓客手機
let avatarFile = null; // 打卡貼文相框的女兒頭像：「頭像_」開頭的檔案，沒有就從「哈哈哈」貼圖裁
const photoUrls = new Map();
let pin = null;
let R = '';
let state = { phase: 'setup' };
let players = {};
let scores = {};
let roles = {};
let awards = {};
let curAnswers = {};
let ansUnsub = null;
let tick = null;
let cycle = null;
let revealing = false;
let coupleManual = {};
let zzLocal = {};
let lastRev = null;
const seenChips = new Set();

const clean = (o) => JSON.parse(JSON.stringify(o));
const activeCount = () => Object.values(players).filter((p) => p.online !== false).length;

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}

function setControls(html, handlers = {}) {
  controls.innerHTML = html;
  for (const [id, fn] of Object.entries(handlers)) {
    const el = document.getElementById(id);
    if (el) el.onclick = fn;
  }
}

// 簡報筆／鍵盤：→、PageDown、空白鍵 = 按主要按鈕
addEventListener('keydown', (e) => {
  if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
  if (wall.isOpen) { if (!(document.activeElement?.tagName === 'BUTTON' && ['Enter', ' '].includes(e.key)) && wall.key(e.key)) e.preventDefault(); return; }
  if (e.key === 'p' || e.key === 'P') { wall.show(); return; }
  if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(e.key)) {
    const b = controls.querySelector('[data-primary]');
    if (b && !b.disabled) { e.preventDefault(); b.click(); }
  }
});

/* ---------------- 照片牆 ---------------- */
const wall = createWall({
  db, stage, toast, drawQR, getAvatar: (uid) => players[uid]?.avatar,
  onCount: (n) => { $$('[data-wall-n]').forEach((x) => { x.textContent = n; }); wallCount = n; },
});
let wallCount = 0;
const wallLabel = () => `照片牆 <span data-wall-n>${wallCount}</span>`;
$('#wallBtn').onclick = () => wall.show();

/* ---------------- 設定：載入題庫與照片 ---------------- */
function renderSetup() {
  const saved = localStorage.getItem('burgerHostPin');
  main.innerHTML = `
  <div class="setup">
    <div class="setup-side">
      ${mascot('happy', 'bounce')}
      <h1>漢堡大挑戰</h1>
      <div class="muted">${isDemo ? '示範模式：資料只存在這台電腦。開新分頁打開大廳上的網址，就能扮演手機玩家試玩。' : '已連線 Firebase，賓客可以用手機加入。'}</div>
    </div>
    <div class="setup-steps">
    <div class="card step"><div class="step-no">1</div><div style="flex:1">
      <h2>選擇遊戲資料夾</h2>
      <div class="muted">選擇放了 <b>questions.json</b> 和照片的資料夾（「漢堡周歲Party上傳用」）。題目照片只在這台電腦讀取；排序題的小圖，以及「貼圖_」「頭像_」開頭的圖會傳到賓客手機，清除房間時一起刪除。</div>
      <div style="margin-top:.9em;display:flex;gap:.6em;flex-wrap:wrap">
        <label class="btn cheese file-btn">選擇資料夾<input type="file" id="dir" webkitdirectory multiple></label>
        <label class="btn white file-btn">只選 questions.json<input type="file" id="qfile" accept=".json,application/json"></label>
      </div>
      <div id="loadInfo" class="muted" style="margin-top:.9em"></div>
    </div></div>
    <div class="card step"><div class="step-no">2</div><div style="flex:1">
      <h2>開房間</h2>
      <div style="display:flex;gap:.6em;flex-wrap:wrap">
        <button class="btn green" id="newRoom" disabled>建立新房間</button>
        ${saved ? `<button class="btn cheese" id="resume" disabled>接續房間 ${esc(saved)}</button>` : ''}
        <button class="btn white" id="rooms">所有房間</button>
      </div>
      <div class="muted" style="margin-top:.7em">派對中不小心重新整理也沒關係：重新選資料夾後按「接續房間」，進度和分數都還在。「所有房間」可以看照片、接續或刪除以前的房間。</div>
    </div></div>
    </div>
  </div>`;
  $('#dir').onchange = (e) => loadFiles([...e.target.files]);
  $('#qfile').onchange = (e) => loadFiles([...e.target.files]);
  $('#newRoom').onclick = createRoom;
  $('#rooms').onclick = renderRooms;
  if (game) loadedInfo();
  if (saved) $('#resume').onclick = () => resumeRoom(saved);
  setControls('');
}

async function loadFiles(files) {
  const info = $('#loadInfo');
  const qs = files.filter((f) => f.name.toLowerCase() === 'questions.json');
  // 選到外層資料夾時，優先用「上傳用」那一份
  const qf = qs.find((f) => /上傳用\//.test(f.webkitRelativePath || '')) || qs[0];
  if (!qf) {
    const picked = files[0]?.webkitRelativePath?.split('/')[0] || '';
    info.innerHTML = `<span class="warn">${picked ? `你選的是「${esc(picked)}」（${files.length} 個檔案），` : ''}裡面找不到 questions.json</span><br>請選「漢堡周歲Party」裡面的「漢堡周歲Party上傳用」資料夾。也可以按「只選 questions.json」直接挑那個檔案。`;
    return;
  }
  try {
    game = JSON.parse(await qf.text());
  } catch (e) {
    info.innerHTML = `<span class="warn">questions.json 格式有誤：${esc(e.message)}</span>`;
    return;
  }
  for (const f of files) if (/\.(jpe?g|png|webp|gif)$/i.test(f.name)) photoFiles.set(f.name, f);
  stickerFiles = files.filter((f) => /^貼圖_.+\.(png|webp|jpe?g)$/i.test(f.name)).sort((a, b) => a.name.localeCompare(b.name));
  avatarFile = files.find((f) => /^頭像_.+\.(png|webp|jpe?g)$/i.test(f.name)) || null;
  flat = flatten(game);
  loadedInfo();
}

function loadedInfo() {
  const info = $('#loadInfo');
  const need = new Set(flat.flatMap((q) => [...(q.photos || []), ...(q.revealPhotos || []), ...(q.items || []).map((i) => i.photo).filter(Boolean)]));
  const missing = [...need].filter((n) => !photoFiles.has(n));
  info.innerHTML = `<span class="ok">✓ 載入 ${game.rounds.length} 個回合、共 ${flat.length} 題</span>　照片 ${need.size - missing.length}/${need.size} 張${stickerFiles.length ? `　真人貼圖 ${stickerFiles.length} 張` : ''}`
    + (missing.length ? `<br><span class="warn">缺少照片：${missing.map(esc).join('、')}</span>（會顯示空白框，遊戲照樣進行）` : '');
  $('#newRoom').disabled = false;
  const r = $('#resume');
  if (r) r.disabled = false;
}

/* ---------------- 所有房間 ---------------- */
let roomTicket = 0;
async function renderRooms() {
  const t = ++roomTicket;
  const shell = (inner, sub = '') => { main.innerHTML = `<div class="rooms"><h2>所有房間</h2><p class="rooms-sub">${sub}</p>${inner}</div>`; };
  const back = () => { roomTicket++; renderSetup(); };
  if (!db.admin) {
    shell(`<div class="card rooms-login"><p>用 Hank 的 Google 帳號登入，就能在任何一台電腦看到全部房間、裡面的照片，也能直接刪除。</p><button class="btn green" id="login">用 Google 登入</button></div>`);
    setControls('<button class="btn white" id="rb">返回</button>', { rb: back });
    $('#login').onclick = async (e) => {
      const b = e.currentTarget;
      b.disabled = true;
      try { await db.login(); renderRooms(); } catch (err) {
        console.error(err);
        b.disabled = false;
        if (!/popup-closed|cancelled/.test(err.code || '')) toast(/popup-blocked/.test(err.code || '') ? '瀏覽器擋住了登入視窗，請允許彈出視窗後再試' : '登入沒有成功，請再試一次');
      }
    };
    return;
  }
  const out = `登入帳號：${esc(db.admin)}`;
  setControls('<button class="btn white" id="lo">登出</button><button class="btn white" id="rr">重新整理</button><button class="btn green" id="rb" data-primary>返回</button>', { rb: back, rr: renderRooms, lo: async () => { await db.logout(); renderRooms(); } });
  shell('<p class="rooms-wait">讀取中…</p>', out);
  let list;
  try {
    const [a, b] = await Promise.all([db.keys('rooms'), db.keys('photos')]);
    list = await Promise.all([...new Set([...a, ...b])].map(async (p) => {
      const [meta, st, pl, ph] = await Promise.all([db.get(`rooms/${p}/meta`), db.get(`rooms/${p}/state`), db.keys(`rooms/${p}/players`), db.keys(`photos/${p}/m`)]);
      return { p, at: meta?.createdAt || 0, total: meta?.total || 0, st, players: pl.length, photos: ph.length, gone: !a.includes(p) };
    }));
  } catch (err) {
    console.error(err);
    if (t !== roomTicket) return;
    shell(`<p class="rooms-wait">${/PERMISSION|permission/.test(`${err.code} ${err.message}`) ? '這個 Google 帳號不是管理者，請登出後換 Hank 的帳號登入。' : '讀取沒有成功，請檢查網路後按「重新整理」。'}</p>`, out);
    return;
  }
  if (t !== roomTicket) return;
  list.sort((x, y) => y.at - x.at);
  const when = (n) => (n ? new Date(n).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '時間不明');
  const phase = (r) => (r.gone ? '只剩照片' : !r.st || r.st.phase === 'lobby' ? '還在大廳' : r.st.phase === 'end' ? '已經結束' : `玩到第 ${(r.st.qi ?? 0) + 1} 題`);
  shell(list.length ? `<div class="rooms-list">${list.map((r) => `<div class="card room-row" data-p="${esc(r.p)}"><b class="pin-no">${esc(r.p)}</b>
      <div class="room-info"><b>${when(r.at)} 開的房間</b><span>${phase(r)}，${r.players} 人加入，${r.photos} 張照片</span></div>
      <button class="btn cheese" data-do="see" ${r.photos ? '' : 'disabled'}>看照片</button>
      <button class="btn green" data-do="go" ${r.gone ? 'disabled' : ''}>接續</button>
      <button class="btn white" data-do="del">刪除</button></div>`).join('')}</div>` : '<p class="rooms-wait">目前沒有任何房間</p>', `${out}，共 ${list.length} 個房間`);
  $$('.room-row').forEach((row) => {
    const r = list.find((x) => x.p === row.dataset.p);
    row.onclick = async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.do === 'see') { wall.start(r.p); wall.show('manage'); }
      if (b.dataset.do === 'go') { if (!game) { toast('請先返回，選好遊戲資料夾再接續'); return; } resumeRoom(r.p); }
      if (b.dataset.do !== 'del') return;
      if (!b.dataset.sure) {
        b.dataset.sure = '1';
        b.textContent = r.photos ? `確定刪除 ${r.photos} 張照片？` : '確定刪除？';
        b.classList.replace('white', 'tomato');
        setTimeout(() => { if (b.isConnected && !b.disabled) { delete b.dataset.sure; b.textContent = '刪除'; b.classList.replace('tomato', 'white'); } }, 5000);
        return;
      }
      b.disabled = true;
      b.textContent = '刪除中…';
      try {
        await wall.clear(r.p);
        await db.remove(roomPath(r.p));
        if (localStorage.getItem('burgerHostPin') === r.p) localStorage.removeItem('burgerHostPin');
        toast(`房間 ${r.p} 已刪除`);
      } catch (err) { console.error(err); toast('沒有刪除成功，請再試一次'); }
      if (t === roomTicket) renderRooms();
    };
  });
}

function flatten(g) {
  const out = [];
  g.rounds.forEach((r, ri) => r.questions.forEach((q, i) => out.push({
    ...withZZItems(q), ri, roundTitle: r.title, roundSub: r.subtitle || '', inRound: i, roundLen: r.questions.length, key: 'q' + out.length,
  })));
  return out;
}

function photoUrl(name) {
  if (!name) return null;
  if (photoUrls.has(name)) return photoUrls.get(name);
  const f = photoFiles.get(name);
  if (!f) return null;
  const u = URL.createObjectURL(f);
  photoUrls.set(name, u);
  return u;
}

/* ---------------- 房間 ---------------- */
async function createRoom() {
  let p;
  for (let t = 0; t < 30; t++) {
    p = String(Math.floor(1000 + Math.random() * 9000));
    if (!(await db.get(roomPath(p) + '/hostUid'))) break;
  }
  pin = p;
  R = roomPath(pin);
  await db.set(R + '/hostUid', db.uid);
  await wall.clear(p).catch(() => {}); // 同一個 PIN 以前留下的照片
  await db.update(R, {
    meta: { title: game.title || '漢堡大挑戰', subtitle: game.subtitle || '', createdAt: db.TS, total: flat.length },
    state: { phase: 'lobby' },
  });
  localStorage.setItem('burgerHostPin', pin);
  enterRoom({ phase: 'lobby' });
}

// 真人貼圖縮小後放進房間，賓客打開相框拍照時才下載；清除房間時跟著刪掉
// 頭像裁成正方形；從貼圖裁時用臉的位置 [中心x, 中心y, 半徑]（比例）
async function makeAvatar() {
  const laugh = stickerFiles.find((f) => /哈哈哈/.test(f.name));
  const src = avatarFile || laugh;
  if (!src) return null;
  const b = await createImageBitmap(src);
  const [cx, cy, k] = avatarFile ? [0.5, 0.5, 0.5] : [0.556, 0.447, 0.151];
  const rad = avatarFile ? Math.min(b.width, b.height) / 2 : b.width * k;
  const c = document.createElement('canvas');
  c.width = c.height = 240;
  const x = c.getContext('2d');
  x.fillStyle = '#ffcdb2';
  x.fillRect(0, 0, 240, 240);
  x.imageSmoothingQuality = 'high';
  x.drawImage(b, b.width * cx - rad, b.height * cy - rad, rad * 2, rad * 2, 0, 0, 240, 240);
  return c.toDataURL('image/webp', 0.88);
}

async function sendStickers() {
  const list = stickerFiles;
  const mark = `${list.length}-${avatarFile ? 1 : 0}`; // 檔案有變才重傳
  if ((!list.length && !avatarFile) || (await db.get(R + '/stickerCount')) === mark) return;
  try {
    await db.remove(R + '/stickers');
    const av = await makeAvatar();
    if (av) await db.set(R + '/stickers/av', { n: '頭像', img: av });
    for (const [i, f] of list.entries()) {
      const bmp = await createImageBitmap(f);
      const k = Math.min(1, 440 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k);
      c.height = Math.round(bmp.height * k);
      const x = c.getContext('2d');
      x.imageSmoothingQuality = 'high';
      x.drawImage(bmp, 0, 0, c.width, c.height);
      const n = f.name.replace(/\.\w+$/, '').replace(/^貼圖_(\d+_)?/, '');
      await db.set(`${R}/stickers/r${String(i + 1).padStart(2, '0')}`, { n, img: c.toDataURL('image/webp', 0.82) });
    }
    await db.set(R + '/stickerCount', mark);
  } catch (e) {
    console.error(e);
    toast('真人貼圖沒有傳成功，遊戲和其他貼圖不受影響');
  }
}

async function resumeRoom(p) {
  const h = await db.get(roomPath(p) + '/hostUid');
  if (h !== db.uid && !db.admin) { toast('這個房間不是由這台電腦建立的，請建立新房間'); return; }
  pin = p;
  R = roomPath(p);
  localStorage.setItem('burgerHostPin', p);
  const s = await db.get(R + '/state');
  lastRev = await db.get(R + '/reveal');
  zzLocal = (await db.get(R + '/zz')) || {};
  enterRoom(s || { phase: 'lobby' });
}

function enterRoom(s) {
  $('#pinPill').textContent = 'PIN ' + pin;
  $('#pinPill').classList.remove('hidden');
  $('#countPill').classList.remove('hidden');
  $('#wallBtn').classList.remove('hidden');
  wall.start(pin);
  db.on(R + '/players', (v) => { players = v || {}; updateCount(); if (state.phase === 'lobby') renderLobbyWall(); });
  db.on(R + '/scores', (v) => { scores = v || {}; });
  db.on(R + '/roles', (v) => { roles = v || {}; if (state.phase === 'lobby') renderLobbyWall(); });
  db.on(R + '/awards', (v) => { awards = v || {}; });
  state = s;
  render();
  sendStickers();
}

function updateCount() {
  const n = Object.keys(players).length;
  $('#countPill').textContent = `${n} 人`;
  const pc = $('#pcount');
  if (pc) pc.textContent = n;
}

async function setState(s, extra = {}) {
  state = s;
  await db.update(R, clean({ state: s, ...extra }));
  render();
}

function render() {
  clearInterval(tick);
  clearInterval(cycle);
  if (ansUnsub) { ansUnsub(); ansUnsub = null; }
  const p = state.phase;
  main.className = '';
  document.body.dataset.phase = p;
  if (p === 'lobby') return renderLobby();
  if (p === 'intro') return renderIntro();
  if (p === 'question') return renderQuestion();
  if (p === 'reveal') return renderReveal();
  if (p === 'board') return renderBoard();
  if (p === 'zz-bet') return renderZZ('bet');
  if (p === 'zz-live') return renderZZ('live');
  if (p === 'zz-reveal') return renderZZ('reveal');
  if (p === 'end') return renderEnd();
  renderSetup();
}

/* ---------------- 大廳 ---------------- */
function joinUrl() {
  const u = new URL('play.html', location.href);
  u.search = '';
  u.hash = '';
  u.searchParams.set('pin', pin);
  if (isDemo) u.searchParams.set('demo', '1');
  return u.toString();
}

function drawQR(el, text) {
  if (typeof qrcode === 'undefined') { el.textContent = text; return; }
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  el.innerHTML = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
}

function renderLobby() {
  const url = joinUrl();
  main.innerHTML = `
  <div class="lobby">
    <div class="card join-card">
      <div class="join-title">手機掃描加入</div>
      <div class="qr" id="qr"></div>
      <div class="pin-label">房間 PIN</div>
      <div class="pin">${pin}</div>
    </div>
    <div class="lobby-side">
      <h1>漢堡大挑戰</h1>
      <div class="lobby-count">已加入 <b id="pcount">0</b> / ${MAX_PLAYERS} 人</div>
      <div class="avatar-wall" id="wall"></div>
      <div class="lobby-hint">點頭像標出 Dia 和 Hank，第 5 回合默契題會用到</div>
      ${mascot('happy', 'lobby-mascot bounce')}
    </div>
  </div>`;
  drawQR($('#qr'), url);
  renderLobbyWall();
  updateCount();
  setControls(`<button class="btn white" id="lw">${wallLabel()}</button><button class="btn green" id="start" data-primary>開始遊戲</button>`, { start: () => goTo(0), lw: () => wall.show() });
}

function renderLobbyWall() {
  const wall = $('#wall');
  if (!wall) return;
  const list = Object.entries(players).sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0));
  wall.className = 'avatar-wall ' + (list.length <= 12 ? 'lg' : list.length <= 28 ? 'md' : 'sm');
  $('.lobby-mascot')?.classList.toggle('hidden', list.length > 6);
  wall.innerHTML = list.map(([uid, p]) => {
    const role = roles.dia === uid ? 'dia' : roles.hank === uid ? 'hank' : '';
    const isNew = !seenChips.has(uid);
    seenChips.add(uid);
    return `<span class="avatar-chip ${isNew ? 'new' : ''} ${role ? 'role-' + role : ''} ${p.online === false ? 'offline' : ''}" data-uid="${esc(uid)}">
      <span class="av">${avatarImg(p.avatar)}</span><span class="nm">${esc(p.name)}</span>${role ? `<span class="role">${role === 'dia' ? 'Dia' : 'Hank'}</span>` : ''}</span>`;
  }).join('');
  $$('.avatar-chip', wall).forEach((el) => { el.onclick = () => cycleRole(el.dataset.uid); });
  updateCount();
}

function cycleRole(uid) {
  const r = { dia: roles.dia || null, hank: roles.hank || null };
  if (r.dia === uid) { r.dia = null; r.hank = uid; }
  else if (r.hank === uid) { r.hank = null; }
  else if (!r.dia) { r.dia = uid; }
  else if (!r.hank) { r.hank = uid; }
  else { r.dia = uid; }
  db.set(R + '/roles', r);
}

/* ---------------- 流程 ---------------- */
function goTo(i) {
  if (i >= flat.length) return finish();
  const q = flat[i];
  const newRound = i === 0 || flat[i - 1].ri !== q.ri;
  if (newRound) {
    return setState({ phase: 'intro', qi: i, ri: q.ri }, {
      question: null, reveal: null,
      roundInfo: { title: q.roundTitle, subtitle: q.roundSub, ri: q.ri, rounds: game.rounds.length },
    });
  }
  return ask(i);
}

function renderIntro() {
  const q = flat[state.qi];
  main.innerHTML = `
  <div class="intro">
    ${mascot(['happy', 'wow', 'wow', 'happy', 'win', 'win'][q.ri % 6], 'bounce')}
    <div class="intro-text">
      <div class="round-no">第 ${q.ri + 1} 回合，共 ${game.rounds.length} 回合</div>
      <h2 data-fit="96,48">${esc(roundName(q.roundTitle))}</h2>
      <p>${esc(q.roundSub)}</p>
    </div>
  </div>`;
  fitAll();
  setControls('<button class="btn green" id="go" data-primary>開始本回合</button>', { go: () => ask(state.qi) });
}

async function ask(i) {
  const q = flat[i];
  curAnswers = {};
  coupleManual = {};
  revealing = false;
  let sortItems = null;
  if (q.type === 'sort') {
    toast('照片準備中…');
    const ids = q.items.map(() => Math.random().toString(36).slice(2, 7));
    let shown = [...ids];
    do { shown.sort(() => Math.random() - 0.5); } while (shown.every((id, k) => id === ids[k]));
    const st = { correct: ids, shown };
    localStorage.setItem(`burgerSort-${pin}-${q.key}`, JSON.stringify(st));
    sortItems = await Promise.all(shown.map(async (id) => ({ id, ...(await thumb(q.items[ids.indexOf(id)].photo)) })));
  }
  const pub = {
    key: q.key, type: q.type, text: q.text, options: q.options || null,
    min: q.min ?? null, max: q.max ?? null, step: q.step ?? null, start: q.start ?? null, unit: q.unit || null,
    double: !!q.double, roundTitle: q.roundTitle, qNo: q.inRound + 1, qTotal: q.roundLen, time: q.time || 20,
    items: q.type === 'zhuazhou' ? q.items.map(({ id, name, emoji, seal, meaning }) => ({ id, name, emoji, seal: !!seal, meaning: meaning || '' })) : sortItems,
  };
  if (q.type === 'zhuazhou') {
    zzLocal = {};
    return setState({ phase: 'zz-bet', qi: i, qkey: q.key }, { question: pub, reveal: null, zz: null });
  }
  const now = db.now();
  const limit = (q.time || 20) * 1000;
  await setState({ phase: 'question', qi: i, qkey: q.key, startAt: now, endsAt: now + limit }, { question: pub, reveal: null });
  if (q.type === 'sort') sendBigPhotos(q);
}

// 排序題：產生給手機看的小縮圖（正方形 320px），照片原檔不外傳
async function thumb(name) {
  const f = photoFiles.get(name);
  if (!f) return { img: null, r: 1 };
  let bmp;
  try { bmp = await createImageBitmap(f, { imageOrientation: 'from-image' }); } catch (e) { return { img: null, r: 1 }; }
  const r = bmp.width / bmp.height;
  const side = Math.min(bmp.width, bmp.height);
  const c = document.createElement('canvas');
  c.width = c.height = 320;
  c.getContext('2d').drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 320, 320);
  if (bmp.close) bmp.close();
  return { img: c.toDataURL('image/jpeg', 0.72), r: Math.round(r * 1000) / 1000 };
}

// 排序題的完整大圖（長邊 960px、不裁切），手機長按放大時才下載；清除房間時一起刪除
async function sendBigPhotos(q) {
  const st = getSort(q);
  if (!st) return;
  const path = `${R}/sortBig/${q.key}`;
  for (const id of st.shown) {
    const f = photoFiles.get(q.items[st.correct.indexOf(id)].photo);
    if (!f) continue;
    try {
      const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' });
      const s = Math.min(1, 960 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * s);
      c.height = Math.round(bmp.height * s);
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(bmp, 0, 0, c.width, c.height);
      if (bmp.close) bmp.close();
      await db.set(`${path}/${id}`, c.toDataURL('image/jpeg', 0.78));
    } catch (e) { console.error(e); } // 傳不出去時手機仍可看小圖
  }
}

function getSort(q) {
  try { return JSON.parse(localStorage.getItem(`burgerSort-${pin}-${q.key}`)); } catch (e) { return null; }
}

function sortGridHTML(q, order, reveal) {
  const st = getSort(q);
  return `<div class="sort-grid">${order.map((id, k) => {
    const idx = st.correct.indexOf(id);
    const it = q.items[idx];
    const u = photoUrl(it.photo);
    return `<div class="sort-cell"><div class="photo">${u ? `<img class="bg" src="${u}" alt=""><img src="${u}" alt="">` : '缺少照片'}</div>
      <span class="sort-no">${k + 1}</span>${reveal ? `<span class="sort-label">${esc(it.label || '')}</span>` : ''}</div>`;
  }).join('')}</div>`;
}

function headHTML(q) {
  return `<div class="q-head"><span>第 ${q.ri + 1} 回合　${esc(roundName(q.roundTitle))}</span>
    ${q.double ? '<span class="tag-double">雙倍分數</span>' : ''}<span class="q-no">${q.inRound + 1} / ${q.roundLen}</span></div>`;
}

// 照片夾在漢堡裡；沒有照片時由小漢堡出場
function mediaHTML(q, reveal = false) {
  const names = reveal && q.revealPhotos?.length ? q.revealPhotos : (q.photos || []);
  if (!names.length) return `<div class="q-mascot">${mascot('wow', 'bounce')}</div>`;
  const zoom = q.zoom;
  return `<div class="burger" id="burger">
    <img class="bun-top" src="img/bun-top.webp" alt="">
    ${names.map((n, k) => {
    const u = photoUrl(n);
    const st = zoom && k === 0 ? `style="transform-origin:${zoom.x * 100}% ${zoom.y * 100}%;transform:scale(${zoom.scale})"` : '';
    return `<div class="pcard ${k ? '' : 'on'}"><div class="ph">${u ? `<img src="${u}" ${st} data-zoom="${zoom && k === 0 ? 1 : 0}" alt="">` : `<span>缺少照片<br>${esc(n)}</span>`}</div></div>`;
  }).join('')}
    <img class="bun-bottom" src="img/bun-bottom.webp" alt=""></div>`;
}

// 依照片比例調整漢堡高度，照片完整露出不裁切；多張照片輪流播放
function layoutBurger() {
  const b = $('#burger');
  if (!b) return;
  const cards = $$('.pcard', b);
  const show = (k) => {
    const im = $('img', cards[k]);
    const ratio = im?.naturalWidth ? im.naturalWidth / im.naturalHeight : 0.75;
    const wide = ratio > 1;
    const w = Math.min(372, 405 * ratio);
    const ht = w / ratio;
    const bottom = wide ? 556 : 578;
    const top = bottom - ht - 26;
    cards.forEach((c, i) => c.classList.toggle('on', i === k));
    Object.assign(cards[k].style, { width: w + 24 + 'px', height: ht + 26 + 'px', top: top + 'px' });
    b.style.setProperty('--top', top - 155 + 'px');
    b.style.setProperty('--bottom', bottom - 503 + 'px');
    b.classList.toggle('wide', wide);
  };
  let cur = 0;
  show(0);
  cards.forEach((c, k) => { const im = $('img', c); if (im && !im.complete) im.onload = () => { if (k === cur) show(k); }; });
  if (cards.length > 1) cycle = setInterval(() => { cur = (cur + 1) % cards.length; show(cur); }, 3500);
}

function optsHTML(q, rev) {
  return `<div class="opts ${q.options.length === 2 ? 'two' : ''}">${q.options.map((t, k) => {
    const o = OPTS[k];
    let cls = '';
    if (rev && rev.answer != null) cls = rev.answer === k ? 'right' : 'dim';
    const who = rev && q.type === 'couple' ? [rev.answer === k ? 'Dia' : '', rev.hank === k ? 'Hank' : ''].filter(Boolean).join('、') : '';
    return `<div class="opt o${k} ${o.cls} ${cls}"><img src="img/s${k}.webp" alt=""><span class="opt-text" data-fit="42,22"><span>${phrase(t)}</span></span>
      ${rev ? `<span class="cnt">${rev.stats?.[k] ?? 0} 人</span>` : ''}${who ? `<span class="who">${who} 選這個</span>` : ''}</div>`;
  }).join('')}</div>`;
}

function timerHTML() {
  return '<div class="timer" id="timer"><img src="img/timer.webp" alt=""><img class="ring" src="img/ring.webp" alt=""><span class="t" id="tnum">--</span></div>';
}

function renderQuestion() {
  const q = flat[state.qi];
  const isSort = q.type === 'sort';
  const count = `<div class="answered">已作答 <b id="ansN">0</b> / <span id="actN">${activeCount()}</span> 人</div>`;
  if (isSort) {
    main.innerHTML = `${headHTML(q)}<h2 class="sort-title">${esc(q.text)}</h2>${sortGridHTML(q, getSort(q).shown, false)}
      ${timerHTML()}<div class="sort-tip">在手機上拖曳照片排順序，按住可以放大看，排好按「送出」</div>${count}`;
    main.className = 'is-sort';
  } else {
    main.innerHTML = `${headHTML(q)}${mediaHTML(q)}<h2 class="q-text" data-fit="56,30"><span>${phrase(q.text)}</span></h2>${timerHTML()}
      ${q.type === 'number' ? `<div class="card num-card"><div>用手機拖動滑桿作答</div><b>${q.min} – ${q.max}</b><div>${esc(q.unit || '')}</div></div>` : optsHTML(q, null)}${count}`;
    main.className = q.type === 'number' ? 'is-number' : q.options?.length === 2 ? 'is-two' : '';
  }
  fitAll();
  layoutBurger();
  setControls('<button class="btn white" id="stop">提前結束</button>', { stop: doReveal });
  ansUnsub = db.on(`${R}/answers/${q.key}`, (v) => {
    curAnswers = v || {};
    const n = Object.keys(curAnswers).length;
    const el = $('#ansN');
    if (el) el.textContent = n;
    const act = activeCount();
    if ($('#actN')) $('#actN').textContent = act;
    if (act > 0 && n >= act && state.phase === 'question') setTimeout(() => { if (state.phase === 'question') doReveal(); }, 900);
  });
  const total = state.endsAt - state.startAt;
  const step = () => {
    const left = Math.max(0, state.endsAt - db.now());
    const tn = $('#tnum');
    if (tn) tn.textContent = Math.ceil(left / 1000);
    const tm = $('#timer');
    if (tm) { tm.style.setProperty('--p', left / total); tm.classList.toggle('hurry', left <= 5000 && left > 0); }
    if (left <= 0) { clearInterval(tick); doReveal(); }
  };
  step();
  tick = setInterval(step, 200);
}

async function doReveal() {
  if (revealing || state.phase !== 'question') return;
  revealing = true;
  clearInterval(tick);
  const q = flat[state.qi];
  const answers = (await db.get(`${R}/answers/${q.key}`)) || {};
  const ctx = { players, startAt: state.startAt };
  if (q.type === 'sort') ctx.correctOrder = getSort(q).correct;
  let hank = null;
  if (q.type === 'couple') {
    ctx.diaAnswer = answers[roles.dia]?.choice ?? coupleManual.dia ?? null;
    hank = answers[roles.hank]?.choice ?? coupleManual.hank ?? null;
    if (ctx.diaAnswer == null) { revealing = false; return askCouple(q); }
  }
  const { results, scores: ns } = computeResults(q, answers, scores, ctx);
  const merged = { ...scores, ...ns };
  for (const p of rankList(players, merged)) if (merged[p.uid]) merged[p.uid].rank = p.rank;
  const rev = {
    type: q.type,
    answer: q.type === 'couple' ? ctx.diaAnswer : q.answer,
    hank,
    stats: q.options ? optionStats(answers, q.options.length) : null,
    note: q.note || null,
    count: Object.keys(answers).length,
    top: q.type === 'sort' ? Object.entries(results).filter(([, r]) => r.answered).sort((a, b) => b[1].c - a[1].c || a[1].ms - b[1].ms).slice(0, 5).map(([uid, r]) => ({ uid, c: r.c, pts: r.pts })) : null,
    closest: q.type === 'number' ? Object.entries(results).filter(([, r]) => r.answered).sort((a, b) => a[1].err - b[1].err).slice(0, 5).map(([uid, r]) => ({ uid, value: r.value, pts: r.pts })) : null,
  };
  lastRev = rev;
  await setState({ ...state, phase: 'reveal' }, { reveal: rev, [`reveals/${q.key}`]: rev, [`results/${q.key}`]: results, scores: merged });
  revealing = false;
}

function askCouple(q) {
  main.insertAdjacentHTML('beforeend', `<div class="card couple-pick" id="cp">
    <b>還沒收到 Dia 的手機作答，請 Dia 直接說出答案，由主控點選：</b>
    <div class="row">Dia：${q.options.map((t, k) => `<button class="btn ${OPTS[k].cls}" data-k="${k}">${esc(t)}</button>`).join('')}</div>
  </div>`);
  $$('#cp [data-k]').forEach((b) => { b.onclick = () => { coupleManual.dia = Number(b.dataset.k); $('#cp').remove(); doReveal(); }; });
}

function renderReveal() {
  const q = flat[state.qi];
  const rev = lastRev || {};
  const person = (uid) => `${avatarImg(players[uid]?.avatar)}<span class="nm">${esc(players[uid]?.name || '?')}</span>`;
  main.className = 'is-reveal';
  if (q.type === 'sort') {
    const n = q.items.length;
    const list = (rev.top || []).slice(0, 4).map((c) => `<div class="mini">${person(c.uid)}<b>${c.c}/${n}</b><i>+${c.pts}</i></div>`).join('');
    main.innerHTML = `${headHTML(q)}<h2 class="sort-title">正確順序是這樣！</h2>${sortGridHTML(q, getSort(q).correct, true)}
      <div class="mini-list row">${list || '<span class="muted">沒有人作答</span>'}</div>`;
    main.className = 'is-sort is-reveal';
  } else {
    let body;
    if (q.type === 'number') {
      const list = (rev.closest || []).map((c) => `<div class="mini">${person(c.uid)}<b>${c.value}</b><i>+${c.pts}</i></div>`).join('');
      body = `<div class="card cheese num-answer"><span>正確答案</span><b>${q.answer}</b><span>${esc(q.unit || '')}</span></div>
        <div class="mini-list">${list || '<span class="muted">沒有人作答</span>'}</div>`;
    } else {
      body = optsHTML(q, rev);
      if (q.options.length === 2) main.className += ' is-two';
    }
    main.innerHTML = `${headHTML(q)}${mediaHTML(q, true)}<h2 class="q-text" data-fit="56,30"><span>${phrase(q.text)}</span></h2>${body}
      ${rev.note ? `<div class="note" data-fit="24,16"><span>${esc(rev.note)}</span></div>` : `<div class="answered">共 <b>${rev.count ?? 0}</b> 人作答</div>`}`;
  }
  fitAll();
  layoutBurger();
  // 放大鏡：從特寫拉遠成全圖
  requestAnimationFrame(() => setTimeout(() => $$('img[data-zoom="1"]').forEach((img) => { img.style.transform = 'scale(1)'; }), 400));
  const i = state.qi;
  const lastInRound = i === flat.length - 1 || flat[i + 1].ri !== flat[i].ri;
  setControls(`<button class="btn white" id="board">排行榜</button><button class="btn green" id="next" data-primary>${lastInRound ? '本回合排行榜' : '下一題'}</button>`, {
    board: () => setState({ ...state, phase: 'board', back: 'reveal' }),
    next: () => (lastInRound ? setState({ ...state, phase: 'board' }) : goTo(i + 1)),
  });
}

/* ---------------- 排行榜 ---------------- */
function renderBoard() {
  const list = rankList(players, scores);
  const top = list.slice(0, 6);
  const Y = [212, 287, 363, 440, 524, 613];
  const mid = state.back === 'reveal';
  main.innerHTML = `<div class="board">
    <img class="board-img" src="img/board.webp" alt="">
    <h2>誰在漢堡<br>最上層？</h2>
    <p>${mid ? '目前戰況' : `第 ${flat[state.qi].ri + 1} 回合結束`}，前 ${Math.min(6, Math.max(1, list.length))} 名</p>
    ${top.map((p, k) => `<div class="layer l${k}" style="top:${Y[k]}px;animation-delay:${(top.length - 1 - k) * 0.28 + 0.15}s">
      <span class="rk">${p.rank}</span><span class="av">${avatarImg(p.avatar)}</span><span class="nm" data-fit="34,18"><span>${esc(p.name)}</span></span>
      <span class="delta">${scores[p.uid]?.last ? `+${scores[p.uid].last.toLocaleString()}` : ''}</span><span class="sc">${p.total.toLocaleString()}</span></div>`).join('')}
    ${list.length > 6 ? `<div class="board-more">共 ${list.length} 人參加<br>自己的名次看手機</div>` : ''}
  </div>`;
  fitAll();
  const i = state.qi;
  if (state.back === 'reveal') {
    setControls('<button class="btn green" id="back" data-primary>回到題目</button>', { back: () => setState({ ...state, phase: 'reveal', back: null }) });
    return;
  }
  const isLast = i >= flat.length - 1;
  setControls(`<button class="btn green" id="next" data-primary>${isLast ? '頒獎' : '下一回合'}</button>`, { next: () => goTo(i + 1) });
}

/* ---------------- 抓週 ---------------- */
function renderZZ(mode) {
  const q = flat[state.qi];
  const items = q.items;
  main.className = 'is-zz';
  main.innerHTML = `${headHTML(q)}
    <h2 class="sort-title">${mode === 'bet' ? esc(q.text) : mode === 'live' ? '抓週進行中，漢堡加油！' : '抓週結果揭曉！'}</h2>
    <div class="zz"><div class="zz-grid" id="zzGrid"></div><div class="zz-side" id="zzSide"></div></div>`;
  const drawGrid = () => {
    const counts = {};
    for (const a of Object.values(curAnswers)) if (a?.first) counts[a.first] = (counts[a.first] || 0) + 1;
    const total = Object.values(curAnswers).filter((a) => a?.first).length;
    const max = Math.max(1, ...Object.values(counts));
    $('#zzGrid').innerHTML = items.map((it) => {
      const isF = zzLocal.first === it.id;
      const isS = zzLocal.second === it.id;
      const dim = mode === 'reveal' && !isF && !isS;
      const img = it.photo && photoUrl(it.photo) ? `<img class="zz-img" src="${photoUrl(it.photo)}" alt="">` : itemImg(it);
      return `<div class="zz-item ${mode === 'live' ? 'clickable' : ''} ${isF ? 'first' : ''} ${isS ? 'second' : ''} ${dim ? 'dim' : ''}" data-id="${esc(it.id)}">
        ${isF ? '<span class="badge">第一個</span>' : isS ? '<span class="badge">第二個</span>' : ''}
        <span class="cnt">${counts[it.id] ? counts[it.id] + ' 人' : ''}</span><span class="em">${img}</span><span class="nm">${esc(it.name)}</span>
        <span class="bar"><i style="width:${((counts[it.id] || 0) / max) * 100}%"></i></span></div>`;
    }).join('');
    if (mode === 'live') $$('#zzGrid .zz-item').forEach((el) => { el.onclick = () => pickZZ(el.dataset.id); });
    const bt = $('#betTotal');
    if (bt) bt.textContent = total;
  };
  const side = $('#zzSide');
  if (mode === 'bet') {
    side.innerHTML = `<div class="card" style="text-align:center"><h3>已下注</h3><div class="bet-total"><b id="betTotal">0</b> / ${activeCount()} 人</div></div>
      <div class="card"><h3>怎麼計分？</h3><div class="muted" >押中第一個：1000 分起，越冷門越高，最高 3000<br>押中第二個：+500<br>猜中速度：+300<br>鎖定前都可以改</div></div>
      <div class="zz-side-hint"><b>手機長按物品</b><br>可以看它代表什麼</div>`;
    setControls('<button class="btn green" id="lock" data-primary>鎖定下注</button>', { lock: () => setState({ ...state, phase: 'zz-live' }) });
  } else if (mode === 'live') {
    side.innerHTML = `<div class="card"><h3>抓週計時</h3><div class="stopwatch" id="sw">0.0</div>
        <div class="sw-btns"><button class="btn green" id="swStart">開始抓週</button><button class="btn tomato" id="swRefuse">拒抓</button></div></div>
      <div class="card"><h3>速度</h3><div class="speed-row" id="speedRow"></div>
        <div class="muted" >抓到時點那一格＝第一個，再點另一格＝第二個</div></div>`;
    $('#swStart').onclick = () => { zzLocal.startAt = db.now(); zzSync(); };
    $('#swRefuse').onclick = () => { zzLocal.first = 'none'; zzLocal.second = null; zzLocal.speed = 3; zzLocal.elapsed = null; zzSync(); };
    setControls('<button class="btn white" id="reset">重選</button><button class="btn green" id="pub" data-primary>公布結果</button>', {
      reset: () => { zzLocal = { startAt: zzLocal.startAt }; zzSync(); },
      pub: publishZZ,
    });
    drawSpeed();
    tick = setInterval(() => {
      const sw = $('#sw');
      if (!sw) return;
      const t = zzLocal.elapsed ?? (zzLocal.startAt ? (db.now() - zzLocal.startAt) / 1000 : 0);
      sw.textContent = zzLocal.first === 'none' ? '拒抓' : t.toFixed(1);
    }, 100);
  } else {
    const rev = lastRev || {};
    const firstItem = items.find((i) => i.id === rev.first);
    const secondItem = items.find((i) => i.id === rev.second);
    const winners = (rev.winners || []).map((w) => `<div class="mini">${avatarImg(players[w.uid]?.avatar)}<span class="nm">${esc(players[w.uid]?.name || '?')}</span><i>+${w.pts}</i></div>`).join('');
    side.innerHTML = `<div class="card zz-result"><h3>${firstItem ? `第一個：${esc(firstItem.name)}` : '漢堡拒抓！'}</h3>
        ${firstItem ? `<div class="big-item">${itemImg(firstItem)}</div><div>${esc(firstItem.meaning)}</div><div class="muted">${rev.firstCount} / ${rev.total} 人押中${rev.firstCount ? `，每人 +${rev.firstPts}` : ''}</div>` : ''}
        <div class="muted">第二個：${secondItem ? esc(secondItem.name) : '—'}<br>速度：${SPEED[rev.speed] ?? '—'}${rev.elapsed != null ? `（${rev.elapsed.toFixed(1)} 秒）` : ''}</div></div>
      <div class="card"><h3>得分最高</h3><div class="winners">${winners || '<span class="muted">這次沒有人押中</span>'}</div></div>`;
    setControls('<button class="btn green" id="next" data-primary>最終排行榜</button>', { next: () => setState({ ...state, phase: 'board' }) });
  }
  ansUnsub = db.on(`${R}/answers/${q.key}`, (v) => { curAnswers = v || {}; drawGrid(); });
  drawGrid();

  function drawSpeed() {
    const row = $('#speedRow');
    if (!row) return;
    row.innerHTML = SPEED.map((s, k) => `<button class="pill ${zzLocal.speed === k ? 'on' : ''}" data-k="${k}">${s}</button>`).join('');
    $$('#speedRow [data-k]').forEach((b) => { b.onclick = () => { zzLocal.speed = Number(b.dataset.k); zzSync(); }; });
  }
  function pickZZ(id) {
    if (!zzLocal.first || zzLocal.first === 'none') {
      zzLocal.first = id;
      zzLocal.elapsed = zzLocal.startAt ? (db.now() - zzLocal.startAt) / 1000 : null;
      zzLocal.speed = zzLocal.elapsed != null ? speedBucket(zzLocal.elapsed) : zzLocal.speed;
    } else if (zzLocal.first === id) {
      zzLocal = { startAt: zzLocal.startAt };
    } else if (zzLocal.second === id) {
      zzLocal.second = null;
    } else {
      zzLocal.second = id;
    }
    zzSync();
  }
  function zzSync() {
    db.set(R + '/zz', clean(zzLocal));
    drawGrid();
    drawSpeed();
  }
  async function publishZZ() {
    if (!zzLocal.first) { toast('請先點選漢堡第一個抓到的物品（或按「拒抓」）'); return; }
    if (zzLocal.speed == null) { toast('請選擇速度'); return; }
    const answers = (await db.get(`${R}/answers/${q.key}`)) || {};
    const { results, scores: ns } = computeResults(q, answers, scores, { players, zz: zzLocal });
    const merged = { ...scores, ...ns };
    for (const p of rankList(players, merged)) if (merged[p.uid]) merged[p.uid].rank = p.rank;
    const bets = Object.values(answers).filter((a) => a?.first);
    const firstCount = bets.filter((a) => a.first === zzLocal.first).length;
    const rev = {
      type: 'zhuazhou', first: zzLocal.first, second: zzLocal.second || null, speed: zzLocal.speed, elapsed: zzLocal.elapsed ?? null,
      total: bets.length, firstCount,
      firstPts: firstCount ? Math.round(1000 + 2000 * (1 - firstCount / (bets.length || 1))) : 0,
      winners: Object.entries(results).filter(([, r]) => r.pts > 0).sort((a, b) => b[1].pts - a[1].pts).slice(0, 12).map(([uid, r]) => ({ uid, pts: r.pts })),
    };
    lastRev = rev;
    await setState({ ...state, phase: 'zz-reveal' }, { reveal: rev, [`reveals/${q.key}`]: rev, [`results/${q.key}`]: results, scores: merged, zz: clean(zzLocal) });
  }
}

/* ---------------- 結束與頒獎 ---------------- */
async function finish() {
  await setState({ ...state, phase: 'end', qi: flat.length - 1 });
}

async function renderEnd(view = 'podium') {
  const list = rankList(players, scores);
  const results = (await db.get(R + '/results')) || {};
  // 最快手：答對題目的平均作答秒數最短（至少答對 3 題）
  const speed = {};
  for (const [key, res] of Object.entries(results)) {
    const q = flat.find((x) => x.key === key);
    if (!q || q.type !== 'choice') continue;
    for (const [uid, r] of Object.entries(res || {})) {
      if (r.correct && r.ms != null) { (speed[uid] ||= []).push(r.ms); }
    }
  }
  const fast = Object.entries(speed).filter(([, a]) => a.length >= 3).map(([uid, a]) => ({ uid, avg: a.reduce((x, y) => x + y, 0) / a.length })).sort((a, b) => a.avg - b.avg)[0];
  const best = awards.bestWish ? players[awards.bestWish] : null;
  const pd = (p, k) => (p ? `<div class="pd p${k}"><div class="av">${avatarImg(p.avatar)}</div><div class="nm">${esc(p.name)}</div><div class="sc">${p.total.toLocaleString()} 分</div><div class="block">${k}</div></div>` : '');

  if (view === 'wishes') {
    const ws = Object.entries(players).filter(([, p]) => p.wish);
    main.innerHTML = `<h2 class="sort-title">大家給漢堡的祝福 <small>點一張選為「最佳祝福獎」</small></h2>
      <div class="wish-wall">${ws.map(([uid, p]) => `<div class="card wish ${awards.bestWish === uid ? 'best' : ''}" data-uid="${esc(uid)}"><div class="who">${avatarImg(p.avatar)}${esc(p.name)}</div><div>${esc(p.wish)}</div></div>`).join('') || '<div class="muted">還沒有人留下祝福</div>'}</div>`;
    $$('.wish').forEach((el) => {
      el.onclick = async () => { await db.set(R + '/awards/bestWish', el.dataset.uid); awards.bestWish = el.dataset.uid; renderEnd('wishes'); };
    });
    setControls('<button class="btn green" id="back" data-primary>回到頒獎台</button>', { back: () => renderEnd('podium') });
    return;
  }

  main.innerHTML = `<h2 class="end-title">恭喜得獎！</h2>${mascot('win', 'end-mascot bounce')}${trophyImg}
    <div class="podium">${pd(list[1], 2)}${pd(list[0], 1)}${pd(list[2], 3)}</div>
    <div class="awards">
      <div class="card award"><div class="t">最快手</div><div class="v">${fast ? `${avatarImg(players[fast.uid]?.avatar)}${esc(players[fast.uid]?.name)}` : '—'}</div>${fast ? `<div class="muted num">平均 ${(fast.avg / 1000).toFixed(1)} 秒答對</div>` : ''}</div>
      <div class="card award"><div class="t">最佳祝福</div><div class="v">${best ? `${avatarImg(best.avatar)}${esc(best.name)}` : '待主控選出'}</div>${best ? `<div class="muted">${esc(best.wish)}</div>` : ''}</div>
    </div>`;
  confettiBurst(70, 2.6);
  setControls(`<button class="btn white" id="clear">清除房間資料</button><button class="btn cheese" id="exp">匯出紀念檔</button><button class="btn cheese" id="ew">${wallLabel()}</button><button class="btn green" id="wishes" data-primary>祝福牆</button>`, {
    wishes: () => renderEnd('wishes'),
    exp: exportNow,
    ew: () => wall.show(),
    clear: (e) => {
      const b = e.currentTarget;
      if (b.dataset.confirm) { clearRoom(); return; }
      b.dataset.confirm = '1';
      b.textContent = wall.unsaved() ? `還有 ${wall.unsaved()} 張照片沒打包，仍要刪除？` : '再按一次：確定刪除（請先匯出）';
      b.classList.replace('white', 'tomato');
      setTimeout(() => { if (b.isConnected) { delete b.dataset.confirm; b.textContent = '清除房間資料'; b.classList.replace('tomato', 'white'); } }, 5000);
    },
  });
}

async function exportNow() {
  const room = await db.get(R);
  delete room.sortBig;
  downloadExports(room, game, flat);
  toast('已下載：作答紀錄、排行榜、紀念冊、完整備份');
}

async function clearRoom() {
  try { await wall.clear(pin); } catch (e) { console.error(e); toast('照片沒有刪除成功，請再按一次'); return; } // 先刪照片，房間還在時才有權限
  await db.remove(R);
  localStorage.removeItem('burgerHostPin');
  toast('房間資料已刪除');
  setTimeout(() => location.reload(), 1200);
}

renderSetup();
