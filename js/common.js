// 共用常數與小工具
export const AVATARS = ['🍔', '🍟', '🧀', '🥬', '🍅', '🥓', '🥚', '🧅', '🥒', '🌭', '🥤', '🍦', '🍩', '🌽', '🥟', '🦊'];

// 四個選項 = 漢堡的四種配料
export const OPTS = [
  { key: 'A', icon: '🍅', cls: 'opt-tomato', name: '番茄' },
  { key: 'B', icon: '🥬', cls: 'opt-lettuce', name: '生菜' },
  { key: 'C', icon: '🧀', cls: 'opt-cheese', name: '起司' },
  { key: 'D', icon: '🥩', cls: 'opt-patty', name: '肉排' },
];

export const SPEED = ['10 秒內', '10–30 秒', '30–60 秒', '超過 1 分鐘或拒抓'];
export const SPEED_LIMITS = [10, 30, 60]; // 秒

export const MAX_PLAYERS = 60;

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 讓句子優先在逗號後換行
export const phrase = (t) => { const a = String(t ?? '').split(/(?<=[，、])/); return a.length > 1 ? a.map((x) => `<span class="ph-seg">${esc(x)}</span>`).join('') : esc(t); };

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const roomPath = (pin) => `rooms/${pin}`;

export function speedBucket(seconds) {
  if (seconds == null) return 3;
  if (seconds <= SPEED_LIMITS[0]) return 0;
  if (seconds <= SPEED_LIMITS[1]) return 1;
  if (seconds <= SPEED_LIMITS[2]) return 2;
  return 3;
}

// 依總分排名，同分依加入時間
export function rankList(players, scores) {
  return Object.entries(players || {})
    .map(([uid, p]) => ({ uid, ...p, total: scores?.[uid]?.total || 0 }))
    .sort((a, b) => b.total - a.total || (a.joinedAt || 0) - (b.joinedAt || 0))
    .map((p, i) => ({ ...p, rank: i + 1 }));
}

export function itemGlyph(item) {
  if (!item) return '';
  if (item.seal) return `<span class="seal">${esc(item.emoji)}</span>`;
  return esc(item.emoji);
}

// 黏土圖片：頭像、抓週物品、選項配料、小漢堡表情
export const avatarImg = (emoji) => {
  const i = AVATARS.indexOf(emoji);
  return i < 0 ? `<span class="av-em">${esc(emoji)}</span>` : `<img class="av-img" src="img/av/${i}.webp" alt="${esc(emoji)}" draggable="false">`;
};
const ZZ_IMG = new Set(['astronaut', 'camera', 'abacus', 'magnifier', 'easel', 'gavel', 'brush', 'ingot', 'ruler', 'seal', 'cap', 'sword', 'stethoscope', 'xiaolongbao', 'blocks', 'laptop', 'goldbowl', 'kongming', 'chalkboard', 'woodball', 'piano', 'comb']);
export const itemImg = (item) => {
  if (!item) return '';
  return ZZ_IMG.has(item.id) ? `<img class="zz-img" src="img/zz/${item.id}.webp" alt="" draggable="false">` : `<span class="av-em">${itemGlyph(item)}</span>`;
};
export const optImg = (k) => `<img class="opt-img" src="img/opt/${k}.webp" alt="${OPTS[k].name}" draggable="false">`;
// mood：happy 開心、win 大笑、wow 驚訝、sad 難過、sleep 睡著
export const mascot = (mood = 'happy', cls = '') => `<img class="mascot ${cls}" src="img/m-${mood}.webp" alt="" draggable="false">`;
export const trophyImg = '<img class="trophy" src="img/trophy.webp" alt="" draggable="false">';
export const roundName = (t) => String(t || '').replace(/^第\s*\d+\s*回合\s*[：:]\s*/, '');

// 把字縮到剛好放得下（el 需有固定寬高）
export function fitText(el, max, min = 16) {
  if (!el) return;
  let s = max;
  el.style.fontSize = s + 'px';
  while (s > min && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)) {
    s -= 1;
    el.style.fontSize = s + 'px';
  }
}

export function confettiBurst(n, dur = 1.8) {
  const box = document.createElement('div');
  box.className = 'confetti';
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i');
    s.innerHTML = i % 3 ? '' : `<img src="img/av/${(i / 3) % 16}.webp" alt="">`;
    if (i % 3) s.className = 'c' + (i % 5);
    s.style.left = Math.random() * 100 + 'vw';
    s.style.animationDuration = dur + Math.random() * dur + 's';
    s.style.animationDelay = Math.random() * dur * 0.5 + 's';
    box.appendChild(s);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), dur * 2600);
}
