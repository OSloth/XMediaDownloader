# X Media Downloader

**一鍵下載 X（Twitter）的原尺寸圖片、影片與 GIF，輕鬆管理你的媒體收藏。**

![Version](https://img.shields.io/badge/version-1.2.7-1d9bf0) ![Tampermonkey](https://img.shields.io/badge/Tampermonkey-supported-00485b) ![License](https://img.shields.io/badge/license-Personal%20Use-orange) ![Ads](https://img.shields.io/badge/ads-none-success)

[安裝腳本](#安裝方式) · [功能特色](#功能特色) · [使用教學](#使用教學) · [常見問題](#常見問題) · [問題回報](https://github.com/OSloth/XMediaDownloader/issues)

X Media Downloader 是一款專為 X 網頁版設計的 Tampermonkey（油猴）腳本。下載圖示直接融入推文的原生操作列，無須跳轉第三方下載網站，即可保存媒體並管理下載紀錄。

**免費個人使用、無廣告、無追蹤、不依賴第三方下載服務。**

## 功能特色

| 功能 | 說明 |
| --- | --- |
| 原尺寸圖片 | 直接保存 X CDN 提供的原尺寸圖片，不透過 Canvas 重新壓縮。 |
| 影片與 GIF | 直接下載 MP4；有多種 MP4 畫質資訊時優先選擇最高位元率版本。X 的 GIF 可選 MP4 或本機轉換為 GIF。 |
| 原生介面 | 下載圖示融入推文操作列，支援 X 的動態頁面；狀態及浮動提示不擠壓操作列。 |
| 快速下載 | 預先解析可取得的媒體資訊，最多三個下載工作同時執行。 |
| 自訂檔名及資料夾 | 自由組合帳號、推文 ID、媒體類型、日期等變數，並即時預覽路徑。 |
| 重複偵測 | 自動跳過已有成功下載紀錄的媒體，不因更換檔名或資料夾而失效；同一影片的 MP4 與轉換 GIF 分開記錄。 |
| 下載歷史 | 支援縮圖、影片封面、搜尋、類型篩選、重新下載、轉存 GIF 與移除紀錄。 |
| 隱私保護 | 設定及下載歷史保存在油猴的本機儲存空間，不上傳至第三方服務。 |

## 安裝方式

### 1. 安裝 Tampermonkey

前往 [Tampermonkey 官方網站](https://www.tampermonkey.net/)，安裝適用於你的瀏覽器的擴充功能。

建議使用最新版 Tampermonkey；未知格式圖片的 Blob 下載功能需要 Tampermonkey 5.4.6226 或更新版本。

### 2. 安裝 X Media Downloader

| 發布平台 | 安裝入口 |
| --- | --- |
| GitHub | [安裝 X Media Downloader](https://raw.githubusercontent.com/OSloth/XMediaDownloader/main/XMediaDownloader.user.js) |
| Greasy Fork | 尚未發布，正式上架後將補上安裝連結。 |

點擊安裝入口後，在 Tampermonkey 安裝畫面確認腳本資訊並按下安裝。如果瀏覽器僅顯示程式碼，也可以將完整內容複製至 Tampermonkey 管理面板的新腳本中，再儲存。

建議先停用其他同類下載腳本，避免重複按鈕或功能衝突。安裝完成後，開啟或重新整理 [X](https://x.com/)。

> 更新既有版本時，請直接更新原腳本，不要先解除安裝，以免遺失設定及下載歷史。目前腳本尚未指定正式自動更新網址。

## 使用教學

### 一鍵下載媒體

1. 在 X 找到包含圖片、影片或 GIF 的推文。
2. 點擊推文操作列中，位於書籤與分享按鈕之間的下載圖示（↓）。
3. 純圖片推文會立即下載；含影片或 GIF 的推文會開啟下載選單，可選「下載媒體（依設定）」、「下載 MP4（僅影片）」或「轉存 GIF（僅影片）」。
4. 等待下載完成，頁面下方將顯示下載結果。

同一則推文內的多個媒體會一併處理，已取得網址的媒體不需要等待其他媒體完成解析。若無法找到原生操作列，腳本會嘗試顯示備用下載圖示。

### GIF 輸出格式

在 **X Media Downloader：設定 → X GIF 貼文儲存格式** 中選擇：

- **MP4（預設）**：直接下載 X 提供的原始影片，速度較快。
- **GIF（本機轉換）**：將 X 的 GIF 影片轉為真正的 `.gif` 動畫檔，不需要第三方轉檔網站。

一般影片預設下載 MP4；可在推文下載選單直接選擇 **轉存 GIF（僅影片）**，不需先下載 MP4，也可在下載歷史的 MP4 紀錄點擊 **轉存 GIF**。選單中的 MP4 或 GIF 僅處理影片，不包含同一推文的圖片。原 MP4 紀錄與檔案不會被覆蓋。此功能重新取得 X CDN 的來源影片，並非讀取本機硬碟上的 MP4。

轉換規格：輸出長邊最多 480 px（不放大）、10 FPS、256 色固定色盤、循環播放、無音訊。腳本不再限制來源大小、影片時長、輸出大小或總轉換時間；仍受瀏覽器記憶體、解碼能力及下載機制等實際條件影響。過大的檔案可能造成頁面無回應或轉換失敗。預設來源達 10 MiB 或 10 秒時，會在取得來源影片後、編碼前顯示大小、時長及風險，詢問是否繼續。可在設定取消勾選「顯示 GIF 轉換警告」，關閉確認視窗後直接轉換。取消不寫入新紀錄，也不影響既有 MP4。GIF 可能比 MP4 更大，且會降低畫質、色彩、幀率並移除音訊；轉換期間 CPU 和記憶體使用量可能增加。建議使用支援 Blob 下載的 Tampermonkey（官方文件標示 v5.4.6226 起），並允許 GIF 副檔名下載。

轉換時會顯示獨立的浮動進度條：取得來源 MP4（可得總大小時顯示百分比）、讀取影片資訊、等待確認（如需）、逐幀編碼（已完成幀數／總幀數與百分比）、儲存 GIF。來源大小未知或儲存時顯示不定進度，不估算整體百分比。儲存前可點擊「取消轉換」停止來源取得或編碼；儲存階段交由瀏覽器處理。結束、取消或失敗時自動收起；關閉歷史面板不會中止轉換。進度不占用推文操作列，也不受警告開關影響。

### 自訂檔名及資料夾

點擊瀏覽器工具列的 Tampermonkey 圖示，選擇 **X Media Downloader：設定**。

預設檔名模板：

```text
{user}_{tweet_id}_{type}_{index}
```

預設資料夾模板為空白，檔案將儲存至瀏覽器的下載目錄。副檔名由腳本自動附加，不需要在模板內填寫。

設定面板提供可展開的「命名變數與使用說明」，點擊變數即可插入指定欄位，並即時查看儲存路徑預覽。

#### 命名變數

| 變數 | 說明 | 範例 |
| --- | --- | --- |
| `{user}` | 推文作者帳號 | `alice` |
| `{tweet_id}` | 推文 ID | `123456789` |
| `{media_id}` | 媒體識別碼 | `ABC` |
| `{type}` | 媒體類型 | `photo` / `video` / `gif` |
| `{index}` | 媒體序號（從 01 開始） | `01` |
| `{date}` | 下載日期 | `2026-12-07` |
| `{year}` | 下載年份 | `2026` |
| `{month}` | 下載月份 | `12` |
| `{day}` | 下載日 | `07` |

日期變數使用本機下載日期，而非推文發布日期。

#### 分類範例

| 分類方式 | 資料夾模板 |
| --- | --- |
| 不分類 | 留空 |
| 依作者分類 | `X/{user}` |
| 依媒體類型分類 | `X/{type}` |
| 依作者及媒體類型分類 | `X/{user}/{type}` |
| 依年月及作者分類 | `X/{year}/{month}/{user}` |

例如將資料夾設定為 `X/{user}/{type}`，檔名設定為 `{tweet_id}_{index}`，即可形成如下結構：

```text
Downloads/
└── X/
    └── alice/
        ├── photo/
        │   ├── 123456789_01.jpg
        │   └── 123456789_02.png
        ├── video/
        │   └── 123456790_01.mp4
        └── gif/
            └── 123456791_01.mp4
```

> 建議在 Tampermonkey 設定中將 Download Mode 設為 Browser API，並允許相關下載權限及副檔名。資料夾僅支援下載目錄下的相對路徑，實際檔名及子資料夾仍受瀏覽器與擴充功能限制。

### 重複偵測

預設啟用「自動跳過已有成功紀錄的媒體」。腳本會以可辨識的媒體識別碼判斷，而非單純比對檔名。只有油猴回報下載成功才會建立紀錄，下載失敗或取消仍可重試。

如果想再次保存同一個媒體，可以直接在下載歷史點擊「重新下載」，或移除該筆紀錄後回到原推文再次下載。也可以在設定中關閉自動跳過功能。

### 下載歷史

在 Tampermonkey 選單選擇 **X Media Downloader：下載歷史**，即可管理已保存的媒體。

- 查看圖片縮圖、影片及 GIF 封面。
- 依帳號、檔名、推文 ID 搜尋，或依媒體類型篩選。
- **開啟原推文**：回到媒體來源。
- **重新下載**：直接再次下載單筆媒體，保留原本請求的檔名及資料夾；成功後更新紀錄時間。
- **移除紀錄**：刪除該筆歷史並解除重複偵測，不會刪除本機檔案。
- **清除全部紀錄**：確認後清除下載歷史，所有對應媒體皆可重新下載。

縮圖使用 X CDN 的小尺寸圖片，不會為了顯示封面而下載整部影片。缺少封面的舊影片紀錄可嘗試點擊「取得封面」。

## 常見問題

<details>
<summary><strong>為什麼找不到下載圖示？</strong></summary>

確認 Tampermonkey 與腳本已啟用，必要時依瀏覽器提示開啟使用者腳本權限。重新整理 X，並確認推文含有媒體。若仍無法使用，請透過診斷資訊回報問題。

</details>

<details>
<summary><strong>為什麼影片無法下載，或不是最高畫質？</strong></summary>

腳本優先選擇可取得的最高位元率 MP4。如果只能從網頁取得單一 MP4，則使用該版本，不保證最高畫質。只有 HLS 串流而沒有 MP4 的影片暫不支援；部分推文也可能因媒體或 API 限制而無法解析。

</details>

<details>
<summary><strong>為什麼 GIF 下載後是 MP4？</strong></summary>

X 的 GIF 媒體通常以影片格式提供，預設保存 MP4。可在設定切換至 GIF，或在推文下載選單、歷史紀錄點擊「轉存 GIF」。GIF 轉換需要時間、可能增加檔案大小、降低色彩及畫質，且無音訊。預設來源達 10 MiB 或 10 秒時會顯示確認提示（可在設定關閉）；不設固定大小、時長或總轉換時間上限，實際能否完成取決於裝置及瀏覽器。若只希望保存原始畫質，建議保留 MP4。

</details>

<details>
<summary><strong>為什麼資料夾或檔名沒有按照設定保存？</strong></summary>

請確認 Tampermonkey 使用 Browser API 下載模式，並檢查瀏覽器的下載設定。瀏覽器可能調整實際檔名、處理同名檔案或忽略子資料夾設定。

</details>

<details>
<summary><strong>我刪除了本機檔案，為什麼還是被判定為重複？</strong></summary>

油猴腳本無法任意掃描本機硬碟，重複偵測依據的是成功下載紀錄，而非磁碟上的實際檔案。請使用歷史中的「重新下載」或移除對應紀錄。舊版本尚未記錄的下載也不會自動匯入；不同分頁同時下載同一媒體仍可能重複。

</details>

<details>
<summary><strong>為什麼歷史縮圖消失，或無法重新下載？</strong></summary>

歷史保存的是媒體資訊及網址，不是媒體檔案本身。如果原推文遭刪除、CDN 網址失效或舊紀錄缺少必要資料，縮圖與重新下載可能無法使用。舊影片可嘗試開啟原推文後再試。

</details>

<details>
<summary><strong>下載歷史會跨裝置或 X 帳號同步嗎？</strong></summary>

腳本本身不提供雲端同步。資料保存在 Tampermonkey 的腳本儲存空間，同一腳本的不同 X 登入帳號會共用紀錄。解除安裝腳本或清除儲存可能遺失歷史。

</details>

## 隱私與安全

- 不包含廣告、追蹤程式、外部 JavaScript 或第三方下載網站。
- 不讀取登入 Cookie 或 Token，也不儲存完整 API 回應。
- 媒體下載與縮圖來自 X 的 CDN；必要時使用 X 的公開嵌入端點查詢媒體資訊。
- 不會在背景對所有推文逐筆發送額外 API 請求。
- 設定及下載歷史保存在本機油猴儲存空間，不會將歷史資料整批上傳。

請只下載你有權保存的內容，並遵守相關著作權、隱私規範及平台規則。

## 問題回報與功能建議

歡迎透過 [GitHub Issues](https://github.com/OSloth/XMediaDownloader/issues) 提交問題或功能建議。

回報問題時，建議附上腳本版本、瀏覽器與 Tampermonkey 版本、問題描述、重現步驟，以及必要的畫面截圖。若涉及下載延遲或解析失敗，可在 Tampermonkey 選單開啟 **X Media Downloader：診斷資訊**，提供相關結果。

請勿附上登入憑證、Cookie、私人推文或其他敏感資訊。

## 版本紀錄

目前版本：**v1.2.7**

完整更新內容請參閱 [CHANGELOG.md](CHANGELOG.md)。開發及發布相關說明請參閱 [PUBLISH.md](PUBLISH.md)。

<details>
<summary>開發與測試</summary>

腳本主程式為 `XMediaDownloader.user.js`，無須安裝額外的 JavaScript 程式庫。開發測試使用 Python、Playwright 與 Chromium，模擬 X DOM 和油猴 API，不會下載真實推文。GIF 測試使用合成 MP4 素材及 Pillow 驗證輸出動畫。

```bash
node --check XMediaDownloader.user.js
python -m pip install -r requirements-dev.txt
python -m playwright install chromium
python -m unittest discover -s tests -v
```

可透過環境變數 `CHROMIUM_PATH` 指定本機 Chromium 執行檔。

</details>

## 作者與授權

**作者／維護者：懶斯（[OSloth](https://github.com/OSloth)）**

Copyright (c) 2026 懶斯

本專案採用 [X Media Downloader Personal Use License 1.0](LICENSE)，為原始碼公開的免費軟體（Source-available Freeware），並非 OSI 開源授權。

允許免費下載、個人非商業使用、檢視原始碼及私人修改。未經授權，不得收費、植入營利廣告、商業營利使用或對外再發布原版及修改版本。歡迎分享官方發布連結及向官方專案提出建議。GitHub 平台條款下的檢視與 Fork 權利、其他合法取得的權利及法定例外不受影響。

完整權利與限制以 [LICENSE](LICENSE) 為準。

本專案為獨立開發的第三方工具，與 X Corp. 無隸屬或官方合作關係。
