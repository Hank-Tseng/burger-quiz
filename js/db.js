// 資料連線層：正式用 Firebase 即時資料庫；沒填設定或網址帶 ?demo=1 時用本機示範模式
import { FIREBASE_CONFIG } from './config.js';

const params = new URLSearchParams(location.search);
export const isDemo = params.has('demo') || !FIREBASE_CONFIG.apiKey;

export async function connect() {
  return isDemo ? localBackend() : firebaseBackend();
}

const FB = 'https://www.gstatic.com/firebasejs/10.12.2';

async function firebaseBackend() {
  const appm = await import(`${FB}/firebase-app.js`);
  const dbm = await import(`${FB}/firebase-database.js`);
  const authm = await import(`${FB}/firebase-auth.js`);
  const app = appm.initializeApp(FIREBASE_CONFIG);
  const auth = authm.getAuth(app);
  await auth.authStateReady();
  if (!auth.currentUser) await authm.signInAnonymously(auth); // 已經用 Google 登入的主持人不要被換成匿名
  const db = dbm.getDatabase(app);
  let offset = 0;
  dbm.onValue(dbm.ref(db, '.info/serverTimeOffset'), (s) => { offset = s.val() || 0; });
  const r = (p) => dbm.ref(db, p);
  return {
    get uid() { return auth.currentUser?.uid; },
    // 主持人用 Google 登入後才看得到所有房間（誰是管理者由安全規則決定）
    get admin() { return auth.currentUser && !auth.currentUser.isAnonymous ? auth.currentUser.email : null; },
    login: async () => { await authm.signInWithPopup(auth, new authm.GoogleAuthProvider()); },
    logout: async () => { await authm.signOut(auth); await authm.signInAnonymously(auth); },
    // 只列出名稱，不下載內容（房間裡有圖片，整包抓很大）
    keys: async (p) => {
      const t = await auth.currentUser.getIdToken();
      const res = await fetch(`${FIREBASE_CONFIG.databaseURL}/${p}.json?shallow=true&auth=${t}`);
      if (!res.ok) throw new Error(res.status === 401 ? 'PERMISSION_DENIED' : `HTTP ${res.status}`);
      const v = await res.json();
      return v && typeof v === 'object' ? Object.keys(v) : [];
    },
    TS: dbm.serverTimestamp(),
    now: () => Date.now() + offset,
    set: (p, v) => dbm.set(r(p), v),
    update: (p, v) => dbm.update(r(p), v),
    get: async (p) => (await dbm.get(r(p))).val(),
    on: (p, cb, err) => dbm.onValue(r(p), (s) => cb(s.val()), err),
    remove: (p) => dbm.remove(r(p)),
    onDisconnectSet: (p, v) => dbm.onDisconnect(r(p)).set(v),
    onConnection: (cb) => dbm.onValue(r('.info/connected'), (s) => cb(!!s.val())),
  };
}

// 示範模式：資料存在瀏覽器 localStorage，用 BroadcastChannel 讓同一台電腦的分頁同步
function localBackend() {
  const KEY = 'burgerQuizDemoDB';
  const ch = new BroadcastChannel('burger-quiz-demo');
  let uid = sessionStorage.getItem('demoUid');
  if (!uid) {
    uid = 'u' + Math.random().toString(36).slice(2, 10);
    sessionStorage.setItem('demoUid', uid);
  }
  const load = () => JSON.parse(localStorage.getItem(KEY) || '{}');
  const listeners = new Set();
  const notify = () => { const root = load(); listeners.forEach((l) => l(root)); };
  ch.onmessage = notify;
  addEventListener('storage', (e) => { if (e.key === KEY) notify(); });
  const TS = { '.sv': 'timestamp' };
  const resolve = (v) => {
    if (v && typeof v === 'object') {
      if (v['.sv'] === 'timestamp') return Date.now();
      if (Array.isArray(v)) return v.map(resolve);
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolve(x)]));
    }
    return v;
  };
  const parts = (p) => p.split('/').filter(Boolean);
  const getAt = (root, p) => parts(p).reduce((o, k) => (o == null ? null : o[k]), root) ?? null;
  const setAt = (root, p, v) => {
    const ks = parts(p);
    if (!ks.length) return v ?? {};
    let o = root;
    for (const k of ks.slice(0, -1)) {
      if (typeof o[k] !== 'object' || o[k] === null) o[k] = {};
      o = o[k];
    }
    const last = ks.at(-1);
    if (v === null || v === undefined) delete o[last];
    else o[last] = v;
    return root;
  };
  const write = (fn) => {
    const root = load();
    const out = fn(root) ?? root;
    localStorage.setItem(KEY, JSON.stringify(out));
    ch.postMessage(1);
    notify();
  };
  return {
    uid,
    get admin() { return sessionStorage.getItem('demoAdmin'); },
    login: async () => { sessionStorage.setItem('demoAdmin', '示範帳號'); },
    logout: async () => { sessionStorage.removeItem('demoAdmin'); },
    keys: async (p) => Object.keys(getAt(load(), p) || {}),
    TS,
    now: () => Date.now(),
    set: async (p, v) => write((root) => setAt(root, p, resolve(v))),
    update: async (p, obj) => write((root) => {
      for (const [k, v] of Object.entries(obj)) setAt(root, `${p}/${k}`, resolve(v));
      return root;
    }),
    get: async (p) => { const v = getAt(load(), p); return v == null ? null : JSON.parse(JSON.stringify(v)); },
    on: (p, cb) => {
      let last;
      const l = (root) => {
        const v = getAt(root, p);
        const s = JSON.stringify(v ?? null);
        if (s !== last) { last = s; cb(JSON.parse(s)); }
      };
      listeners.add(l);
      setTimeout(() => l(load()), 0);
      return () => listeners.delete(l);
    },
    remove: async (p) => write((root) => setAt(root, p, null)),
    onDisconnectSet: async () => {},
    onConnection: (cb) => { setTimeout(() => cb(true), 0); return () => {}; },
  };
}
