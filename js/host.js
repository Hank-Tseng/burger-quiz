// 主控台：Hank 的筆電接投影機使用
import { connect, isDemo } from './db.js';
import { OPTS, SPEED, MAX_PLAYERS, $, $$, esc, roomPath, rankList, speedBucket, itemGlyph, burgerLogo } from './common.js';
import { computeResults, optionStats } from './scoring.js';
import { downloadExports } from './export.js';

const main = $('#main');
const controls = $('#controls');
$('#logo').innerHTML = burgerLogo(0.6);
if (isDemo) $('#demoBanner').classList.remove('hidden');

const db = await connect();

let game = null;
let flat = [];
const photoFiles = new Map();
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
  if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(e.key)) {
    const b = controls.querySelector('[data-primary]');
    if (b && !b.disabled) { e.preventDefault(); b.click(); }
  }
});

/* ---------------- 設定：載入題庫與照片 ---------------- */
function renderSetup() {
  const saved = localStorage.getItem('burgerHostPin');
  main.innerHTML = `
  <div class="setup">
    <div class="card" style="text-align:center">
      <div class="burger-bounce">${burgerLogo(1.8)}</div>
      <h2 style="margin:.5em 0 .2em">漢堡大挑戰 主控台</h2>
      <div class="muted">${isDemo ? '示範模式：資料只存在這台電腦。開新分頁打開大廳上的網址，就能扮演手機玩家試玩。' : '已連線 Firebase，賓客可以用手機加入。'}</div>
    </div>
    <div class="card step"><div class="step-no">1</div><div style="flex:1">
      <h2>選擇遊戲資料夾</h2>
      <div class="muted">選擇放了 <b>questions.json</b> 和照片的資料夾（例如「漢堡周歲Party」）。照片只在這台電腦讀取並投影，不會上傳。</div>
      <div style="margin-top:.9em;display:flex;gap:.6em;flex-wrap:wrap">
        <label class="btn file-btn">選擇資料夾<input type="file" id="dir" webkitdirectory multiple></label>
        <label class="btn ghost file-btn">只選 questions.json<input type="file" id="qfile" accept=".json,application/json"></label>
      </div>
      <div id="loadInfo" class="muted" style="margin-top:.9em"></div>
    </div></div>
    <div class="card step"><div class="step-no">2</div><div style="flex:1">
      <h2>開房間</h2>
      <div style="display:flex;gap:.6em;flex-wrap:wrap">
        <button class="btn green" id="newRoom" disabled>建立新房間</button>
        ${saved ? `<button class="btn" id="resume" disabled>接續房間 ${esc(saved)}</button>` : ''}
      </div>
      <div class="muted" style="margin-top:.7em">派對中不小心重新整理也沒關係：重新選資料夾後按「接續房間」，進度和分數都還在。</div>
    </div></div>
  </div>`;
  $('#dir').onchange = (e) => loadFiles([...e.target.files]);
  $('#qfile').onchange = (e) => loadFiles([...e.target.files]);
  $('#newRoom').onclick = createRoom;
  if (saved) $('#resume').onclick = () => resumeRoom(saved);
  setControls('');
}

async function loadFiles(files) {
  const info = $('#loadInfo');
  const qf = files.find((f) => f.name.toLowerCase() === 'questions.json');
  if (!qf) {
    const picked = files[0]?.webkitRelativePath?.split('/')[0] || '';
    info.innerHTML = `<span class="warn">${picked ? `你選的是「${esc(picked)}」（${files.length} 個檔案），` : ''}裡面找不到 questions.json</span><br>請選放照片的「漢堡周歲Party」資料夾本身（不是裡面的 GitHub上傳用-burger-quiz）。也可以按「只選 questions.json」直接挑那個檔案。`;
    return;
  }
  try {
    game = JSON.parse(await qf.text());
  } catch (e) {
    info.innerHTML = `<span class="warn">questions.json 格式有誤：${esc(e.message)}</span>`;
    return;
  }
  for (const f of files) if (/\.(jpe?g|png|webp|gif)$/i.test(f.name)) photoFiles.set(f.name, f);
  flat = flatten(game);
  const need = new Set(flat.flatMap((q) => [...(q.photos || []), ...(q.revealPhotos || []), ...(q.items || []).map((i) => i.photo).filter(Boolean)]));
  const missing = [...need].filter((n) => !photoFiles.has(n));
  info.innerHTML = `<span class="ok">✓ 載入 ${game.rounds.length} 個回合、共 ${flat.length} 題</span>　照片 ${need.size - missing.length}/${need.size} 張`
    + (missing.length ? `<br><span class="warn">缺少照片：${missing.map(esc).join('、')}</span>（會顯示空白框，遊戲照樣進行）` : '');
  $('#newRoom').disabled = false;
  const r = $('#resume');
  if (r) r.disabled = false;
}

function flatten(g) {
  const out = [];
  g.rounds.forEach((r, ri) => r.questions.forEach((q, i) => out.push({
    ...q, ri, roundTitle: r.title, roundSub: r.subtitle || '', inRound: i, roundLen: r.questions.length, key: 'q' + out.length,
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
  await db.update(R, {
    meta: { title: game.title || '漢堡大挑戰', subtitle: game.subtitle || '', createdAt: db.TS, total: flat.length },
    state: { phase: 'lobby' },
  });
  localStorage.setItem('burgerHostPin', pin);
  enterRoom({ phase: 'lobby' });
}

async function resumeRoom(p) {
  const h = await db.get(roomPath(p) + '/hostUid');
  if (h !== db.uid) { toast('這個房間不是由這台電腦建立的，請建立新房間'); return; }
  pin = p;
  R = roomPath(p);
  const s = await db.get(R + '/state');
  lastRev = await db.get(R + '/reveal');
  zzLocal = (await db.get(R + '/zz')) || {};
  enterRoom(s || { phase: 'lobby' });
}

function enterRoom(s) {
  $('#pinPill').textContent = 'PIN ' + pin;
  $('#pinPill').classList.remove('hidden');
  $('#countPill').classList.remove('hidden');
  db.on(R + '/players', (v) => { players = v || {}; updateCount(); if (state.phase === 'lobby') renderLobbyWall(); });
  db.on(R + '/scores', (v) => { scores = v || {}; });
  db.on(R + '/roles', (v) => { roles = v || {}; if (state.phase === 'lobby') renderLobbyWall(); });
  db.on(R + '/awards', (v) => { awards = v || {}; });
  state = s;
  render();
}

function updateCount() {
  const n = Object.keys(players).length;
  $('#countPill').textContent = `👥 ${n} 人`;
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
  if (ansUnsub) { ansUnsub(); ansUnsub = null; }
  const p = state.phase;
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
      <div style="font-weight:900;font-size:1.35em">📱 手機掃描加入</div>
      <div class="qr" id="qr"></div>
      <div class="pin-label">房間 PIN</div>
      <div class="pin">${pin}</div>
      <div class="url">${esc(url)}</div>
    </div>
    <div class="card players-card">
      <h2>已加入 <span class="num" id="pcount">0</span><small class="muted" style="font-size:.6em">/ ${MAX_PLAYERS} 人</small></h2>
      <div class="avatar-wall" id="wall"></div>
      <div class="lobby-hint">點一下頭像，可以把 Dia（媽媽）和 Hank（爸爸）標出來，第 5 回合默契題會用到。</div>
    </div>
  </div>`;
  drawQR($('#qr'), url);
  renderLobbyWall();
  updateCount();
  setControls('<button class="btn green" id="start" data-primary>開始遊戲 ▶</button>', { start: () => goTo(0) });
}

function renderLobbyWall() {
  const wall = $('#wall');
  if (!wall) return;
  const list = Object.entries(players).sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0));
  wall.innerHTML = list.map(([uid, p]) => {
    const role = roles.dia === uid ? 'dia' : roles.hank === uid ? 'hank' : '';
    const isNew = !seenChips.has(uid);
    seenChips.add(uid);
    return `<span class="avatar-chip ${isNew ? 'new' : ''} ${role ? 'role-' + role : ''} ${p.online === false ? 'offline' : ''}" data-uid="${esc(uid)}">
      <span class="av">${esc(p.avatar)}</span>${esc(p.name)}${role ? `<span class="role">${role === 'dia' ? 'Dia' : 'Hank'}</span>` : ''}</span>`;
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
  <div class="intro"><div>
    <div class="burger-bounce">${burgerLogo(2.2)}</div>
    <div class="round-no">ROUND ${q.ri + 1} / ${game.rounds.length}</div>
    <h2>${esc(q.roundTitle)}</h2>
    <p>${esc(q.roundSub)}</p>
  </div></div>`;
  setControls('<button class="btn green" id="go" data-primary>開始本回合 ▶</button>', { go: () => ask(state.qi) });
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
    sortItems = await Promise.all(shown.map(async (id) => ({ id, img: await thumb(q.items[ids.indexOf(id)].photo) })));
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
  return setState({ phase: 'question', qi: i, qkey: q.key, startAt: now, endsAt: now + limit }, { question: pub, reveal: null });
}

// 排序題：產生給手機看的小縮圖（正方形 320px），照片原檔不外傳
async function thumb(name) {
  const f = photoFiles.get(name);
  if (!f) return null;
  let bmp;
  try { bmp = await createImageBitmap(f, { imageOrientation: 'from-image' }); } catch (e) { return null; }
  const side = Math.min(bmp.width, bmp.height);
  const c = document.createElement('canvas');
  c.width = c.height = 320;
  c.getContext('2d').drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 320, 320);
  if (bmp.close) bmp.close();
  return c.toDataURL('image/jpeg', 0.72);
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
  return `<div class="q-head">
    <span class="pill">${esc(q.roundTitle)}</span>
    <span class="pill">第 ${q.inRound + 1} / ${q.roundLen} 題</span>
    ${q.double ? '<span class="pill tag-double">雙倍分數 ×2</span>' : ''}
  </div>`;
}

function mediaHTML(q, reveal = false) {
  const names = reveal && q.revealPhotos?.length ? q.revealPhotos : (q.photos || []);
  if (!names.length) {
    return `<div class="q-media"><div class="photo" style="background:transparent;border:0;box-shadow:none"><div class="burger-bounce">${burgerLogo(3.2)}</div></div></div>`;
  }
  const zoom = q.zoom;
  const grid = q.photoLabels && names.length === 4;
  return `<div class="q-media ${grid ? 'grid4' : ''}">${names.map((n, k) => {
    const u = photoUrl(n);
    const lab = q.photoLabels ? `<span class="label ${OPTS[k].cls}">${OPTS[k].key}</span>` : '';
    if (!u) return `<div class="photo missing">缺少照片<br>${esc(n)}${lab}</div>`;
    const st = zoom && k === 0 ? `style="transform-origin:${zoom.x * 100}% ${zoom.y * 100}%;transform:scale(${zoom.scale})"` : '';
    return `<div class="photo"><img class="bg" src="${u}" alt=""><img src="${u}" ${st} data-zoom="${zoom && k === 0 ? 1 : 0}" alt="">${lab}</div>`;
  }).join('')}</div>`;
}

function optsHTML(q, rev) {
  return `<div class="opts">${q.options.map((t, k) => {
    const o = OPTS[k];
    let cls = '';
    if (rev && rev.answer != null) cls = rev.answer === k ? 'right' : 'dim';
    const hank = rev && q.type === 'couple' && rev.hank === k ? '<span class="pill" style="font-size:.55em;margin-left:.4em">Hank 選這個</span>' : '';
    const dia = rev && q.type === 'couple' && rev.answer === k ? '<span class="pill" style="font-size:.55em;margin-left:.4em">Dia 選這個</span>' : '';
    return `<div class="opt ${o.cls} ${cls}"><span class="icon">${o.icon}</span><span class="opt-text">${esc(t)}</span>${dia}${hank}${rev ? `<span class="cnt">${rev.stats?.[k] ?? 0} 人</span>` : ''}</div>`;
  }).join('')}</div>`;
}

function timerHTML() {
  return `<div class="timer"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" fill="#fff" stroke="#f3dcb5" stroke-width="10"/>
    <circle id="tring" cx="50" cy="50" r="44" fill="none" stroke="var(--bun)" stroke-width="10" stroke-linecap="round" stroke-dasharray="276.5" stroke-dashoffset="0"/></svg>
    <span class="t" id="tnum">--</span></div>`;
}

function renderQuestion() {
  const q = flat[state.qi];
  const isSort = q.type === 'sort';
  const bottom = q.type === 'number'
    ? `<div style="margin-top:1em;display:flex;gap:.8em;align-items:center"><span class="pill" style="font-size:1.3em">🎚️ 用手機滑桿作答：${q.min}–${q.max} ${esc(q.unit || '')}</span></div>`
    : isSort
      ? '<div style="margin-top:.8em"><span class="pill" style="font-size:1.25em">👆 在手機上拖曳照片，從最小排到最大，排好按「送出」</span></div>'
      : optsHTML(q, null);
  const media = isSort ? sortGridHTML(q, getSort(q).shown, false) : mediaHTML(q);
  main.innerHTML = `${headHTML(q)}
    <h2 class="q-text">${esc(q.text)}</h2>
    <div class="q-body">${media}
      <div class="q-side">${timerHTML()}<div class="answered-box"><div class="num" id="ansN">0</div><small>人已作答</small></div></div>
    </div>${bottom}`;
  setControls('<button class="btn red" id="stop">提前結束 ⏹</button>', { stop: doReveal });
  ansUnsub = db.on(`${R}/answers/${q.key}`, (v) => {
    curAnswers = v || {};
    const n = Object.keys(curAnswers).length;
    const el = $('#ansN');
    if (el) el.textContent = n;
    const act = activeCount();
    if (act > 0 && n >= act && state.phase === 'question') setTimeout(() => { if (state.phase === 'question') doReveal(); }, 900);
  });
  const total = state.endsAt - state.startAt;
  const step = () => {
    const left = Math.max(0, state.endsAt - db.now());
    const tn = $('#tnum');
    if (tn) tn.textContent = Math.ceil(left / 1000);
    const ring = $('#tring');
    if (ring) ring.setAttribute('stroke-dashoffset', String(276.5 * (1 - left / total)));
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
  main.insertAdjacentHTML('beforeend', `<div class="card couple-pick" id="cp" style="padding:1em;position:fixed;left:50%;bottom:5em;transform:translateX(-50%);z-index:20">
    <b>還沒收到 Dia 的手機作答，請 Dia 直接說出答案，由主控點選：</b>
    <div class="row">Dia：${q.options.map((t, k) => `<button class="btn ${OPTS[k].cls}" style="background:var(--c);box-shadow:0 4px 0 var(--cd)" data-k="${k}">${esc(t)}</button>`).join('')}</div>
  </div>`);
  $$('#cp [data-k]').forEach((b) => { b.onclick = () => { coupleManual.dia = Number(b.dataset.k); $('#cp').remove(); doReveal(); }; });
}

function renderReveal() {
  const q = flat[state.qi];
  const rev = lastRev || {};
  let bottom = '';
  let media = null;
  if (q.type === 'sort') {
    const n = q.items.length;
    const list = (rev.top || []).map((c, i) => `<span class="pill">${i === 0 ? '🏆 ' : ''}${esc(players[c.uid]?.avatar || '')} ${esc(players[c.uid]?.name || '?')}：排對 <b class="num">${c.c}/${n}</b> <span class="num" style="color:var(--lettuce-dark)">+${c.pts}</span></span>`).join('');
    bottom = `<div class="closest-list" style="margin-top:.8em">${list || '<span class="muted">沒有人作答</span>'}</div>`;
    media = sortGridHTML(q, getSort(q).correct, true);
  } else if (q.type === 'number') {
    const list = (rev.closest || []).map((c, i) => `<span class="pill">${i === 0 ? '🏆 ' : ''}${esc(players[c.uid]?.avatar || '')} ${esc(players[c.uid]?.name || '?')}：<b class="num">${c.value}</b> <span class="num" style="color:var(--lettuce-dark)">+${c.pts}</span></span>`).join('');
    bottom = `<div class="number-reveal"><div><div class="muted" style="font-weight:700">正確答案</div><div class="big">${q.answer}<span style="font-size:.35em;color:var(--ink-soft)"> ${esc(q.unit || '')}</span></div></div><div class="closest-list">${list || '<span class="muted">沒有人作答</span>'}</div></div>`;
  } else {
    bottom = optsHTML(q, rev);
  }
  main.innerHTML = `${headHTML(q)}
    <h2 class="q-text">${q.type === 'sort' ? '📅 正確順序' : esc(q.text)}</h2>
    <div class="q-body">${media || mediaHTML(q, true)}
      <div class="q-side"><div class="answered-box"><div class="num">${rev.count ?? 0}</div><small>人作答</small></div>
      ${rev.note ? `<div class="card" style="padding:.8em;font-weight:700;text-align:center">💡 ${esc(rev.note)}</div>` : ''}</div>
    </div>${bottom}`;
  // 放大鏡：從特寫拉遠成全圖
  requestAnimationFrame(() => setTimeout(() => $$('img[data-zoom="1"]').forEach((img) => { img.style.transform = 'scale(1)'; }), 400));
  const i = state.qi;
  const lastInRound = i === flat.length - 1 || flat[i + 1].ri !== flat[i].ri;
  setControls(`<button class="btn ghost" id="board">排行榜</button><button class="btn green" id="next" data-primary>${lastInRound ? '本回合排行榜 ▶' : '下一題 ▶'}</button>`, {
    board: () => setState({ ...state, phase: 'board', back: 'reveal' }),
    next: () => (lastInRound ? setState({ ...state, phase: 'board' }) : goTo(i + 1)),
  });
}

/* ---------------- 排行榜 ---------------- */
function renderBoard() {
  const list = rankList(players, scores);
  const top = list.slice(0, 6);
  const mids = ['lettuce', 'cheese', 'tomato', 'patty'];
  const cls = (k, n) => (k === 0 ? 'bun-top' : k === n - 1 && n > 1 ? 'bun-bottom' : mids[(k - 1) % 4]);
  main.innerHTML = `<div class="board">
    <h2>🍔 目前排行榜</h2>
    ${top.map((p, k) => `<div class="layer ${cls(k, top.length)}" style="animation-delay:${(top.length - k) * 0.12}s">
      <span class="rk">${p.rank}</span><span class="av">${esc(p.avatar)}</span><span class="nm">${esc(p.name)}</span>
      ${scores[p.uid]?.last ? `<span class="delta">+${scores[p.uid].last}</span>` : ''}<span class="sc">${p.total.toLocaleString()}</span></div>`).join('')}
    ${list.length > 6 ? `<div class="muted" style="margin-top:.6em">共 ${list.length} 人參加，其他人的名次請看自己的手機</div>` : ''}
    ${!list.length ? '<div class="muted">還沒有玩家</div>' : ''}
  </div>`;
  const i = state.qi;
  if (state.back === 'reveal') {
    setControls('<button class="btn green" id="back" data-primary>回到題目 ↩</button>', { back: () => setState({ ...state, phase: 'reveal', back: null }) });
    return;
  }
  const isLast = i >= flat.length - 1;
  setControls(`<button class="btn green" id="next" data-primary>${isLast ? '頒獎 🏆' : '下一回合 ▶'}</button>`, { next: () => goTo(i + 1) });
}

/* ---------------- 抓週 ---------------- */
function renderZZ(mode) {
  const q = flat[state.qi];
  const items = q.items;
  main.innerHTML = `${headHTML(q)}
    <h2 class="q-text" style="font-size:2em">${mode === 'bet' ? '🎯 開放下注：' : mode === 'live' ? '👶 抓週進行中：' : '🎉 抓週結果：'}${esc(q.text)}</h2>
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
      const img = it.photo && photoUrl(it.photo) ? `<img src="${photoUrl(it.photo)}" alt="">` : itemGlyph(it);
      return `<div class="zz-item ${mode === 'live' ? 'clickable' : ''} ${isF ? 'first' : ''} ${isS ? 'second' : ''} ${dim ? 'dim' : ''}" data-id="${esc(it.id)}">
        ${isF ? '<span class="badge">🥇 第一個</span>' : isS ? '<span class="badge">🥈 第二個</span>' : ''}
        <span class="cnt">${counts[it.id] || 0}</span><span class="em">${img}</span><span class="nm">${esc(it.name)}</span>
        <span class="bar"><i style="width:${((counts[it.id] || 0) / max) * 100}%"></i></span></div>`;
    }).join('');
    if (mode === 'live') $$('#zzGrid .zz-item').forEach((el) => { el.onclick = () => pickZZ(el.dataset.id); });
    const bt = $('#betTotal');
    if (bt) bt.textContent = total;
  };
  const side = $('#zzSide');
  if (mode === 'bet') {
    side.innerHTML = `<div class="card" style="text-align:center"><h3>已下注</h3><div class="num" id="betTotal" style="font-size:3.4em;font-weight:700;color:var(--tomato)">0</div><div class="muted">人</div></div>
      <div class="card"><h3>怎麼計分？</h3><div class="muted" style="line-height:1.7">押中第一個：1000＋冷門加成，最高 3000 分<br>押中第二個：＋500<br>猜中抓的速度：＋300<br>鎖定前都可以改</div></div>`;
    setControls('<button class="btn red" id="lock" data-primary>鎖定下注 🔒</button>', { lock: () => setState({ ...state, phase: 'zz-live' }) });
  } else if (mode === 'live') {
    side.innerHTML = `<div class="card"><h3>⏱ 抓週計時</h3><div class="stopwatch" id="sw">0.0</div>
        <div style="display:flex;gap:.4em;justify-content:center;flex-wrap:wrap;margin-top:.4em"><button class="btn green" id="swStart">開始抓週</button><button class="btn ghost" id="swRefuse">拒抓</button></div></div>
      <div class="card"><h3>速度</h3><div class="speed-row" id="speedRow"></div>
        <div class="muted" style="margin-top:.6em;line-height:1.6">漢堡抓到東西時，點那一格＝第一個，再點另一格＝第二個。點錯可以按「重選」。</div></div>`;
    $('#swStart').onclick = () => { zzLocal.startAt = db.now(); zzSync(); };
    $('#swRefuse').onclick = () => { zzLocal.first = 'none'; zzLocal.second = null; zzLocal.speed = 3; zzLocal.elapsed = null; zzSync(); };
    setControls('<button class="btn ghost" id="reset">重選</button><button class="btn green" id="pub" data-primary>公布結果 🎉</button>', {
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
    const winners = (rev.winners || []).map((w) => `<div class="w"><span>${esc(players[w.uid]?.avatar || '')} ${esc(players[w.uid]?.name || '?')}</span><span class="num" style="color:var(--lettuce-dark)">+${w.pts}</span></div>`).join('');
    side.innerHTML = `<div class="card"><h3>結果</h3>
        <div style="line-height:1.9;font-weight:700">🥇 第一個：${firstItem ? `${itemGlyph(firstItem)} ${esc(firstItem.name)}（${esc(firstItem.meaning)}）` : '拒抓！'}<br>
        ${firstItem ? `<span class="muted">${rev.firstCount} / ${rev.total} 人押中，每人 +${rev.firstPts}</span><br>` : ''}
        🥈 第二個：${secondItem ? `${itemGlyph(secondItem)} ${esc(secondItem.name)}` : '—'}<br>
        ⏱ 速度：${SPEED[rev.speed] ?? '—'}${rev.elapsed != null ? `（${rev.elapsed.toFixed(1)} 秒）` : ''}</div></div>
      <div class="card"><h3>得分最高</h3><div class="winners">${winners || '<span class="muted">這次沒有人押中，太難猜了！</span>'}</div></div>`;
    setControls('<button class="btn green" id="next" data-primary>最終排行榜 ▶</button>', { next: () => setState({ ...state, phase: 'board' }) });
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
  const pd = (p, k) => (p ? `<div class="pd p${k}"><div class="av">${esc(p.avatar)}</div><div class="nm">${esc(p.name)}</div><div class="sc">${p.total.toLocaleString()} 分</div><div class="block">${k}</div></div>` : '');

  if (view === 'wishes') {
    const ws = Object.entries(players).filter(([, p]) => p.wish);
    main.innerHTML = `<h2 class="q-text">💌 大家給漢堡的祝福 <small class="muted" style="font-size:.45em">點一張選為「最佳祝福獎」</small></h2>
      <div class="wish-wall">${ws.map(([uid, p]) => `<div class="card wish ${awards.bestWish === uid ? 'best' : ''}" data-uid="${esc(uid)}"><div class="who">${esc(p.avatar)} ${esc(p.name)}</div><div>${esc(p.wish)}</div></div>`).join('') || '<div class="muted">還沒有人留下祝福</div>'}</div>`;
    $$('.wish').forEach((el) => {
      el.onclick = async () => { await db.set(R + '/awards/bestWish', el.dataset.uid); awards.bestWish = el.dataset.uid; renderEnd('wishes'); };
    });
    setControls('<button class="btn green" id="back" data-primary>回到頒獎台</button>', { back: () => renderEnd('podium') });
    return;
  }

  main.innerHTML = `<div style="text-align:center"><h2 class="q-text" style="margin:0">🏆 漢堡大挑戰 頒獎台</h2></div>
    <div class="podium">${pd(list[1], 2)}${pd(list[0], 1)}${pd(list[2], 3)}</div>
    <div class="awards">
      <div class="card award"><div class="t">⚡ 最快手</div><div class="v">${fast ? `${esc(players[fast.uid]?.avatar)} ${esc(players[fast.uid]?.name)}` : '—'}</div>${fast ? `<div class="muted num">平均 ${(fast.avg / 1000).toFixed(1)} 秒答對</div>` : ''}</div>
      <div class="card award"><div class="t">💌 最佳祝福</div><div class="v">${best ? `${esc(best.avatar)} ${esc(best.name)}` : '待主控選出'}</div>${best ? `<div class="muted">${esc(best.wish)}</div>` : ''}</div>
    </div>`;
  confetti();
  setControls(`<button class="btn ghost" id="clear">清除房間資料</button><button class="btn" id="exp">匯出紀念檔 ⬇</button><button class="btn green" id="wishes" data-primary>祝福牆 💌</button>`, {
    wishes: () => renderEnd('wishes'),
    exp: exportNow,
    clear: (e) => {
      const b = e.currentTarget;
      if (b.dataset.confirm) { clearRoom(); return; }
      b.dataset.confirm = '1';
      b.textContent = '再按一次：確定刪除（請先匯出）';
      b.classList.add('red');
      setTimeout(() => { if (b.isConnected) { delete b.dataset.confirm; b.textContent = '清除房間資料'; b.classList.remove('red'); } }, 5000);
    },
  });
}

async function exportNow() {
  const room = await db.get(R);
  downloadExports(room, game, flat);
  toast('已下載：作答紀錄、排行榜、紀念冊、完整備份');
}

async function clearRoom() {
  await db.remove(R);
  localStorage.removeItem('burgerHostPin');
  toast('房間資料已刪除');
  setTimeout(() => location.reload(), 1200);
}

function confetti() {
  const box = document.createElement('div');
  box.className = 'confetti';
  const bits = ['🍔', '🎉', '🧀', '🍅', '🥬', '✨', '🎈'];
  for (let i = 0; i < 46; i++) {
    const s = document.createElement('i');
    s.textContent = bits[i % bits.length];
    s.style.left = Math.random() * 100 + 'vw';
    s.style.animationDuration = 2.6 + Math.random() * 2.4 + 's';
    s.style.animationDelay = Math.random() * 1.5 + 's';
    box.appendChild(s);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 7000);
}

renderSetup();
