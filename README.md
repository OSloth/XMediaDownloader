# X Media Downloader

作者／維護者：**懶斯**

X / Twitter 網頁版媒體下載工具，支援 Tampermonkey。提供貼近原生操作列的下載圖示，不含廣告、追蹤或第三方解析服務。

## 安裝（本機驗收）

1. 開啟 Tampermonkey 管理面板，停用其他同類下載腳本。
2. 開啟原本的 X Media Downloader，將 `XMediaDownloader.user.js` 全部內容覆蓋原有內容並儲存。若管理器因名稱改變建立新項目，停用舊項目，僅保留 v1.2.3。
3. 重新整理 X；下載圖示應出現在書籤與分享之間。找不到原生操作列時，會先顯示備用圖示。

## 功能

- 圖片使用 `name=orig`，儲存 CDN 回傳檔案而非重新編碼；未知副檔名時先依 Blob MIME 判斷。
- 已取得的 MP4 立即提交下載；優先採用 API 中最高位元率的 MP4，只有 DOM MP4 時採用可取得的版本（不保證最高畫質）。GIF 儲存為 MP4。
- 每次最多三個下載工作（跨推文共用佇列）；已知媒體不等待缺少的影片。
- 只在使用者點擊下載且欠缺 MP4，或主動取得舊紀錄封面時查詢 X 公開嵌入端點（5 秒逾時）；不在背景對全部推文發起額外 API 請求。
- 旁聽 X 已取得的 JSON，支援 `media_entities2`、`extended_entities` 等資料格式；動態掃描 DOM。
- 不支援僅有 HLS 串流而無 MP4 的影片；公開嵌入端點不一定能提供所有推文。

## 設定、重複偵測與歷史紀錄

油猴選單 → **X Media Downloader：設定**。不需修改 JavaScript。

- 檔名模板預設 `{user}_{tweet_id}_{type}_{index}`，資料夾預設留空（沿用舊版行為）。副檔名自動附加，不要在模板內填寫。
- 設定面板內的「命名變數與使用說明」可展開查看用途及範例，選擇檔名或資料夾後點擊變數，即可插入游標位置並更新預覽。
- 可用變數：`{user}` 帳號、`{tweet_id}` 推文 ID、`{type}` 媒體類型（photo/video/gif）、`{index}` 序號、`{media_id}` 媒體識別碼、`{date}`、`{year}`、`{month}`、`{day}`（本機下載日期）。
- 例如資料夾 `X/{user}/{type}`、檔名 `{tweet_id}_{index}` → `X/alice/photo/123456789_01.jpg`。建議油猴設定 Download Mode → Browser API，允許下載權限及相關副檔名。只能使用預設下載目錄下的相對路徑，不支援任意磁碟絕對路徑。瀏覽器或擴充套件可能改名、合併路徑或忽略子資料夾；實際行為須在本機驗收。未知圖片格式以 Blob 下載需 Tampermonkey 5.4.6226+。
- 預設自動跳過已成功記錄的媒體，以圖片 CDN ID 或可辨識的影片 CDN ID 為基礎，不依賴檔名、畫質或推文 ID。其他不標準的影片路徑可能只能依 URL 路徑比對，無法保證所有轉碼版本都可辨識。排隊及進行中的同頁下載也會去重；不同分頁同時開始同一媒體仍可能重複。
- 操作列維持 34×34 px 固定圖示；詳細數量顯示於頁面底部浮動通知及按鈕提示，不占推文操作列。
- **X Media Downloader：下載歷史** 可依帳號、檔名、推文 ID 搜尋，按媒體類型篩選及分頁；顯示左側固定尺寸的圖片縮圖、影片及 GIF 封面，可開啟原推文、直接重新下載單筆媒體、單獨移除紀錄，或確認後清除全部紀錄。每個媒體保留最近一次成功下載的紀錄，而非每次重下載的事件日誌。
- 只有 GM_download 回報完成才記錄成功；失敗或取消可重試。歷史僅記錄請求檔名、相對路徑、帳號、推文 ID、媒體 ID、類型、時間、v1.2.2 起新增的 CDN 媒體網址與格式，以及 v1.2.3 起的封面網址，不會掃描磁碟或確認檔案仍存在，也無法直接打開本機檔案。v1.2.0 以前的下載不會自動匯入；手動刪除本機檔案後，可直接點選歷史中的「重新下載」，不必移除紀錄。
- 重新下載直接下載單筆媒體，略過歷史去重、保留原請求檔名與相對路徑，使用瀏覽器的 uniquify 衝突策略；成功才更新紀錄時間，失敗保留舊紀錄。舊版圖片可由媒體 ID 還原；舊版影片需從快取、DOM 或 X 公開端點找到同一媒體，否則提示開啟原推文再試。歷史網址若失效也可能無法下載。
- 歷史縮圖僅向 `pbs.twimg.com` 載入小尺寸圖片（延遲載入、不傳 referrer、不下載影片作預覽）。既有圖片可由媒體 ID 還原；舊影片優先用精確匹配的快取或 DOM 封面，缺少時可按「取得封面」查詢 X 公開端點。媒體已刪除或 CDN 失效時顯示替代文字，不保證永久可見。縮圖不保存圖片本體。
- 所有設定及紀錄皆儲存在油猴腳本私有 GM 儲存空間，跨頁面與重新整理保留；不會將歷史資料整批上傳；開啟歷史時會向 X 圖片 CDN 請求縮圖，主動取得封面時會向 X 公開嵌入端點查詢推文 ID。同一油猴腳本的不同 X 登入帳號共用資料；移除腳本或清除儲存可能遺失紀錄。

## 隱私與權限

`unsafeWindow` 用於旁聽原生 Fetch、XHR 及啟動時 JSON.parse，不讀取 Cookie 或 Token，不保存完整 API 回應。`GM_download`、`GM_xmlhttpRequest` 用於媒體下載與必要的公開備援。`@connect` 僅包含 `pbs.twimg.com`、`video.twimg.com`、`cdn.syndication.twimg.com`。`GM_getValue` / `GM_setValue` / `GM_listValues` / `GM_deleteValue` 用於上述本機設定與紀錄。沒有外部程式庫、遠端程式碼、廣告或追蹤。請只下載有權下載的內容。

## 效能診斷

油猴選單 → X Media Downloader：診斷資訊。

| 欄位 | 意義（ms） |
|---|---|
| resolveMs | 本地媒體解析耗時 |
| firstDispatchMs | 點擊後第一個下載工作開始提交的時間（含佇列等待） |
| fallbackMs | 必要的公開備援查詢耗時；未使用為 N/A |
| completeMs | 本次所有下載工作完成總耗時 |
| active / peak / queued | 執行中 / 歷史最大併發 / 等候的工作數 |
| nativeButtons | 成功放置於原生操作列的按鈕數 |

firstDispatchMs 不是瀏覽器下載面板顯示時間，也不是 CDN 首位元組時間；未知圖片格式須先取得 Blob。診斷不包含帳號、推文 ID 或媒體網址。

## 維護結構

- `XMediaDownloader.user.js`：完整可安裝腳本，依序分為設定、API 解析、DOM 相容、備援查詢、下載佇列、UI/SPA 監控。
- `README.md`：安裝、功能、限制及診斷。
- `CHANGELOG.md`：版本變動。
- `LICENSE`：X Media Downloader Personal Use License 1.0，正式自訂非商業個人使用授權。
- `PUBLISH.md`：GitHub / Greasy Fork 發布步驟。
- `tests/test_browser.py`：離線 Chromium 回歸測試（模擬 DOM 與油猴 API，不會下載真實推文）。
- `requirements-dev.txt`：測試相依套件，不是腳本執行依賴。

## 測試

語法檢查：`node --check XMediaDownloader.user.js`

安裝測試套件：`python -m pip install -r requirements-dev.txt`

安裝測試瀏覽器：`python -m playwright install chromium`

執行：`python -m unittest discover -s tests -v`

可選擇以環境變數 `CHROMIUM_PATH` 指定本機 Chromium 執行檔。

## 授權及來源

自 v1.2.3 起，本專案採用 **X Media Downloader Personal Use License 1.0**（`LicenseRef-XMD-Personal-Use-1.0`）。著作權聲明：Copyright (c) 2026 懶斯。允許免費個人非商業使用及私人修改，禁止未經授權營利、加入營利廣告、收費或再發布（包含修改版本）。詳見 `LICENSE`。本專案為原始碼公開免費軟體（Source-available Freeware），非 OSI 開源授權。其他依法取得的權利、第三方授權及法定例外不受影響；公開發布前仍宜確認實際權利範圍。

本地版本未設定任何外部更新網址。正式發布時由自己控制的 Greasy Fork 或 GitHub 來源提供更新。
