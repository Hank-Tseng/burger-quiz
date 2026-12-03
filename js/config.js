// ⬇ 把 Firebase 主控台「專案設定 → 一般 → 你的應用程式 → SDK 設定與配置」裡的內容貼到這裡
// 這些值本來就會出現在網頁上，不是密碼；資料安全靠 database.rules.json 的規則保護。
// 如果 apiKey 留空，遊戲會自動進入「示範模式」（只能在同一台電腦的不同分頁試玩）。
export const FIREBASE_CONFIG = {
  apiKey: '',
  authDomain: '',
  databaseURL: '',
  projectId: '',
  storageBucket: '',
  messagingSenderId: '',
  appId: '',
};
