# 遊戲開發筆記

在專案根目錄執行 `npm start`，開啟終端機顯示的網址並進入 `/zh/`。點擊「開始」後才會載入圖集與音效。停在選單不操作，就能觀察電腦對戰。

## 從輸入到畫面

以下檔案都在 [src/resources/js](src/resources/js)。

| 要調整的內容 | 從這裡開始 |
| --- | --- |
| 畫布、資源載入、更新頻率 | [main.js](src/resources/js/main.js) 建立 PixiJS Canvas，載入完成後啟動 Ticker。 |
| 選單、回合、得分、發球、慢動作 | [pikavolley.js](src/resources/js/pikavolley.js) 的 `gameLoop()` 處理暫停與跳幀，再讀取輸入、執行目前狀態。 |
| 按鍵與電腦操作 | [keyboard.js](src/resources/js/keyboard.js) 產生方向與重擊輸入。電腦由 [physics.js](src/resources/js/physics.js) 的 `letComputerDecideUserInput()` 填寫同一組欄位。 |
| 移動、碰撞、動作時機 | [physics.js](src/resources/js/physics.js) 的 `runEngineForNextFrame()` 每次推進一步，回傳球是否落地。 |
| 角色、球、特效、圖層 | [view.js](src/resources/js/view.js) 的 `GameView` 建立場景，`drawPlayersAndBall()` 依當前狀態繪圖。雲和浪由 [cloud_and_wave.js](src/resources/js/cloud_and_wave.js) 更新。 |
| 音效、網頁選項 | [audio.js](src/resources/js/audio.js) 載入與播放音效。[ui.js](src/resources/js/ui.js) 處理暫停、練習、音量、速度與目標分數。 |

## 顯示與比賽速度

[frame_clock.js](src/resources/js/frame_clock.js) 以 60 FPS 為顯示目標。慢速、普通、快速分別每秒執行 20、25、30 次模擬。物理、AI、計分和操作判定都跟著模擬走。`drawFrame()` 在兩次模擬位置間插值，只改畫面。發球時重設位置，平抽、上擊與落地保留插值。向下殺球的黑白特效期間固定在命中位置。

得分後，`RoundSlowMotion` 先讓落地這一步按正常速度補完，再將後續六步各延長到 200 毫秒，最後才淡出。每一步開始時就計算下一個位置，讓畫面持續移動。

按 F2 或點選「選項 → FPS (F2)」可切換右下角的即時幀率。預設關閉，瀏覽器會記住設定。[fps_counter.js](src/resources/js/fps_counter.js) 約每半秒用實際完成的繪製次數除以經過的秒數。殺球停頓和得分慢動作期間仍會繪製畫面，因此 FPS 可以維持在 60。

## 換圖與動畫

- 畫面邏輯尺寸為 432 × 304，左上角是原點，往右、往下為正。角色與球都以中心定位。角色碰撞範圍和球半徑由物理程式決定，換圖時可先保留中心與腳底基準。
- 圖集的 [PNG](src/resources/assets/images/sprite_sheet.png) 與 [JSON](src/resources/assets/images/sprite_sheet.json) 要配套更新。[assets_path.js](src/resources/js/assets_path.js) 登記圖格名稱。[韓文入口](src/ko/ko.js) 會覆寫部分訊息圖，中文與英文入口共用預設訊息圖。
- [PlayerState](src/resources/js/player_state.js) 定義角色動作。`PLAYER_FRAMES[state][frameNumber]` 把模擬中的動作與幀號對應到圖格。決勝分撲球可能跨到下一組姿勢，對照表已列出這些圖格。
- 單純換姿勢可改對照表。要增加中間幀時，先確認 `physics.js` 的出招與收招時機。重擊判定取決於 `POWER_HIT` 狀態，直接延長它也會延長可重擊的時間。
- `GameView` 越晚加入的物件越靠前。場景由背景、雲浪、陰影、角色、球尾與球、衝擊特效、比分、提示文字依序疊放。新特效應配合暫停與慢動作，每個模擬步驟只更新一次。

### 殺球命中

球碰到重擊中的角色時，`ball.powerHitThisFrame` 只在該步為真。普通殺球只有在命中當下向下出球（`ball.yVelocity > 0`）才會觸發黑白衝擊波。赤焰殺球的平抽、上擊和下殺都會觸發紅金衝擊波，停頓、變色時間和震動與普通下殺相同。

用 `node scripts/synthesize-sfx.cjs` 可重新產生普通重擊、赤焰殺球、赤焰落地、衝刺和技能就緒的 WAV 音效。揮拍時不播放「pika」，命中才播放對應的重擊聲。新音效沿用原有的音效開關與聲道設定。

[smash.js](src/resources/js/smash.js) 管理時間。命中時加上兩次暫停更新，變色畫面共持續三個模擬步。普通速度下，額外停頓 80 毫秒，變色畫面持續 120 毫秒。這段時間暫存操作，[smash_effect.js](src/resources/js/smash_effect.js) 按顯示時間繪製衝擊波。恢復模擬後，角色後方的火花持續五個模擬步。

## 選角與技能

單人以 Z 或 Enter 決定操作哪一側，電腦自動準備。1P 用 D / G 切換造型，R / F 轉動技能輪，Z 確認或解除準備。2P 用 ← / → 切換造型，↑ / ↓ 轉動技能輪，Enter 確認或解除準備。Backspace 回到模式選單。電腦示範賽沿用第一組角色和技能，直接開賽。

四款造型共用原始動作和碰撞範圍。薄荷、櫻花和霜雪以 `color` 設定替換原本的黃色。[character_texture.js](src/resources/js/character_texture.js) 依來源圖格和造型快取處理過的貼圖，供選角預覽、對戰、殘影與殺球畫面共用。

在 [selection.js](src/resources/js/selection.js) 的 `CHARACTERS` 新增角色時，提供唯一的 `id`、三語 `name` 及與 `PLAYER_FRAMES` 相同結構的 `frames`。選角預覽和場內角色共用圖格。[skills.js](src/resources/js/skills.js) 的 `SKILLS` 以 `create()` 在每場開賽前為各玩家建立獨立物件，選用的 `onRoundStart(player, physics)` 會在每次發球前、角色與球重設後執行。預設與電腦使用「無」。

### 赤焰殺球

上下轉動技能輪選擇「赤焰殺球」。1P 跳起後按 X，2P 跳起後按右 Shift。平抽、上擊和下殺都沿用一般殺球的方向判定。命中時 `onPowerHit(ball)` 將出球速度的兩個分量乘以 1.5，再計算預測落點。揮空不消耗技能，冷卻期間可用 Z 或 Enter 普通殺球。

勝場制從零勝開始充能，赤焰殺球與狙擊手各需 2 勝，世界・時停需 3 勝。每贏一球加 1 勝，落敗保留進度。時間制開場技能就緒，測試場與練習模式可自由使用。[red_spike_effect.js](src/resources/js/red_spike_effect.js) 在命中時產生環狀火花，沿實際球路繪製火焰尾跡與紅色速度線。接球後尾跡消失，落地時火星從落點往上散開。發球或召回球會清空全部火焰效果。

向下扣球的黑白畫面由 `SmashImpact.shake()` 提供整數像素位移，只套用在特效畫布，恢復彩色時歸零。

### 疾風衝刺

按住方向後按 X（1P）或右 Shift（2P），每按一次消耗一段。按住上鍵搭配技能鍵可垂直上衝，單按上鍵照常跳躍。上鍵搭配左右鍵仍可水平衝刺起跳。下鍵（含 1P 的 F）優先，按著左右鍵也能垂直下衝。沒按方向、被邊界完全擋住或球已落地時不消耗段數。

時間制開場有 3 段，每 5 秒補回 1 段。連續使用保留目前的倒數，從空補滿共需 15 秒。勝場制開場 0 段，每勝補 1 段。兩種模式都最多存 3 段，換發球時保留。技能欄顯示段數和下一段的充能進度。

[cpu_dash.js](src/resources/js/cpu_dash.js) 會模擬接下來 12 個物理步的球路。地面接球時，CPU 比較左移、站定和右移的輕碰角度，跟進後上衝補殺，球太高時先跳再衝。空中則可先打慢速平球，等球離開碰撞範圍後橫向追擊，改打下殺或加速平抽。追球前再次檢查球路和對手站位，剩最後一段時會要求更大的空檔。防守時若能跑到接球點，就會保留衝刺。

[skills.js](src/resources/js/skills.js) 的 `DASH_TRAVEL` 是每一步相對於出發點的累計距離，四步最多移動 109 像素，遇到場邊、上界、球網或地面就停下。[dash_effect.js](src/resources/js/dash_effect.js) 在補幀後壓縮角色圖像並繪製漫畫速度線。殘影記錄每一步的起點、圖格與朝向，依時間淡出，發球時清除。衝刺期間接球範圍從 64 × 64 擴大為 80 × 64，結束立即恢復。實際碰撞與 CPU 預測共用 [player_state.js](src/resources/js/player_state.js) 的 `touchesBall`。

地面左右衝刺期間可以按 R（1P）或 ↑（2P）起跳。水平位移照常完成，殘影跟著跳躍軌跡移動。空中發動的水平衝刺仍會維持高度，無法二段跳。

### 世界・時停

從「無」按兩次 F（1P）或 ↓（2P）選擇時停。對戰時按 X（1P）或右 Shift（2P）發動。雙方同時發動時，球所在半場優先，另一方不消耗冷卻。

時間制冷卻 20 秒，勝場制需 3 勝。CPU 會預測未來 9 個模擬步的球路，確認來球即將落在己方、一般跑跳來不及接球時才發動。若能在空中攔截，就會瞄準對方空檔反擊。

時停最多維持 5 秒。球、對方角色和雲浪與球尾停住。施放者仍可在自己的半場跑動、跳躍、撲救及用 Z 或 Enter 殺球。第一次有效觸球會立即解除時停，揮空不會解除。時間耗盡後，球保持原來的速度繼續飛行。遊戲暫停期間時停不倒數。

發動時，[time_stop_wave.js](src/resources/js/time_stop_wave.js) 在 432 × 304 的像素格上反色並扭曲畫面。衝擊波以原速的 65% 從發動位置向外擴散，約 0.74 秒後停止讀取畫面。這段時間算在原本的 5 秒內。

啟動音效使用 [time-stop.mp3](src/resources/assets/sounds/time-stop.mp3) 原速播放，提早觸球時立即停止。背景音樂在發動時暫停，解除後從原處續播。[time_stop_audio.js](src/resources/js/time_stop_audio.js) 依遊戲時間每半秒交替播放滴答聲，期間略過其他球場音效。`node scripts/synthesize-sfx.cjs` 可重建滴答聲與解除音效，會保留啟動音檔。

[physics.js](src/resources/js/physics.js) 保留球的動量，只更新施放者的移動與接球判定。[time_stop_effect.js](src/resources/js/time_stop_effect.js) 繪製鐘面、施放者標記與倒數。

### 狙擊手（Sniper）

從「無」按三次 F（1P）或 ↓（2P）選取，也能按四次 R 或 ↑。地面或空中按住 X（1P）或右 Shift（2P）瞄準，放開時射擊。抽槍時播放一次 [sniper-draw.mp3](src/resources/assets/sounds/sniper-draw.mp3)。瞄準期間可以跑跳，準星持續跟著球移動。按住滿 0.3 秒後會響起就緒音，準星轉紅，技能欄顯示 FIRE，放開才會開火。提早放開會取消瞄準並保留技能。撲救或回合結束會取消尚未開火的動作。若瞄準中遇到對手時停，放開按鍵後會等到時間恢復才射擊。

球後方的紅線會從球心沿角色指向球的方向延伸至場邊，表示出球初始方向。開火時先鎖定方向並設定每個模擬步 36 像素的初速，再讓角色沿水平方向反向退後最多 12 像素，受半場邊界限制。若同時開火，球所在半場優先，另一方保留技能。

[sniper_effect.js](src/resources/js/sniper_effect.js) 繪製槍身、瞄準線與專屬命中畫面。狙擊與赤焰殺球共用 3 個模擬幀的停頓和震動，期間呈現後座力與球面凹陷、回彈。恢復飛行後套用原有的重力與碰撞。單條藍線沿實際球路延伸，接球、落地、重新發球或召回時清除。

### 測試場

主選單第三項是單人測試場。用 Z 選左側或 Enter 選右側，照常選擇技能。空側不執行 AI、移動或碰撞，球落地會持續反彈，不計分。原有的練習模式開關獨立保留。

比賽進行中按 U 會將球召回該側的初始發球位置，清除軌跡與殺球特效。球和角色分開補幀，召回不會中斷角色動作，也不會重設累計勝場。用「遊戲 → 重來」返回。

## 新增玩法時的檢查點

- `round()` 會在慢動作和結算期間繼續模擬。計分前要排除練習模式及已結束的回合。`awardPoint()` 依落地時的球心位置判分，得分方取得下一球發球權。
- 每球重設的資料放在 `initializeForNewRound()`。跨回合保留的資料可在 `startOfNewGame()` 初始化。改球路或球網時，也要檢查 AI 的落點預測。
- 新增網頁選項時，同步檢查 `src/zh`、`src/en`、`src/ko` 的 HTML。三者共用 `ui.js`。

## Cloudflare Workers + D1 存檔

遊戲前端在 GitHub Pages，Worker 的程式入口是 [server/saves.mjs](server/saves.mjs)。瀏覽器先加密，D1 的 `saves` 表保存 PV1 密文、驗證憑證的雜湊、存檔 ID、版本及備份時間。每個 ID 只保留最新版本。選角與戰績會自動存至瀏覽器。

### 每場自動備份

- 1P、2P 各自在「遊戲 → 玩家檔案」完成一次雲端備份或還原，即可啟用該玩家的自動備份。畫面會顯示同步狀態、上次備份時間與登出按鈕。切換座位不會登出，共用裝置離開前請個別登出或關閉分頁。
- [match_backups.js](src/resources/js/match_backups.js) 以本機玩家檔案 ID 區分登入狀態。分頁只在記憶體保留不可匯出的 Web Crypto 金鑰，不把密碼或金鑰寫進本機存檔。重新整理或關閉分頁後，須重新備份或還原一次。
- 正式比賽結算先寫入本機，再依參賽檔案各自排隊上傳。訪客、CPU、練習場、中途重開與重複結算都不觸發上傳。斷線時保留本機戰績，分頁仍開啟時會在瀏覽器通知恢復連線或下次結算時重試。若版本衝突，該玩家會停止自動上傳，請先匯出本機 Save Code 再決定是否還原。

### 首次部署

使用 Node.js 24，在專案根目錄以 Windows PowerShell 執行。Wrangler 已列在專案的開發依賴中。

1. 新下載的專案先執行 `npm.cmd ci`，已安裝本版套件的環境可跳過。
2. 執行 `npx.cmd wrangler login`，在瀏覽器登入 Cloudflare 並允許授權。再執行 `npx.cmd wrangler whoami` 確認帳號。若有多個帳號，請在後續步驟選用同一個。
3. 執行 `npm.cmd run saves:create` 一次，建立 D1 資料庫 `pv-saves-db`（選用亞太區位置提示）。[wrangler.jsonc](wrangler.jsonc) 已按資料庫名稱設定 `DB`。若重跑時提示名稱已存在，先以 `npx.cmd wrangler d1 list` 確認該資料庫屬於本遊戲。
4. 執行 `npm.cmd run saves:deploy`。確認套用 [0001_saves.sql](server/migrations/0001_saves.sql) 後，Wrangler 會部署 `pv-saves`。若系統要求選擇 workers.dev 子網域，依畫面完成設定。日後修改 Worker 或新增資料表遷移時，只需重跑這個指令。
5. 複製部署輸出的 HTTPS 網址，例如 `https://pv-saves.example.workers.dev`。用瀏覽器開啟該網址加上 `/health`，看到 `{"service":"pv-saves","version":1}` 即表示 Worker 已經能查詢資料表。若回傳 503，先核對 DB 綁定，執行 `npx.cmd wrangler d1 migrations list DB --remote` 檢查遷移。
6. 在 `db0917.github.io` 上，未綁定伺服器的玩家會自動填入 `https://pv-saves.db0917.workers.dev`，可直接跳到下一步。若使用其他網域或要指定另一個 Worker，在 GitHub 專案的 Settings → Secrets and variables → Actions → Variables → New repository variable 設定 `PV_SAVE_URL`，去掉 `/health`。此值會公開於遊戲前端，並優先於玩家已綁定的網址。
7. 將本版變更提交並推送到 `main`，在 GitHub Actions 查看「Deploy to GitHub Pages」。如果只是更新網址，可以在該工作流程按 Run workflow 重新建置。Pages 部署只更新靜態遊戲，Worker 由步驟 4 更新。
8. 進入遊戲建立測試檔案，按「雲端備份」，自訂存檔 ID 和至少 8 字元的密碼後上傳。用另一個瀏覽器進入「雲端還原」，以同一 ID 和密碼檢查角色、技能及戰績。遇到版本衝突，先匯出本機 Save Code，再決定是否還原。

### 存檔 ID

- 1P 和 2P 可以各自設定 ID。自訂 ID 可用 2～20 個文字或數字，也能加入 `-` 和 `_`，至少要有一個文字或數字。ID 不分大小寫，密碼區分大小寫。忘記密碼無法取回備份。
- 同一份本機檔案沿用已綁定的 ID 會更新備份，改用新 ID 則另存並保留舊備份。其他裝置必須先還原才能更新，建立備份不會覆寫已使用的 ID。
- [save_id.js](src/resources/js/save_id.js) 將自訂 ID 去除首尾空白、做 NFC 正規化、轉小寫，再加上固定前綴 `pv-save-id-v1:`，以 SHA-256 結果前 12 位元組的十六進位字串作為 Worker 的存檔鍵。舊版 24 碼 ID 直接沿用原鍵。請保持對應規則穩定，否則既有玩家將找不到備份。

### 本機開發與資料範圍

- `npm.cmd run saves` 會套用本機遷移並在 `http://127.0.0.1:3000` 啟動 Worker。另一個終端機執行 `npm.cmd start`，開啟 `http://localhost:8080/zh/`。本機 D1 在 `.wrangler/`，與正式 D1 各自獨立。遊戲介面不顯示伺服器網址。若要測試正式資料庫，在啟動前於 PowerShell 設定 `$env:PV_SAVE_URL = 'https://pv-saves.db0917.workers.dev'`。
- 舊版的本機玩家或離線 Save Code 可直接在遊戲中選用或匯入，再上傳至新伺服器。更換伺服器時首次備份會產生新的存檔 ID。刪除本機玩家檔案不會刪除雲端的副本。
- 網頁來源清單在 `wrangler.jsonc` 的 `PV_SAVE_ORIGINS`，預設允許 `https://db0917.github.io` 和兩個本機開發來源。使用自訂網域時加入完整來源（不含路徑）並重新部署 Worker。
- 這版開放建立備份，讀取和更新需驗證。總上限為 1,000 份，依 Cloudflare 節點設定每分鐘約 120 次存檔請求與 12 次新建請求。

## 驗證

用 Node.js 24 執行 `npm test`，檢查圖集、動作時序與落地特效。執行 `npm run build` 會重建 `dist/`。修改畫面後，在瀏覽器確認左右朝向、跳躍與撲球、得分慢動作及下一球發球。測試模式切換時，也要確認練習模式不計分。

## 逆轉向量

從「無」按兩次 R（1P）或 ↑（2P），按 X 或右 Shift 施放。對戰需 2 勝或冷卻 10 秒，測試場及練習模式免充能。靜止球、被釣鉤拉住的球和時停期間不能施放。同時發動時停或逆轉時，球所在半場優先。

演出約 1.72 秒，雙方、球、場景和冷卻暫停。箭頭沿當前速度放大，分六段轉過 180°，最後同時反轉兩個速度分量並重算落點。下一個物理步才會施加重力和碰撞。

背景音樂在啟動後用 0.16 秒淡出並暫停。球反向移動後才從原本的位置續播，用 0.4 秒淡回原音量。若緊接著發動時停或另一次逆轉，音樂維持暫停。淡入淡出遵循遊戲暫停和音樂開關設定。

[reversal_audio.js](src/resources/js/reversal_audio.js) 在啟動時播放吸入聲，依照 [reversal_effect.js](src/resources/js/reversal_effect.js) 的旋轉格數逐次提高卡榫聲的音高，金色衝擊波出現時播放重擊聲。物理引擎反轉球速時才播放破風聲。暫停會保留播放位置，召回或重開會取消音效。使用 `node scripts/synthesize-sfx.cjs` 可重建四個 `reversal-*.wav` 音檔。
