// 手機端：把拍好的合照分享到大螢幕。只有按下「分享」才會上傳，只有主持人的電腦讀得到。
import { isDemo } from './db.js';

export const MAX_SHARE = 20; // 每支手機最多分享幾張（安全規則也擋同樣的數量）
const LIMIT = isDemo ? 260000 : 1150000; // 單張上限（字元數）

async function toDataURL(blob) {
  const u = URL.createObjectURL(blob);
  try {
    const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = u; });
    const k = isDemo ? 0.6 : 1;
    const c = document.createElement('canvas');
    c.width = Math.round(im.naturalWidth * k);
    c.height = Math.round(im.naturalHeight * k);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    let q = 0.88;
    let d = c.toDataURL('image/jpeg', q);
    while (d.length > LIMIT && q > 0.45) { q -= 0.08; d = c.toDataURL('image/jpeg', q); }
    return { d, w: c.width, h: c.height };
  } finally { URL.revokeObjectURL(u); }
}

export function createShare(db, pin, name = '') {
  const base = `photos/${pin}`;
  const KEY = `burgerShare-${pin}-${db.uid}`;
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
  const save = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* 無痕模式存不了也沒關係 */ } };
  return {
    name,
    async send(blob, who, wish) {
      const used = load();
      const free = Array.from({ length: MAX_SHARE }, (_, i) => String(i + 1).padStart(2, '0')).filter((n) => !used.includes(n));
      if (!free.length) throw new Error('full');
      const { d, w, h } = await toDataURL(blob);
      for (const n of free) {
        const id = `${db.uid}_${n}`;
        try {
          await db.update(base, { [`d/${id}`]: d, [`m/${id}`]: { uid: db.uid, name: who, wish, w, h, at: db.TS } });
          save([...load(), n]);
          return id;
        } catch (e) {
          // 這個編號用過了（例如清過瀏覽器資料）就換下一個；主持人關閉分享時全部都會被擋
          if (!/PERMISSION_DENIED|permission_denied/i.test(`${e.code} ${e.message}`)) throw e;
          if ((await db.get(`rooms/${pin}/share`)) === false || !(await db.get(`rooms/${pin}/hostUid`))) throw new Error('closed');
        }
      }
      throw new Error('full');
    },
    async undo(id) {
      await db.update(base, { [`d/${id}`]: null, [`m/${id}`]: null });
      save(load().filter((n) => n !== id.slice(-2)));
    },
  };
}
