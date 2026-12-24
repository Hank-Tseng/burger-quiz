# 🍔 漢堡大挑戰

漢堡周歲趴（2027/1/2）的即時問答遊戲，玩法類似 Kahoot：

- 賓客用手機掃 QR Code 加入，最多 60 人
- 主持人用筆電接投影機控制進度，手機畫面跟著同步切換
- 6 個回合：漢堡知多少、照片時光機（12 張照片拖曳排序）、放大鏡、數字最接近、爸媽默契大考驗、抓週預測
- 結束後一鍵匯出：作答紀錄、排行榜（Excel 可開）、紀念冊（可印成 PDF）、完整備份

照片和題庫（含答案）**只放在主持人的電腦**，不會上傳到 GitHub。

---

## 檔案說明

| 檔案 | 用途 |
| --- | --- |
| `index.html` | 首頁（加入／主持人入口） |
| `host.html` | 主控台，接投影機用 |
| `play.html` | 賓客手機作答頁 |
| `img/` | 黏土風格圖片（面板、漢堡、頭像、抓週物品） |
| `js/config.js` | **要貼上 Firebase 設定的地方** |
| `database.rules.json` | Firebase 資料庫安全規則 |
| `photo.html`、`js/photo.js`、`img/pb/` | 相框拍照：62 款相框（分 6 類）、149 款貼圖（分 11 類，含 2027/1/2 日期印記）；清單在 `js/photo-data.js`。`photo.html` 可以不進遊戲直接試玩，網址加 `?pin=房間PIN` 會多出真人貼圖 |
| `頭像_漢堡.png` | 「打卡貼文」相框左上角的頭像，放在照片資料夾裡，**不要**上傳到 GitHub；沒有這個檔時，會從「哈哈哈」貼圖裁一張 |
| `貼圖_編號_文字.png` | 真人貼圖，放在照片資料夾裡，**不要**上傳到 GitHub；開房間時傳給賓客手機，清除房間時一起刪除 |
| `questions.json` | 題庫，放在照片資料夾裡，**不要**上傳到 GitHub |

---

## 一、放上 GitHub Pages（約 10 分鐘）

1. 到 <https://github.com> 註冊或登入。
2. 右上角 **＋ → New repository**，名稱填 `burger-quiz`，選 **Public**，按 **Create repository**。
3. 在新的 repository 頁面點 **uploading an existing file**，把這個資料夾裡的所有檔案和資料夾（`css`、`img`、`js`、`index.html`、`host.html`、`play.html`、`database.rules.json`、`README.md`）拖進去，按 **Commit changes**。
4. 到 **Settings → Pages**，Source 選 **Deploy from a branch**，Branch 選 **main**、資料夾 **/ (root)**，按 **Save**。
5. 等 1–2 分鐘，網址會是 `https://你的帳號.github.io/burger-quiz/`。

> 這時還沒設定 Firebase，遊戲會進入「示範模式」：可以在同一台電腦開兩個分頁（一個 host.html、一個大廳顯示的手機網址）先試玩看看。

## 二、建立 Firebase 即時資料庫（約 15 分鐘，免費）

1. 到 <https://console.firebase.google.com>，**建立專案**，名稱例如 `burger-quiz`，Google Analytics 可以關掉。
2. 左側 **建構 → Authentication → 開始使用 → 登入方式**，啟用 **匿名**。
3. 同一頁 **設定 → 授權網域 → 新增網域**，加入 `你的帳號.github.io`。
4. 左側 **建構 → Realtime Database → 建立資料庫**，位置選 **新加坡（asia-southeast1）**，選「以**鎖定模式**啟動」。
5. 在 Realtime Database 的 **規則** 分頁，把 `database.rules.json` 的內容整個貼上，按 **發布**。
6. 左上齒輪 **專案設定 → 一般 → 你的應用程式**，點網頁圖示 `</>`，暱稱填 `burger-quiz`（不用勾 Hosting），按註冊。
7. 畫面會出現 `firebaseConfig = { apiKey: ..., authDomain: ..., databaseURL: ..., ... }`，把每個值複製到 `js/config.js` 對應的欄位。**一定要有 `databaseURL`**，如果沒有，到 Realtime Database 頁面上方複製那個網址（`https://xxx-default-rtdb.asia-southeast1.firebasedatabase.app`）。
8. 回到 GitHub，打開 `js/config.js` → 右上鉛筆圖示編輯 → 貼上 → **Commit changes**。等 1 分鐘網站就會更新。

> Firebase 的這組設定本來就會出現在網頁上，不是密碼；資料是靠第 5 步的規則保護的：賓客只能寫自己的答案、時間到就不能再寫，只有主持人能控制遊戲。
>
> 免費方案同時連線上限 100，60 位賓客＋主持人綽綽有餘。提醒賓客不要開好幾個分頁。

## 三、準備遊戲資料夾

把 `questions.json` 放進照片資料夾（例如 `漢堡周歲Party`），和照片放在一起。題目裡寫的照片檔名要跟資料夾裡的檔名一模一樣。

## 四、派對當天

1. 筆電接投影機，打開 `https://你的帳號.github.io/burger-quiz/host.html`，按 F11 全螢幕。
2. **選擇資料夾** → 選 `漢堡周歲Party` → **建立新房間**。
3. 賓客掃大螢幕上的 QR Code 加入，輸入暱稱、選頭像、寫一句祝福。
4. 在大廳**點 Dia 的頭像一次**（標為 Dia）、**點 Hank 的頭像一次**（標為 Hank），第 5 回合會用到。Hank 和 Dia 也要用自己的手機加入作答。
5. 按 **開始遊戲**。之後每一步都按右下角綠色按鈕；簡報筆的「下一頁」或鍵盤 → 也可以。
6. 每題時間到或所有人都答完，會自動公布答案。
7. **抓週回合**：
   - 賓客下注 → 主持人按 **鎖定下注**
   - 漢堡開始抓時按 **開始抓週** 計時
   - 漢堡抓到第一個東西時，點那一格（會自動判定速度）；抓到第二個時再點另一格
   - 點錯按 **重選**；漢堡都不抓按 **拒抓**
   - 按 **公布結果**
8. 頒獎台出現後：
   - 按 **祝福牆** → 點一張選「最佳祝福獎」
   - 按 **匯出紀念檔**，會下載 4 個檔案（瀏覽器若詢問「允許下載多個檔案」請按允許）
   - 確認下載好之後，按 **清除房間資料**（要按兩次），把資料庫裡的暱稱與答案刪掉

**不小心重新整理或當機**：重新打開 host.html → 選資料夾 → **接續房間**，進度和分數都在。賓客手機重新整理也會自動回到遊戲。

### 現場備案

- 場地 Wi-Fi 不穩：主控筆電改用手機 4G 熱點；賓客用自己的 4G 就好。
- 真的完全斷網：改用紙本 A/B/C/D 舉牌，照投影的題目照樣玩。

## 五、修改題目

用記事本或 VS Code 打開 `questions.json`：

- `answer` 是正確答案的位置，**從 0 開始算**（0=A、1=B、2=C、3=D）
- `time`：限時秒數
- `double: true`：雙倍分數
- `photos`：題目時顯示的照片；`revealPhotos`：公布答案時換成的照片
- `zoom`：放大鏡效果，`x`、`y` 是放大中心（0–1），`scale` 是倍數
- `photoLabels: true`：四張照片標上 A–D
- 數字題 `type: "number"`：`min`、`max`、`step`、`unit`、`answer`
- 默契題 `type: "couple"`：沒有 `answer`，以 Dia 手機上的答案為準；Dia 沒作答時，主控畫面會跳出讓你代點
- 排序題 `type: "sort"`：`items` 依正確順序排列，每張有 `photo` 和揭曉時顯示的 `label`。開題時主控會把這 12 張縮成小圖傳給手機，房間清除時一起刪掉
- 抓週 `items`：可以加上 `"photo": "檔名.jpg"`，用實物照片取代圖示

## 計分規則

| 題型 | 得分 |
| --- | --- |
| 選擇題 | 答對 500–1000 分，越快越高；連續答對第 2 題起 +100，最多 +500 |
| 照片排序 | 排對幾張就拿幾份：2000 × 排對張數 ÷ 12（全對 2000 分） |
| 數字題 | 最接近者 1000 分，其他人依誤差遞減，誤差超過 50% 為 0 |
| 默契題 | 猜中 Dia 的答案 800 分 |
| 抓週 | 第一個：1000＋2000×（1−押中人數÷下注人數），最高約 3000；第二個 +500；速度 +300 |
| 雙倍題 | 以上 ×2 |
