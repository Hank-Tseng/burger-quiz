// 賓客手機頁
import { connect, isDemo } from './db.js';
import { AVATARS, OPTS, SPEED, MAX_PLAYERS, $, $$, esc, roomPath, avatarImg, itemImg, optImg, mascot, trophyImg, roundName, phrase, confettiBurst } from './common.js';
import { createBooth, isLine } from './photo.js?v=9';
import { createShare } from './share.js?v=9';

const main = $('#main');
$('#loading').innerHTML = mascot('happy', 'bounce');

const params = new URLSearchParams(location.search);
let pin = params.get('pin') || '';
let R = '';
let db;
let me = null;
let state = {};
let question = null;
let reveal = null;
let myScore = {};
let myAnswer = null;
let myResult = null;
let zz = null;
let playerCount = 0;
let tick = null;
let ansUnsub = null;
let resUnsub = null;
let pendingSlider = null;
let zzDraft = {};
let sortOrder = null;
let sortCleanup = null;

/* ---------------- 相框拍照 ---------------- */
let booth = null;
function openPhoto() {
  // LINE 內建瀏覽器常常不能用相機或存照片，改用手機的瀏覽器開
  if (isLine) {
    const u = new URL('photo.html', location.href);
    u.searchParams.set('pin', pin);
    u.searchParams.set('openExternalBrowser', '1');
    location.href = u.toString();
    return;
  }
  if (!booth) {
    booth = createBooth();
    db.on(`${R}/stickers`, (v) => booth.setKids(v));
    const share = createShare(db, pin, me?.name);
    db.on(`${R}/share`, (v) => booth.setShare(v === false ? null : share));
  }
  booth.open();
}
document.addEventListener('click', (e) => { if (e.target.closest('[data-photo]')) openPhoto(); });
const photoCard = `<div class="card photo-card"><img src="img/pb/camera.webp" alt=""><div><b>跟漢堡拍張合照</b><button type="button" class="btn green" data-photo>打開相機</button></div></div>`;
function syncPhoto() {
  const busy = ['question', 'zz-bet'].includes(state.phase);
  $('#cam')?.classList.toggle('hidden', busy || !state.phase || ['lobby', 'end'].includes(state.phase));
  booth?.alert(state.phase === 'question' ? '新題目開始了！' : state.phase === 'zz-bet' ? '抓週下注開始了！' : '');
}

// 照片排序：按住拖曳換位置；或點一張、再點另一張互換
// 長按照片放大：先顯示小圖，再換成主控台另外傳來的完整大圖（按住時才下載）
const bigCache = new Map();
function openPeek(id, small, ratio) {
  const box = document.createElement('div');
  box.className = 's-peek';
  box.innerHTML = `<div class="s-peek-card" style="--r:${ratio || 1}"><img src="${small}" alt="放大的照片"></div>`;
  document.body.appendChild(box);
  const img = $('img', box);
  const path = `${R}/sortBig/${state.qkey}/${id}`;
  (async () => {
    for (let k = 0; k < 12 && box.isConnected; k++) {
      try {
        if (!bigCache.has(path)) { const v = await db.get(path); if (v) bigCache.set(path, v); }
      } catch (e) { /* 網路不穩，稍後再試 */ }
      if (bigCache.has(path)) { if (box.isConnected) img.src = bigCache.get(path); return; }
      await new Promise((r) => { setTimeout(r, 700); });
    }
  })();
  return () => box.remove();
}

function enableSort(grid) {
  if (sortCleanup) sortCleanup();
  let drag = null;
  let picked = null;
  let hold = null;
  let closePeek = null;
  const endPeek = () => { clearTimeout(hold); if (closePeek) { closePeek(); closePeek = null; } };
  const renumber = () => $$('.s-item', grid).forEach((el, k) => { el.querySelector('.s-no').textContent = k + 1; });
  const sync = () => { sortOrder.ids = $$('.s-item', grid).map((el) => el.dataset.id); renumber(); };
  grid.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.s-item');
    if (!el || drag) return;
    e.preventDefault();
    const r = el.getBoundingClientRect();
    drag = { el, x0: e.clientX, y0: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false, peeked: false, ghost: null, w: r.width };
    clearTimeout(hold);
    hold = setTimeout(() => {
      if (!drag || drag.moved) return;
      const it = question?.items?.find((i) => i.id === el.dataset.id);
      if (!it?.img) return;
      drag.peeked = true;
      closePeek = openPeek(it.id, it.img, it.r);
      if (navigator.vibrate) navigator.vibrate(15);
    }, 380);
  });
  const onMove = (e) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < (drag.peeked ? 28 : 8)) return; // 放大時手指晃動不算拖曳
    if (!drag.moved) {
      endPeek();
      drag.moved = true;
      if (picked) { picked.classList.remove('picked'); picked = null; }
      const g = drag.el.cloneNode(true);
      g.classList.add('s-ghost');
      g.style.width = g.style.height = drag.w + 'px';
      document.body.appendChild(g);
      drag.ghost = g;
      drag.el.classList.add('s-hole');
    }
    drag.ghost.style.left = e.clientX - drag.dx + 'px';
    drag.ghost.style.top = e.clientY - drag.dy + 'px';
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('.s-item');
    if (over && over !== drag.el && grid.contains(over)) {
      const items = $$('.s-item', grid);
      const from = items.indexOf(drag.el);
      const to = items.indexOf(over);
      grid.insertBefore(drag.el, from < to ? over.nextSibling : over);
      sync();
    }
  };
  const end = () => {
    endPeek();
    if (!drag) return;
    if (drag.peeked && !drag.moved) {
      // 只是放大看，不選取也不移動
    } else if (drag.moved) {
      drag.ghost?.remove();
      drag.el.classList.remove('s-hole');
      if (navigator.vibrate) navigator.vibrate(15);
    } else if (!picked) {
      picked = drag.el;
      picked.classList.add('picked');
    } else if (picked === drag.el) {
      picked.classList.remove('picked');
      picked = null;
    } else {
      const a = picked;
      const b = drag.el;
      const marker = document.createElement('div');
      grid.insertBefore(marker, a);
      grid.insertBefore(a, b);
      grid.insertBefore(b, marker);
      marker.remove();
      a.classList.remove('picked');
      picked = null;
      sync();
    }
    drag = null;
  };
  grid.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('pointermove', onMove);
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
  sortCleanup = () => {
    endPeek();
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerup', end);
    document.removeEventListener('pointercancel', end);
    $$('.s-ghost').forEach((g) => g.remove());
  };
}

try {
  db = await connect();
} catch (e) {
  main.innerHTML = `<div class="center-msg"><h2>連線失敗</h2><p>${esc(e.message)}</p><button class="btn" onclick="location.reload()">重新整理</button></div>`;
  throw e;
}

setupZZPeek();
start();

async function start() {
  if (!/^\d{4}$/.test(pin)) return renderPinForm();
  R = roomPath(pin);
  const meta = await db.get(R + '/meta');
  if (!meta) return renderPinForm('找不到這個房間，請確認 PIN 碼');
  me = await db.get(`${R}/players/${db.uid}`);
  if (me) return goLive();
  renderJoin();
}

function renderPinForm(err = '') {
  main.innerHTML = `<div class="center-msg">${mascot('happy', 'bounce')}<h2>漢堡大挑戰</h2>
    <div class="card join-form" style="width:100%"><div><label>輸入房間 PIN</label>
    <input id="pin" inputmode="numeric" maxlength="4" placeholder="大螢幕上的 4 位數字" value="${esc(pin)}"></div>
    ${err ? `<div class="err">${esc(err)}</div>` : ''}<button class="btn green" id="go">進入</button></div></div>`;
  $('#go').onclick = () => { pin = $('#pin').value.trim(); start(); };
}

function renderJoin(err = '') {
  let av = AVATARS[Math.floor(Math.random() * AVATARS.length)];
  main.innerHTML = `<div class="join-head">${mascot('happy', 'bounce')}<h2>歡迎來到<br>漢堡的周歲趴！</h2></div>
  <div class="card join-form">
    <div><label>你的暱稱</label><input id="name" maxlength="12" placeholder="例如：阿姨小美" autocomplete="nickname"></div>
    <div><label>選一個漢堡配料當頭像</label><div class="avatar-pick" id="avs">${AVATARS.map((a) => `<button type="button" data-a="${a}" class="${a === av ? 'on' : ''}">${avatarImg(a)}</button>`).join('')}</div></div>
    <div><label>給漢堡的一句祝福 <span class="hint">（會收進周歲紀念冊，可不填）</span></label><textarea id="wish" maxlength="60" placeholder="漢堡生日快樂！"></textarea></div>
    ${err ? `<div class="err">${esc(err)}</div>` : ''}
    <button class="btn green" id="join" style="font-size:1.25rem">加入遊戲</button>
  </div>`;
  $$('#avs button').forEach((b) => { b.onclick = () => { av = b.dataset.a; $$('#avs button').forEach((x) => x.classList.toggle('on', x === b)); }; });
  $('#join').onclick = async () => {
    const name = $('#name').value.trim();
    const wish = $('#wish').value.trim();
    if (!name) return renderJoinErr('請輸入暱稱');
    $('#join').disabled = true;
    const ps = (await db.get(R + '/players')) || {};
    if (Object.keys(ps).length >= MAX_PLAYERS && !ps[db.uid]) return renderJoinErr(`人數已滿（${MAX_PLAYERS} 人），請和身邊的人一起玩！`);
    if (Object.values(ps).some((p) => p.name === name)) return renderJoinErr('這個暱稱已經有人用了，換一個吧');
    me = { name, avatar: av, wish, joinedAt: db.TS, online: true };
    await db.set(`${R}/players/${db.uid}`, me);
    localStorage.setItem('burgerPin', pin);
    goLive();
  };
  function renderJoinErr(m) {
    const n = $('#name').value; const w = $('#wish').value;
    renderJoin(m);
    $('#name').value = n; $('#wish').value = w;
    $$('#avs button').forEach((x) => x.classList.toggle('on', x.dataset.a === av));
  }
}

function goLive() {
  $('#me').innerHTML = `${avatarImg(me.avatar)}<span>${esc(me.name)}</span>`;
  $('#score').classList.remove('hidden');
  db.onConnection((c) => {
    if (!c) return;
    db.set(`${R}/players/${db.uid}/online`, true);
    db.onDisconnectSet(`${R}/players/${db.uid}/online`, false);
  });
  db.on(`${R}/players`, (v) => { playerCount = Object.keys(v || {}).length; if (state.phase === 'lobby') render(); });
  db.on(`${R}/scores/${db.uid}`, (v) => { myScore = v || {}; $('#score').textContent = (myScore.total || 0).toLocaleString(); });
  db.on(`${R}/question`, (v) => {
    const stale = !question || question.key !== v?.key;
    question = v;
    if (v && stale && v.key === state.qkey && ['question', 'zz-bet'].includes(state.phase)) render();
  });
  db.on(`${R}/reveal`, (v) => { reveal = v; if (state.phase === 'reveal' || state.phase === 'zz-reveal') render(); });
  db.on(`${R}/zz`, (v) => { zz = v; if (state.phase === 'zz-live') render(); });
  db.on(`${R}/state`, (v) => {
    const prevKey = state.qkey;
    const prevPhase = state.phase;
    if (!v) { main.innerHTML = '<div class="center-msg">' + mascot('happy') + '<h2>遊戲已結束</h2><p>謝謝你來參加漢堡的周歲趴！</p></div>'; state = {}; return; }
    state = v;
    if (state.qkey !== prevKey) { myAnswer = null; myResult = null; pendingSlider = null; zzDraft = {}; watchAnswer(); }
    if (state.phase !== prevPhase || state.qkey !== prevKey) { setTimeout(render, 60); syncPhoto(); }
  });
  db.on(`${R}/meta`, (v) => { if (!v) main.innerHTML = '<div class="center-msg"><h2>遊戲已結束</h2><p>謝謝你來參加漢堡的周歲趴！</p></div>'; });
}

function watchAnswer() {
  if (ansUnsub) ansUnsub();
  if (resUnsub) resUnsub();
  ansUnsub = resUnsub = null;
  if (!state.qkey) return;
  ansUnsub = db.on(`${R}/answers/${state.qkey}/${db.uid}`, (v) => {
    const had = myAnswer;
    myAnswer = v;
    if (state.phase === 'question' && !!had !== !!v) render();
    if (state.phase === 'zz-bet' && v && !Object.keys(zzDraft).length) { zzDraft = { ...v }; render(); }
  });
  resUnsub = db.on(`${R}/results/${state.qkey}/${db.uid}`, (v) => { myResult = v; if (state.phase === 'reveal' || state.phase === 'zz-reveal') render(); });
}

function render() {
  clearInterval(tick);
  $$('.s-peek').forEach((el) => el.remove());
  if (!['reveal', 'zz-reveal', 'end'].includes(state.phase)) $$('.confetti').forEach((c) => c.remove());
  const p = state.phase;
  if (p === 'lobby') return renderWait('你已加入！', `等主持人開始遊戲… 目前 ${playerCount} 人`, true);
  if (p === 'intro') return renderIntro();
  if (p === 'question') return renderQuestion();
  if (p === 'reveal') return renderResult();
  if (p === 'board') return renderBoard();
  if (p === 'zz-bet') return renderZZBet();
  if (p === 'zz-live') return renderZZLive();
  if (p === 'zz-reveal') return renderResult();
  if (p === 'end') return renderEnd();
  renderWait('準備中…', '');
}

function renderWait(title, sub, photo = false) {
  main.innerHTML = `<div class="center-msg ${photo ? 'with-photo' : ''}"><div class="big-av bounce">${avatarImg(me.avatar)}</div><h2>${esc(title)}</h2><p>${esc(sub)}</p>${photo ? photoCard : ''}</div>`;
}

function renderIntro() {
  main.innerHTML = `<div class="center-msg">${mascot('happy', 'bounce')}<h2>${esc(roundName(question?.roundTitle))}</h2><p>看大螢幕，準備作答！</p></div>`;
  // 回合標題存在 roundInfo
  db.get(R + '/roundInfo').then((ri) => {
    if (ri && state.phase === 'intro') main.innerHTML = `<div class="center-msg">${mascot(['happy', 'wow', 'wow', 'happy', 'win', 'win'][(ri.ri || 0) % 6], 'bounce')}<div class="round-no">第 ${(ri.ri || 0) + 1} 回合</div><h2>${esc(roundName(ri.title))}</h2><p>${esc(ri.subtitle || '')}</p><p><b>看大螢幕，準備作答！</b></p></div>`;
  });
}

function timeLeft() { return Math.max(0, Math.ceil(((state.endsAt || 0) - db.now()) / 1000)); }

function startTimer() {
  const upd = () => {
    const el = $('#ptimer');
    if (!el) return;
    const t = timeLeft();
    el.querySelector('span').textContent = t;
    const total = (state.endsAt || 0) - (state.startAt || 0);
    el.style.setProperty('--p', total > 0 ? Math.max(0, Math.min(1, ((state.endsAt || 0) - db.now()) / total)) : 0);
    el.classList.toggle('hurry', t <= 5 && t > 0);
    if (t <= 0) { $$('.p-opt, #sendNum, #sendSort').forEach((b) => { b.disabled = true; }); }
  };
  upd();
  tick = setInterval(upd, 250);
}

async function renderQuestion() {
  if (!question || question.key !== state.qkey) question = await db.get(R + '/question');
  const q = question;
  if (!q) return renderWait('準備中…', '');
  const head = `<div class="p-q-meta"><span>${esc(roundName(q.roundTitle))}</span>${q.double ? '<span class="tag-double">雙倍分數</span>' : ''}<span>${q.qNo} / ${q.qTotal}</span></div>
    <div class="p-q-head"><div class="p-q-text">${phrase(q.text)}</div><div class="p-timer" id="ptimer"><img src="img/disc.webp" alt=""><img class="ring" src="img/disc-ring.webp" alt=""><span></span></div></div>`;
  if (myAnswer && q.type === 'sort') {
    main.innerHTML = `${head}<div class="center-msg">${mascot('happy', 'bounce')}<h2>排序已送出！</h2><p>看大螢幕等揭曉…</p></div>`;
    startTimer();
    return;
  }
  if (myAnswer) {
    const txt = q.type === 'number' ? `${myAnswer.value} ${q.unit || ''}` : (q.options?.[myAnswer.choice] ?? '');
    main.innerHTML = `${head}<div class="center-msg">${q.type === 'number' ? mascot('happy', 'bounce') : `<div class="big-av bounce">${optImg(myAnswer.choice)}</div>`}<h2>已送出！</h2><p>你的答案：<b>${esc(txt)}</b></p><p>看大螢幕等揭曉…</p></div>`;
    startTimer();
    return;
  }
  if (timeLeft() <= 0) {
    main.innerHTML = `${head}<div class="center-msg">${mascot('sleep')}<h2>時間到！</h2><p>這題來不及作答，下一題加油！</p></div>`;
    return;
  }
  if (q.type === 'sort') {
    if (!sortOrder || sortOrder.key !== q.key) sortOrder = { key: q.key, ids: q.items.map((i) => i.id) };
    const imgs = Object.fromEntries(q.items.map((i) => [i.id, i.img]));
    main.innerHTML = `${head}<div class="sort-hint">拖曳照片排順序：<b>1 號最小</b>，<b>12 號最大</b>（點兩張也可以互換）</div>
      <div class="zz-hint"><i aria-hidden="true"></i><span><b>按住</b>照片，可以放大看</span></div>
      <div class="p-sort" id="psort">${sortOrder.ids.map((id, k) => `<div class="s-item" data-id="${esc(id)}"><img src="${imgs[id] || ''}" alt="" draggable="false"><span class="s-no">${k + 1}</span></div>`).join('')}</div>
      <button class="btn green" id="sendSort" style="font-size:1.15rem">送出排序</button>`;
    enableSort($('#psort'));
    $('#sendSort').onclick = () => submit({ order: sortOrder.ids });
    startTimer();
    return;
  }
  if (q.type === 'number') {
    const val = pendingSlider ?? q.start ?? q.min;
    main.innerHTML = `${head}<div class="card slider-box">
      <div class="val"><span id="nv">${val}</span><span class="unit">${esc(q.unit || '')}</span></div>
      <input type="range" id="rng" min="${q.min}" max="${q.max}" step="${q.step || 1}" value="${val}">
      <div class="range"><span>${q.min}</span><span>${q.max}</span></div>
      <div class="nudge"><button class="btn white" data-d="-1">－</button><button class="btn white" data-d="1">＋</button></div>
      <button class="btn green" id="sendNum" style="font-size:1.2rem">送出答案</button></div>`;
    const rng = $('#rng');
    const show = () => { pendingSlider = Number(rng.value); $('#nv').textContent = rng.value; };
    rng.oninput = show;
    const nstep = (q.step || 1) * ((q.max - q.min) / (q.step || 1) > 200 ? 2 : 1);
    $$('.nudge [data-d]').forEach((b) => { b.onclick = () => { rng.value = Number(rng.value) + Number(b.dataset.d) * nstep; show(); }; });
    $('#sendNum').onclick = () => submit({ value: Number(rng.value) });
  } else {
    const n = q.options.length;
    main.innerHTML = `${head}<div class="p-opts ${n === 2 ? 'n2' : ''}">${q.options.map((t, k) => `<button class="p-opt ${OPTS[k].cls}" data-k="${k}">${optImg(k)}<span>${phrase(t)}</span></button>`).join('')}</div>`;
    $$('.p-opt').forEach((b) => { b.onclick = () => submit({ choice: Number(b.dataset.k) }); });
  }
  startTimer();
}

async function submit(ans) {
  if (timeLeft() <= 0) return;
  $$('.p-opt, #sendNum, #sendSort').forEach((b) => { b.disabled = true; });
  try {
    await db.set(`${R}/answers/${state.qkey}/${db.uid}`, { ...ans, at: db.TS });
    if (navigator.vibrate) navigator.vibrate(30);
  } catch (e) {
    main.insertAdjacentHTML('beforeend', '<div class="err" style="text-align:center">送出失敗（可能已超過時間）</div>');
  }
}

function rankLine() {
  return myScore.rank ? `目前第 <b>${myScore.rank}</b> 名・總分 <b class="num">${(myScore.total || 0).toLocaleString()}</b>` : '';
}

async function renderResult() {
  const r = myResult;
  const q = question;
  if (!r || !r.answered) {
    main.innerHTML = `<div class="center-msg">${mascot('sleep')}<h2>這題沒有作答</h2><div class="rank-line">${rankLine()}</div></div>`;
    return;
  }
  let big = mascot(r.correct ? 'win' : 'sad', r.correct ? 'bounce' : '');
  let title = r.correct ? '答對了！' : '可惜！';
  let sub = '';
  if (q?.type === 'number') {
    big = r.closest ? trophyImg : mascot(r.pts > 0 ? 'happy' : 'sad');
    title = r.closest ? '最接近的就是你！' : r.pts > 0 ? '很接近了！' : '差有點多～';
    sub = `你猜 <b class="num">${r.value}</b>，答案是 <b class="num">${reveal?.answer ?? ''}</b> ${esc(q.unit || '')}`;
  } else if (q?.type === 'sort') {
    big = r.correct ? trophyImg : mascot(r.c >= r.n / 2 ? 'happy' : 'sad');
    title = r.correct ? '全部排對！太強了！' : `排對 ${r.c} / ${r.n} 張`;
    sub = '正確順序看大螢幕！';
  } else if (q?.type === 'couple') {
    title = r.correct ? '跟 Dia 心有靈犀！' : '跟 Dia 想的不一樣～';
  } else if (q?.type === 'zhuazhou') {
    big = mascot(r.hitFirst ? 'win' : r.pts > 0 ? 'happy' : 'sad', r.hitFirst ? 'bounce' : '');
    title = r.hitFirst ? '押中了！太神啦！' : r.pts > 0 ? '有猜中一部分！' : '沒押中～';
    const parts = [];
    if (r.hitFirst) parts.push(`第一個 +${r.firstPts}`);
    if (r.hitSecond) parts.push('第二個 +500');
    if (r.hitSpeed) parts.push('速度 +300');
    sub = parts.join('・');
  } else if (r.correct && r.bonus) {
    sub = `連續答對 ${r.streak} 題，加分 +${r.bonus}`;
  } else if (!r.correct && q?.options && reveal?.answer != null) {
    sub = `正確答案：<b>${esc(q.options[reveal.answer])}</b>`;
  }
  main.innerHTML = `<div class="center-msg">${big}<h2>${title}</h2>
    <div class="result-pts ${r.pts ? 'plus' : 'zero'}">+${r.pts}</div>${sub ? `<p>${sub}</p>` : ''}<div class="rank-line">${rankLine()}</div></div>`;
  if (r.correct && r.pts) burst();
}

function renderBoard() {
  main.innerHTML = `<div class="center-msg">${mascot('wow', 'bounce')}<h2>排行榜看大螢幕！</h2><div class="rank-line">${rankLine()}</div></div>`;
}

async function renderZZBet() {
  if (!question || question.key !== state.qkey) question = await db.get(R + '/question');
  const q = question;
  const d = zzDraft;
  const grid = (key, other) => `<div class="p-zz-grid">${q.items.map((it) => {
    const on = d[key] === it.id;
    const taken = other && d[other] === it.id;
    return `<button data-key="${key}" data-id="${esc(it.id)}" class="${on ? (key === 'first' ? 'on1' : 'on2') : ''} ${taken ? 'taken' : ''}" ${taken ? 'aria-disabled="true"' : ''}>
      ${on ? `<span class="b">${key === 'first' ? '第一' : '第二'}</span>` : ''}<span class="em">${itemImg(it)}</span>${esc(it.name)}</button>`;
  }).join('')}</div>`;
  const saved = myAnswer && myAnswer.first === d.first && myAnswer.second === d.second && myAnswer.speed === d.speed;
  main.innerHTML = `<div class="p-q-text">猜猜漢堡會抓到什麼？</div>
    <div class="zz-hint"><i aria-hidden="true"></i><span><b>長按</b>物品，看看它代表什麼</span></div>
    <div class="step-title"><span class="n">1</span>第一個抓到的（最高 3000 分）</div>${grid('first', null)}
    <div class="step-title"><span class="n">2</span>第二個抓到的（+500）</div>${grid('second', 'first')}
    <div class="step-title"><span class="n">3</span>多快抓到第一個？（+300）</div>
    <div class="speed-pick">${SPEED.map((s, k) => `<button data-speed="${k}" class="${d.speed === k ? 'on' : ''}">${s}</button>`).join('')}</div>
    <button class="btn green" id="bet" style="font-size:1.15rem" ${d.first && d.speed != null ? '' : 'disabled'}>${saved ? '已下注（鎖定前可以改）' : '送出下注'}</button>`;
  $$('[data-key]').forEach((b) => {
    b.onclick = () => {
      if (b.classList.contains('taken')) return;
      const k = b.dataset.key;
      zzDraft[k] = zzDraft[k] === b.dataset.id ? null : b.dataset.id;
      if (k === 'first' && zzDraft.second === zzDraft.first) zzDraft.second = null;
      renderZZBet();
    };
  });
  $$('[data-speed]').forEach((b) => { b.onclick = () => { zzDraft.speed = Number(b.dataset.speed); renderZZBet(); }; });
  $('#bet').onclick = async () => {
    await db.set(`${R}/answers/${state.qkey}/${db.uid}`, { first: zzDraft.first, second: zzDraft.second || null, speed: zzDraft.speed, at: db.TS });
    if (navigator.vibrate) navigator.vibrate(30);
  };
}

// 長按物品：顯示代表的意涵（不會選到，放開後再停留一下）
function setupZZPeek() {
  let timer = null;
  let hideTimer = null;
  let tip = null;
  let fired = false;
  let x0 = 0;
  let y0 = 0;
  const hide = () => { clearTimeout(hideTimer); tip?.remove(); tip = null; };
  const show = (el) => {
    const it = question?.items?.find((i) => i.id === el.dataset.id);
    if (!it?.meaning) return;
    fired = true;
    hide();
    tip = document.createElement('div');
    tip.className = 'zz-tip';
    tip.setAttribute('role', 'status');
    tip.innerHTML = `<b>${esc(it.name)}</b><span>${esc(it.meaning)}</span>`;
    document.body.appendChild(tip);
    const r = el.getBoundingClientRect();
    const w = tip.offsetWidth;
    const left = Math.max(10, Math.min(innerWidth - w - 10, r.left + r.width / 2 - w / 2));
    const below = r.top - tip.offsetHeight - 12 < 8;
    tip.classList.toggle('below', below);
    tip.style.left = left + 'px';
    tip.style.top = (below ? r.bottom + 12 : r.top - tip.offsetHeight - 12) + 'px';
    tip.style.setProperty('--ax', r.left + r.width / 2 - left + 'px');
    if (navigator.vibrate) navigator.vibrate(15);
  };
  const release = () => {
    clearTimeout(timer);
    if (tip) { clearTimeout(hideTimer); hideTimer = setTimeout(hide, 1500); }
  };
  main.addEventListener('pointerdown', (e) => {
    clearTimeout(timer);
    fired = false;
    hide();
    const el = e.target.closest('.p-zz-grid button');
    if (!el) return;
    x0 = e.clientX;
    y0 = e.clientY;
    timer = setTimeout(() => { if (el.isConnected) show(el); }, 400);
  });
  document.addEventListener('pointermove', (e) => { if (!fired && Math.hypot(e.clientX - x0, e.clientY - y0) > 10) clearTimeout(timer); });
  document.addEventListener('pointerup', release);
  document.addEventListener('pointercancel', release);
  window.addEventListener('scroll', hide, { passive: true, capture: true });
  main.addEventListener('contextmenu', (e) => { if (e.target.closest('.p-zz-grid')) e.preventDefault(); });
  main.addEventListener('click', (e) => {
    if (fired && e.target.closest('.p-zz-grid')) { e.preventDefault(); e.stopPropagation(); }
    fired = false;
  }, true);
}

function renderZZLive() {
  const q = question;
  const item = (id) => q?.items?.find((i) => i.id === id);
  const a = myAnswer;
  const firstNow = zz?.first;
  let live = `${mascot('wow', 'bounce')}<h2>看漢堡抓什麼！</h2>`;
  if (firstNow === 'none') live = `${mascot('win')}<h2>漢堡拒抓了！</h2>`;
  else if (firstNow) {
    const it = item(firstNow);
    live = `<div class="big-av">${itemImg(it)}</div><h2>漢堡抓到了${esc(it?.name || '')}！</h2>${a?.first === firstNow ? '<p class="hit">你押中了！</p>' : ''}`;
  }
  main.innerHTML = `<div class="center-msg">${live}</div>
    <div class="card my-bet"><b>你的下注</b>
      ${a ? `<div class="row"><span>第一個</span><span>${itemImg(item(a.first))}${esc(item(a.first)?.name || '—')}</span></div>
      <div class="row"><span>第二個</span><span>${a.second ? `${itemImg(item(a.second))}${esc(item(a.second)?.name)}` : '—'}</span></div>
      <div class="row"><span>速度</span><span>${SPEED[a.speed] ?? '—'}</span></div>` : '<div class="muted">這回合沒有下注</div>'}
    </div>`;
}

function renderEnd() {
  const top3 = myScore.rank && myScore.rank <= 3;
  main.innerHTML = `<div class="center-msg with-photo">${top3 ? trophyImg : mascot('happy', 'bounce')}
    <h2>${top3 ? '恭喜上台領獎！' : '遊戲結束！'}</h2><div class="rank-line">${rankLine()}</div>
    <p style="margin-top:1em">謝謝你來參加漢堡的周歲趴</p>${photoCard}</div>`;
  if (top3) burst();
}

function burst() { confettiBurst(36); }

if (isDemo) document.title = '漢堡大挑戰（示範模式）';
