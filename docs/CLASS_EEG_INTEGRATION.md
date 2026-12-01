# 全班 EEG：資料稽核、受試者分組模型與遊戲整合

2026-11-25。全班原始資料、模型權重、預測回放及逐筆結果都放在公開原始碼目錄以外的 heartbeat-treasure-data。這份文件描述功能與方法，沒有內嵌全班原始波形。

## 2026-12-01 確認的來源資訊

使用者確認檔名任務 1＝Relax、2＝Focus、3＝Stroop；取樣率沿用本組實驗三的 512 Hz。確認依據保留在 private 資料夾的 metadata_to_confirm.json；原始 ZIP 本身沒有附 README。

已使用 confirm_eeg_metadata.py 為原有模型附加任務名稱並重新匯出逐窗回放，沒有重新擬合模型、查看測試結果調參、變更受試者切分或收集新 EEG。Focus／Relax 專屬回能依模型預測觸發；Unknown 維持一般回能。Task 編號支援仍保留，供未確認來源使用。

## 已執行的資料處理與比較

- 21 位匿名受試者、630 段，任務 1／2／3 各 210 段。
- 619 段各 10,240 點，11 段略短；未發現非有限值或完全平線。
- S13 與 S14 有 6 組內容完全相同的跨受試者檔案，共 12 段，先全部隔離；不修改原始資料，也不指定哪個匿名受試者才是正本。4 秒視窗的跨受試者相同內容也只落在這 12 段。
- 剩餘 618 段形成 5,551 個視窗；15 個視窗因 ADC 端點命中比例達 2% 被品質門檻拒絕。這是數值端點檢查，不是已驗證的完整動作雜訊偵測。
- seed=1151 固定受試者切分：16 位開發、5 位保留測試。開發組使用 4 折 GroupKFold 比較 LDA、SVM、Random Forest、MLP；依開發組視窗 macro F1 選出 LDA，之後才查看保留測試結果。
- 標準化及模型只在各訓練折 fit。相同人的紀錄／重疊視窗不跨越訓練與驗證；跨人完全相同的紀錄先隔離。

## 分類與資料流

每次決策只用當下已收到的最近 4 秒原始數值，每 2 秒更新。1～40 Hz 四階 Butterworth 使用因果 SOS 濾波，捨棄該視窗最初 1 秒作濾波暖機。27 個特徵包括分頻帶功率、相對功率、頻帶比值、頻譜熵與 Hjorth 等時域特徵。不使用整段未來資料做標準化或批次校正。

先前 90 段舊結果是情境回放；這次新格式只輸出保留受試者的逐窗模型預測，按固定順序循環。遊戲中的「專注／休息」情境不再決定挑選哪一類片段。整段投票結果只用於報表，不會提前作為遊戲的 4 秒決策。

模型分數低於開發組預先固定的門檻時輸出 Unknown，維持一般回能；原始訊號品質不佳則 quality=0，沿用訊號未就緒流程。模型分數不等於已校準的正確機率。回放訊號時鐘可在遊戲暫停期間繼續前進，讓品質不佳片段之後可以恢復，避免停在壞片段造成無法恢復。

## 已觀察到的保留受試者結果（512 Hz）

LDA：4 秒視窗 accuracy 61.96%、macro F1 61.30%；約 20 秒整段投票 accuracy 66.67%。後者使用整段資料，不可當成每次遊戲更新的辨識準確率。保留測試組 5 位共 150 段、1,346 個視窗，原始品質門檻接受率 100%。多數類別基準約 33.36%。

四個模型的保留測試視窗 accuracy：LDA 61.96%、SVM 59.21%、RF 53.05%、MLP 54.53%。MLP 的開發／最終擬合共有 5 次達到 250 次迭代上限；仍保留該預先設定及結果，不在查看測試後繼續調整。

新使用者差異明顯：LDA 各保留受試者的視窗 accuracy 約 34.44%～88.15%。因此目前適合以原型分類回放及訊號整合展示，不能宣稱每位使用者都能可靠以當下腦波控制遊戲。

## 使用方式

### 遊戲回放：不需要安裝機器學習套件

保留整合包中兩個相鄰資料夾：heartbeat-treasure、heartbeat-treasure-data。進入 heartbeat-treasure 執行 py -3 serve.py，以 Chrome／Edge 開啟 啟動器顯示的本機網址（8080 無法使用時自動換埠）。伺服器會在本機載入 heartbeat-treasure-data/brainlink-replay.json。也可以在遊戲設定手動選擇該 JSON。資料只供本機使用，不會上傳。

齒輪與狀態列會標示「全班 EEG 模型回放」。已確認 1＝Relax、2＝Focus、3＝Stroop，顯示名稱來自逐窗模型預測；分數不足顯示 Unknown。可同時連接已驗收的實驗二 USB ECG（COM5、Q 封包、135 counts 底噪門檻）。

### 模型推論與重現

Python 3.11 以上，安裝 tools/eeg-requirements.txt。模型由 scikit-learn 1.8.0 產生，建議使用相同版本。模型權重位於相鄰的 heartbeat-treasure-data/class-eeg/model-run/three_task_model.joblib。

    python tools/eeg_infer.py --model ../heartbeat-treasure-data/class-eeg/model-run/three_task_model.joblib --file PATH_TO_RAW_TXT

TXT 模式預設依取樣率播放，輸出會標示 recorded_replay；--fast 僅供離線檢查，不是即時量測。

即時資料可由既有接收程式輸出單個原始數值一行，或 raw_eeg JSON：type=raw_eeg、fs=512、samples=數值陣列，再以標準輸入接入 eeg_infer.py，經 signal_bridge.py 轉送遊戲。接收程式與模型訓練是不同工作；2026-12-01 已加入並現場驗證 BrainLink ThinkGear 接收端 tools/brainlink_live.py；直接使用方式見 [即時整合紀錄](LIVE_LAB_20261201.md)。

    python YOUR_RAW_RECEIVER.py | python tools/eeg_infer.py --model MODEL_PATH | python tools/signal_bridge.py

兩個 source 都會帶來源資訊；檔案回放不會在遊戲標成玩家即時腦波。使用標準輸入仍需要設備接收端正確解碼與相同單位、取樣率，不能把 Focus／Relax 既成數值當作原始 EEG samples。

訓練工具 train_class_eeg.py 接受原始 ZIP 與 --output 私有目錄；export_class_eeg_replay.py 僅匯出保留受試者預測。詳見整合包中獨立 HTML 報告、protocol.json、evaluation.json、heldout_predictions.csv 及原始數值 SHA-256 清單。

## 驗證範圍

42 項 JavaScript 測試通過，保留既有 ECG 及三關規則測試；另有 5 項 Python EEG 特徵、分塊一致性、品質與任務映射測試通過。實際 fitted 模型的 TXT 推論與匯出回放逐窗相符，150 段 JSON 通過遊戲格式驗證。

本環境 Chromium 啟動失敗，未重跑完整三關瀏覽器全流程；BrainLink 即時硬體與第一關連動已於 2026-12-01 經現場錄影確認，尚未重跑完整三關瀏覽器自動操作。先前 ECG 的 USB 現場驗收與本次 EEG 模型比較應分開報告。
