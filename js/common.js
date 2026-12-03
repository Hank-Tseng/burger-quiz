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

// 漢堡 logo（純 CSS 疊層）
export const burgerLogo = (size = 1) => `
<div class="burger-logo" style="--s:${size}">
  <div class="bl-bun-top"><i></i><i></i><i></i><i></i><i></i></div>
  <div class="bl-lettuce"></div>
  <div class="bl-cheese"></div>
  <div class="bl-patty"></div>
  <div class="bl-bun-bottom"></div>
</div>`;
