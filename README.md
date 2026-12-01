# 心跳尋寶：迷失迴廊

一款可移動人物、衝刺、躲守衛與解記憶機關的俯視角網頁冒險遊戲。此版依新的遊戲優先方向重新設計，取代原先的三頁式輪盤作答流程。生理訊號融入特殊能力，讓操作與探索保持連續。

## 2026-12-01 更新（v2.2.3）

已完成 BrainLink COM4 即時分類＋實驗二電路 COM5 在遊戲內的現場連動，包含心跳共鳴技能及第一關通關。ECG 輸入仍是台架測試訊號，尚未完成人體 ECG 驗證。Windows 啟動器已支援 HTTP 埠拒絕／占用時自動換埠與開啟正確網址。

完整啟動方式、現場結果與限制見 [即時整合紀錄](docs/LIVE_LAB_20261201.md)。公開原始碼不含全班腦波、私人模型權重、逐筆預測或課堂錄製程式。既有線上網站與 PDF 不代表已同步本次版本，以本 repository 程式及本次紀錄為準。

## 網站與文件

- [線上試玩：心跳尋寶・迷失迴廊](https://heartbeat-treasure-ruins.chiccup1025.chatgpt.site)（保留既有網站的存取權限）
- [遊戲說明書 PDF](docs/遊戲說明書.pdf)
- [實驗二與實驗三整合說明 PDF](docs/實驗二與實驗三整合說明.pdf)
- [遊戲說明 HTML 原稿](docs/game-guide.html)
- [實驗整合 HTML 原稿](docs/experiment-integration.html)

![遊戲主畫面](docs/assets/title.png)

## 上傳內容

此版本整理給 [mustbetry19/heartbeat-treasure](https://github.com/mustbetry19/heartbeat-treasure)，包含網站完整原始碼、測試、訊號橋接工具、兩份四頁 PDF 及可編輯 HTML 原稿。

檔案未附任何受試者 EEG 原始資料、回放 JSON、實驗原始 ZIP 或憑證。GitHub repository 可獨立以模擬訊號執行。若從本機上傳，請先確認 GitHub 帳號登入且具有 repository 的 Contents 寫入權限，再提交本目錄內容；不需將 token 寫進檔案或聊天。

## 開始遊玩

```bash
cd heartbeat-treasure
python3 serve.py --open-browser
```

Windows 可直接雙擊 `start_game.bat`。使用啟動器顯示／自動開啟的網址；預設從 8080 起嘗試可用埠。不需 npm 安裝或建置；需要 Python 3 與現代瀏覽器。從 GitHub 下載或 clone 後，直接進入專案執行即可。EEG 回放資料不隨 repository 提供；沒有資料時自動以模擬模式開始。

線上網站預設模擬訊號，可直接完整遊玩。本機伺服器會從專案之外的 `../heartbeat-treasure-data/brainlink-replay.json` 讀取實驗三回放資料。線上版可在齒輪設定選擇同一 JSON，資料只在瀏覽器記憶體中使用，不會上傳；重新整理後需重新載入。

## 這次的玩法

玩家扮演戴著金色圍巾的探險家，進入森林遺跡，穿過三個連續房間。每次開新局都會生成新的石橋路線、符文順序與寶藏位置。房間中可撿寶石、躲避守衛、衝刺及施放震波。

| 區域 | 記憶與動作結合的挑戰 | 成功條件 |
| --- | --- | --- |
| 迷霧森林：消失的石橋 | 先到左側石碑按 E。觀察跨越六列深淵的轉折石板，光熄滅後親自走過去。每次路線不同，墜落會回到岸邊。 | 到對岸取得鑰匙，再前往右上傳送門。 |
| 月影神殿：流轉的符文 | 到中央石碑看一次 4–6 項符文序列。四座符文石碑會持續移動，守衛在房間巡邏；需要追上正確石碑、依記憶順序按 E。 | 完整啟動序列，前往右上傳送門。 |
| 遺跡之心：幻影寶庫 | 左側石碑揭露金色寶箱；六個寶箱蓋上後交換位置，要持續追蹤同一個寶箱。選錯可重新觀察、洗牌。 | 開對寶箱後，再躲過甦醒的追兵，帶寶藏逃回左下傳送門。 |

第三關有真正的逃脫階段：拿到寶藏後守衛會增加並加速，生命歸零會掉回寶藏，不會直接在出口重生而獲勝。

## 操作與能力

| 按鍵 | 功能 |
| --- | --- |
| WASD／方向鍵 | 自由移動，斜向速度與直向相同。 |
| Shift | 沿移動方向衝刺，約 0.95 秒冷卻；可躲守衛，無法穿牆或跳過錯誤石橋。 |
| E | 靠近記憶石碑、移動符文、寶箱或出口時互動。 |
| Q | 記憶視野：消耗 45 點能量，短暫重現線索。 |
| Space | 心跳衝擊：暈眩附近守衛。心跳後光圈亮起的 0.32 秒內施放可強化。 |
| Esc | 暫停／繼續。 |

手機支援觸控方向鍵與能力按鈕；一般移動時鏡頭跟隨人物，展示線索與寶箱洗牌時回到全景。

- 記憶視野：石橋重現 2.5 秒；符文按每項 0.7 秒播放；寶箱重現 1.8 秒。需要先啟動機關，展示與洗牌期間無法插入使用。
- Focus 回能每秒 7 點；Relax 站定休息時每秒 5 點；其他有效情況每秒 1.8 點。上限 100，不影響人物移動。
- 一般衝擊：半徑 112、暈眩 1.8 秒、冷卻 3.2 秒。
- 心跳共鳴衝擊：半徑 185、暈眩 3.5 秒、冷卻 2.2 秒。ECG 實際決定共鳴時機，無須等待輪盤才能操作。

## 難度、獎勵與重玩

| 難度 | 生命 | 符文長度 | 寶箱交換次數 | 石橋／寶藏觀察時間 |
| --- | --- | --- | --- | --- |
| 輕鬆探險 | 5 | 4 | 3 | 6 秒 |
| 冒險家 | 4 | 5 | 5 | 4.5 秒 |
| 遺跡獵人 | 3 | 6 | 7 | 3.3 秒 |

高難度守衛更快，洗牌也更快。符文可有重複，但不會連續重複同一項；玩家要記住整串順序。

無受傷且未使用記憶視野完成一區，可得完美徽章。第一區完美過關得到古文透鏡，下一區每枚符文多亮 0.2 秒；第二區完美過關得到識破印記，最後一區少交換一次。每次進新區也補 1 點生命、35 點視野能量，上限不變。

寶石、解機關、首次震開守衛與較快完成房間都可得分；同一守衛不會被重複刷分。一般死亡會在營火重生並扣分，保留當區機關進度。各難度最佳分數儲存於瀏覽器 localStorage。完整結局列出分數、時間與徽章數；重新開始會重置本場紀錄、道具與隨機配置。

暫停、切換分頁、失去視窗焦點與實機訊號中斷會凍結玩家、守衛、洗牌、展示、能量與計時，並遮住線索；訊號恢復後由玩家按繼續。

## 實驗二：沿用原 ECG 電路與封包

根據 `115_1_g2_exp2.pdf` 第 24–26 頁，沿用 ECG 類比電路、Arduino Uno A0、HMSoft BLE 與原韌體。無需改為自訂 JSON 韌體。

- USB 注意：現場原程式的 Serial.println(value) 輸出純數字；本版需改為 Serial.print("*Q"); Serial.print(value); Serial.println("*"); 並上傳。藍牙原有 Q 封包不變。
- 原 ASCII 封包：`*Q512*`，0–1023 ADC counts。
- 名目取樣率 100 Hz；USB 115200 baud，BLE UART 9600 baud。
- HMSoft service FFE0、notify characteristic FFE1。
- 齒輪設定按「實驗二 BLE」或「實驗二 USB」；可搭配模擬 EEG 或實驗三回放。
- 偵測器約 1–2 秒暖機，以近兩秒 5／95 百分位範圍、自適應門檻、350 ms 不應期與回落重置偵測節奏；平線／飽和／極端振幅視為品質不足。

此心跳偵測器是遊戲原型，已用合成節奏測試，尚未以實際人體 ECG 校驗。報告的無線展示使用 Wavegen 正弦波，不能直接當作人體 R 波驗證。BLE 批次到達與名目時序可能影響 BPM。實機接收需支援的桌面 Chrome／Edge、安全來源（HTTPS 或 localhost）與使用者主動選擇設備。

### 2026-11-24 底噪校正修正

0 mV 實測對照中，舊版仍產生 44 次事件。新版預載同一組電路的底噪校正：12 個完整兩秒區塊的 5–95 百分位波幅，取區塊波幅第 95 百分位（45 ADC counts），乘 3 得到 135 counts 的有效波幅門檻。門檻只由 0 mV 對照推導，2 Hz 正對照用來檢查訊號是否保留。兩者仍是開發用資料，並非獨立盲測或人體 ECG 驗證。

低於門檻時不產生心跳事件，清除 BPM 與近期週期，遊戲依訊號失效流程暫停。BPM 顯示使用最近五個有效週期間隔的中位數；共鳴事件仍在原門檻觸發時發出，未等待顯示平滑。CSV 新增 calibration_min_span 與 bpm_instant，保留當時門檻及未平滑數字。

齒輪中的基準欄會顯示已套用的紀錄與門檻；可載入同一接線、同一增益、Wavegen 振幅 0 mV／偏移 0 V 的遊戲 CSV 重算。更換前端增益後不能直接沿用 135；弱訊號也可能被拒絕，必須重新校正並驗證。此門檻不能區分所有動作雜訊或不規則大幅波形。

詳見 docs/ECG_BENCH_VALIDATION.md。實測 CSV 是訊號源／底噪資料，未包含人體 ECG 或 EEG。

### 實驗室連線檢查（本次修訂）

開啟齒輪 →「實驗二 USB」或「實驗二 BLE」→ 展開「實驗二連線檢查與原始值紀錄」。可查看最近 200 筆 ADC 波形、累計接收筆數、數值範圍與平均抵達速率；即使偵測器尚未通過品質門檻，也能記錄實際收到的數值。負向訊號可勾選「偵測負向波峰」，變更後重新暖機。

「開始紀錄」只記錄實際 USB／BLE ADC，不含模擬心跳或 EEG；「下載 CSV」會停止並匯出。上限 60,000 筆，重新開始會清除前次紀錄，請先下載。CSV 包含 sample_index、nominal_100hz_ms、batch_arrival_ms、adc、detected_beat、quality、bpm、source、calibration_min_span、bpm_instant。名目時間依序號及 100 Hz 推算；抵達時間是瀏覽器收到批次的時間，兩者都不是硬體時間戳記，不能據此證明韌體零漏取樣或精準 R 波時刻。顯示的接收平均速率也不等於已驗證的裝置取樣率。

意外斷線後維持原先選定的實機來源並暫停遊戲，不會偷偷補上模擬心跳。「中斷設備」也保留來源選擇；要回到模擬，請明確按「切回模擬心跳」或切換訊號模式。EEG WebSocket 與 USB／BLE ECG 可獨立連線；當選用實體 ECG 時，橋接的 ECG／status 訊息不覆蓋該路品質。過期 EEG 分類不能靠 status 更新延長，只有 status 而沒有分類也不視為 EEG 就緒。

完整現場步驟見 [LAB_CHECK.md](docs/LAB_CHECK.md)。本次程式測試使用模擬設備與合成訊號，尚未代替真實電路、人體 ECG 或完整瀏覽器驗收。

## 實驗三：全班模型與舊版回放

2026-11-25 已新增全班匿名資料的訓練、受試者分組評估、可載入模型及逐窗分類回放。完整方法與結果見 [CLASS_EEG_INTEGRATION.md](docs/CLASS_EEG_INTEGRATION.md)。2026-12-01 使用者確認 1＝Relax、2＝Focus、3＝Stroop，取樣率與本組相同為 512 Hz。私有整合包已更新模型名稱及逐窗回放，Focus／Relax 可對應遊戲回能；未重新訓練或更動評估。公開 repository 不附全班模型或回放。

全班原始資料、模型與回放只放在相鄰的 heartbeat-treasure-data 私有目錄，未寫入公開發布目錄。整合包保留兩個相鄰資料夾後，以原本 serve.py 啟動即可自動載入全班模型回放；純遊戲回放不需要安裝 sklearn。即時分類工具另外需要 Python 3.11 以上及 tools/eeg-requirements.txt，；BrainLink 接收端已由 tools/brainlink_live.py 提供。

早期版本曾通過 42 項 JavaScript 測試與 5 項 Python EEG 測試；目前的測試及硬體驗證範圍見 [即時整合紀錄](docs/LIVE_LAB_20261201.md)。新模型的原始 TXT 檔案推論與回放逐窗相符；完整三關瀏覽器重跑仍受 Chromium 啟動失敗限制。

### 舊版 90 段回放來源（保留原說明）


來源是 `115_1_g2_exp3.zip` 中的 90 筆 BrainLink 記錄與 `results_final/predictions.csv` 的 SVM 結果。原取樣率 512 Hz；0=Relax、1=Focus、2=Stroop。使用既有 `predicted` 與 `low_quality`，不拿真實標籤冒充分類輸出，也沒有加入外部資料。

本機回放檔保留 90 筆原分類、原始約 20 秒時長與顯示用降採樣波形（64 Hz，並非新推論輸入）。保留來源 SHA-256 供比對；網頁只顯示匿名編號。依活動情境選取已錄製的 Focus／Relax 片段，展示既有模型的輸出。**這是情境回放，不是玩家即時腦波。**

此段只描述舊版 90 段回放，不代表目前全班模型或即時接收器的狀態。原壓縮檔沒有 `.pkl`、`.joblib`、`.onnx` 等已擬合模型；`frozen_settings.json` 只有設定。其主要分類流程需要整段離線資料與批次校準，本專案沒有重新執行 fit 或宣稱已完成即時 EEG。若需要實機腦波，仍需可直接載入的既有模型與接收／推論程式，透過下面介面傳送分類。資料是三人 90 筆，不能據此宣稱已符合全班 21 人要求。

## 即時訊號橋接

「實機 EEG ＋ ECG」可接收既有處理程式輸出的 WebSocket JSON：

```json
{"type":"eeg","label":"Focus","quality":1}
{"type":"ecg","beat":true,"bpm":72,"quality":1}
{"type":"status","eeg":true,"ecg":true}
```

兩路品質狀態有效期 3 秒，EEG 分類有效期 30 秒；可用 status 持續回報接收品質，但不能藉此延長舊分類。ECG 心跳須是偵測後的有效事件；接收端另抑制 300 ms 內重複事件。

`tools/signal_bridge.py` 僅把既有接收程式的 JSON lines 從標準輸入轉送到本機 WebSocket，不訓練、不分類、不捏造訊號：

```bash
python3 -m pip install -r tools/requirements.txt
python3 your_existing_receiver.py | python3 tools/signal_bridge.py
```

預設聽取 `127.0.0.1:8765`。HTTPS 網站可能需要 WSS；本機展示可透過 localhost 網頁使用 WS。原實驗三離線 `main.py` 不能直接當成即時接收程式。

## 驗證與檔案

```bash
npm test
```

2026-12-01 同步前通過 45 項 JavaScript 與 18 項 Python 測試。規則與訊號檢查包括移動、難度、隨機路線連通、衝刺碰撞、符文順序、洗牌身分、逃脫、死亡、前關獎勵、EEG 回能與 ECG 共鳴，以及新增的連線與紀錄回歸測試。

`tests/browser-check.cjs` 以真實鍵盤操作走過全部三區、追逐移動符文、追蹤洗牌寶箱並逃脫，另檢查暫停、手機觸控與訊號失效。需要另行安裝 Playwright 與測試瀏覽器。測試中的狀態讀取只由測試路由注入，正式遊戲沒有公開作弊或除錯介面。

- `dist/index.html`、`style.css`：全螢幕遊戲介面與說明。
- `dist/adventure-engine.mjs`：人物、敵人、機關、難度、獎勵與碰撞。
- `dist/adventure-renderer.mjs`：原生 Canvas 像素角色、場景與動畫。
- `dist/adventure.mjs`：鍵盤、觸控、訊號整合與 UI。
- `dist/signals.mjs`：BLE／USB／WebSocket、Q 封包與 ECG 原型偵測。
- `serve.py`：本機啟動工具，從發布目錄外讀取 EEG 回放。

本 repository 與網站封裝只含遊戲程式，不包含 EEG 原始資料或回放檔。字型可使用 Google Fonts，離線時回退系統字型。進行中的遊戲不會自動保存，只有最高分保留在本機瀏覽器。

## 重新產生文件 PDF

遊戲本身不需要這些開發套件；只有修改文件時才需安裝：

```bash
npm install --no-save playwright
npx playwright install chromium
node tools/build_documents.cjs
```

原稿使用 Google Fonts，產生 PDF 時需能下載中文字型。已產生的兩份 PDF 均有嵌入字型、可搜尋文字，每份四頁。

### 2026-12-01 快速干擾防護

今日 1 Hz／1.5 Hz 台架補測收到快速干擾，原波幅檢查誤報 158～162 BPM。已新增快速跳動拒絕判斷與對應提示，品質不合格時清空 BPM、暫停共鳴；原始 ADC 仍可下載。兩份失敗紀錄離線重播均為零事件，前次 2 Hz 與 0 mV 回歸維持原結果。此為當日修復接線前的失敗紀錄；修復後 1 Hz／1.5 Hz 及遊戲連動已通過，詳見 [即時整合紀錄](docs/LIVE_LAB_20261201.md) 與 [驗證紀錄](docs/ECG_BENCH_VALIDATION.md)。



## BrainLink 即時接收（v2.2.3，已完成現場連動）

新增 tools/brainlink_live.py：ThinkGear serial 原始 EEG → 既有 fitted 模型 → 本機 WebSocket。預設 COM4、115200 baud、ws://127.0.0.1:8765，ECG 由瀏覽器獨立使用 Arduino COM5。需先停止占用 COM4 的課堂程式。使用 tools/brainlink-requirements.txt 安裝依賴；模型仍放在公開原始碼之外。

只使用原始波形與既有模型，不把儀器內建專注／放鬆值冒充成模型分類。接觸不良、訊號過期、壞封包及速率明顯不符會停用 EEG；不記錄或上傳原始腦波。已用合成串流驗證接收流程，並於 2026-12-01 由現場截圖與錄影確認 Windows／BrainLink COM4 接收、模型輸出及雙路遊戲連動。協定：https://developer.neurosky.com/docs/doku.php?id=thinkgear_communications_protocol


v2.2.2 依使用者提供之課堂錄製程式及原廠 SDK 範例，將預設 baud 對齊 115200。新增 --probe-seconds 20 通訊診斷模式（無原始腦波寫檔、無模型擬合），品質欄位與 Attention／Meditation 分開顯示；內建數值不代替既有模型分類。現場已確認此序列埠設定可接收良好品質與模型分類；先前關機事件的根因未經獨立確認。
