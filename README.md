# X Media Downloader

**繁體中文** · [English](README.en.md)

一鍵下載 X（Twitter／推特）網頁版的原尺寸圖片及 MP4 影片，並支援 GIF 與動態 WebP 轉存。

![Version](https://img.shields.io/badge/version-1.5.3-1d9bf0) ![Tampermonkey](https://img.shields.io/badge/Tampermonkey-supported-00485b) ![License](https://img.shields.io/badge/license-Personal%20Use-orange)

**免費個人使用、無廣告、無追蹤，不需跳轉第三方下載網站。**

[![Greasy Fork 安裝](https://img.shields.io/badge/Greasy%20Fork-%E5%AE%89%E8%A3%9D%E8%85%B3%E6%9C%AC-990000?style=for-the-badge)](https://greasyfork.org/zh-TW/scripts/610522-x-media-downloader) [![GitHub 安裝](https://img.shields.io/badge/GitHub-%E5%AE%89%E8%A3%9D%E8%85%B3%E6%9C%AC-24292f?style=for-the-badge)](https://raw.githubusercontent.com/OSloth/XMediaDownloader/main/XMediaDownloader.user.js)

[安裝方式](#安裝方式) · [使用教學](#使用教學) · [自訂檔名及資料夾](#自訂檔名及資料夾) · [下載歷史](#下載歷史) · [常見問題](#常見問題)

## 功能特色

- **原尺寸圖片**：直接保存 X 提供的原尺寸圖片，支援多張圖片下載。
- **影片下載**：優先保存可取得的最高畫質 MP4。
- **動畫轉存**：將影片轉成 GIF 或動態 WebP，自訂解析度及幀率。
- **原生介面**：下載圖示融入 X 推文操作列，直接開啟下載選單。
- **自訂儲存方式**：自由設定檔名及資料夾分類，支援即時預覽。
- **下載歷史**：縮圖、搜尋、類型篩選、重新下載及動畫轉存。
- **自由重新下載**：不會因為已經下載過而阻擋再次下載或轉存。
- **雙語介面**：支援繁體中文及英文，可自動判斷或手動選擇。

## 安裝方式

1. 前往 [Tampermonkey 官方網站](https://www.tampermonkey.net/)，安裝最新版瀏覽器擴充功能。
2. 選擇以下任一官方安裝管道（擇一即可）：
   - **[Greasy Fork 安裝（推薦）](https://greasyfork.org/zh-TW/scripts/610522-x-media-downloader)**：進入腳本頁面後點擊「安裝此腳本」。
   - **[GitHub 安裝](https://raw.githubusercontent.com/OSloth/XMediaDownloader/main/XMediaDownloader.user.js)**：直接開啟 Tampermonkey 安裝畫面。
3. 在 Tampermonkey 安裝畫面確認並安裝腳本。
4. 開啟或重新整理 [X](https://x.com/)，即可開始使用。

> 建議停用其他同類型腳本，避免功能衝突。更新時請直接更新原腳本，不要先解除安裝，以免遺失設定及下載歷史。

## 使用教學

在含有圖片或影片的推文中，點擊書籤與分享按鈕之間的下載圖示，選擇所需功能。

| 選項 | 說明 |
| --- | --- |
| 下載圖片 | 保存推文內的圖片。 |
| 下載 MP4 | 直接保存影片，保留可取得的原始畫質。 |
| 轉存 GIF | 將影片轉換為 GIF 動畫。 |
| 轉存 WebP | 將影片轉換為全彩 WebP 動畫。 |
| 設定 | 調整檔名、資料夾、動畫畫質及轉換警告。 |
| 下載歷史 | 查看及管理已下載的媒體。 |

選單會依推文的媒體類型顯示適用選項。混合圖片與影片的推文可一併保存兩者。

設定及下載歷史也可從 Tampermonkey 選單開啟。點擊面板外的背景、按 Esc 或點擊關閉按鈕即可離開；修改設定後請按「儲存設定」。

### 介面語言

在「設定」的「介面語言 / Language」選擇自動、繁體中文或 English。自動模式依瀏覽器語言選擇（中文使用繁體中文，其餘使用英文）。儲存設定後重新整理 X，即可套用至介面及油猴選單。既有設定與歷史紀錄均會保留。

### GIF 與動態 WebP

不必先下載 MP4，即可直接從推文選單轉存動畫。也能在下載歷史的 MP4 紀錄中進行轉存。

| 格式 | 適合用途 |
| --- | --- |
| MP4 | 保留影片畫質及聲音，下載較快。 |
| GIF | 需要廣泛支援的動畫格式，但色彩及畫質有限。 |
| 動態 WebP | 希望保留較自然的色彩及高幀率的動畫。 |

在設定中可調整：

| 設定 | 可選項目 |
| --- | --- |
| 影片下載選單優先格式 | MP4（預設）、GIF、WebP；僅影響選單順序。 |
| GIF / WebP 解析度（長邊） | 480、720（預設）、1080 px 或原始解析度。 |
| GIF / WebP 取樣幀率 | 10、15、20、25（預設）、30、50、60 FPS。 |
| 轉換警告 | 預設開啟，來源達 10 MiB 或 10 秒時提醒，可自行關閉。 |

轉換期間會顯示進度，儲存前可隨時取消。GIF 與動態 WebP 均無音訊，並會循環播放。

> 動畫轉換在瀏覽器本機進行。高解析度、高幀率或長影片可能消耗大量記憶體與時間，檔案也可能比 MP4 更大。腳本未設定固定的來源大小或影片時長上限，但仍受裝置、瀏覽器及檔案格式限制。若重視原始畫質，建議下載 MP4；若需要高幀率動態圖片，建議選擇 WebP。

## 自訂檔名及資料夾

開啟「設定」，即可自訂命名模板。面板內有「命名變數與使用說明」，可直接點擊變數插入欄位，並查看儲存路徑預覽。

預設檔名：`{user}_{tweet_id}_{type}_{index}`，副檔名會自動附加。資料夾模板留空時，檔案直接儲存至瀏覽器的下載目錄。

| 分類方式 | 資料夾模板 |
| --- | --- |
| 不分類 | 留空 |
| 依作者 | `X/{user}` |
| 依媒體類型 | `X/{type}` |
| 依作者及類型 | `X/{user}/{type}` |
| 依年月及作者 | `X/{year}/{month}/{user}` |

<details>
<summary>完整命名變數</summary>

| 變數 | 說明 |
| --- | --- |
| `{user}` | 推文作者帳號 |
| `{tweet_id}` | 推文 ID |
| `{media_id}` | 媒體識別碼 |
| `{type}` | 來源媒體類型（photo / video / gif） |
| `{index}` | 媒體序號（從 01 開始） |
| `{date}` | 下載日期（YYYY-MM-DD） |
| `{year}` | 下載年份 |
| `{month}` | 下載月份 |
| `{day}` | 下載日 |

日期變數代表下載日期，而非推文發布日期。

</details>

> 資料夾為瀏覽器下載目錄下的相對路徑。未指定資料夾時，使用瀏覽器原生下載指定檔名；指定子資料夾時，須使用 Tampermonkey 的 Browser API 下載模式，並允許所需的下載副檔名。 未指定資料夾的 MP4／圖片會先取得完整媒體資料再交給瀏覽器儲存，大檔可能增加暫存空間用量及等待時間。若批次下載遭瀏覽器阻擋，請允許 X 網站自動下載多個檔案。

## 下載歷史

透過下載選單的「下載歷史」，可查看媒體縮圖及影片封面，依帳號、檔名或推文 ID 搜尋，也能依媒體類型篩選。

| 操作 | 說明 |
| --- | --- |
| 開啟原推文 | 前往媒體所在推文。 |
| 重新下載 | 再次保存該媒體，沿用原本請求的檔名及路徑。 |
| 轉存 GIF / WebP | 將 MP4 紀錄轉成動畫，保留原有 MP4 紀錄及檔案。 |
| 移除紀錄 | 僅刪除該筆歷史，不刪除本機檔案。 |
| 清除全部紀錄 | 清除所有下載歷史，不刪除本機檔案。 |

已下載的媒體可以隨時再次下載或轉存，不需要先移除紀錄。同一媒體的相同格式再次送出下載或由油猴回報完成後，會更新該筆紀錄。

瀏覽器原生下載只能確認已送出請求，無法確認實際落盤；油猴則依回呼記錄完成狀態。歷史顯示請求檔名，無法確認檔案目前仍存在。縮圖與重新下載仍依賴原始媒體是否可取得。

## 常見問題

<details>
<summary><strong>找不到下載圖示？</strong></summary>

確認 Tampermonkey 和腳本皆已啟用，依瀏覽器提示開啟使用者腳本權限，並重新整理 X。下載圖示會出現在含有媒體的推文中。

</details>

<details>
<summary><strong>影片無法下載或轉存？</strong></summary>

請開啟原推文後再試。部分媒體可能因來源失效或平台限制而無法取得；僅提供 HLS 串流、沒有可用 MP4 的影片目前不支援。腳本會優先下載可取得的最高畫質 MP4，但無法保證所有影片皆能取得最高畫質。

</details>

<details>
<summary><strong>為什麼 GIF 或 WebP 畫質、流暢度與原影片不同？</strong></summary>

可在設定提高解析度及取樣幀率，但較高幀率不會產生來源影片中不存在的新畫面。GIF 每幀最多 256 色，且高幀率播放效果會受播放器影響。建議使用動態 WebP，或直接保存 MP4。部分軟體可能不支援 WebP 動畫播放。

</details>

<details>
<summary><strong>檔名或資料夾沒有按照設定保存？</strong></summary>

若有指定子資料夾，請檢查 Tampermonkey 的 Browser API 下載模式及副檔名權限；也請確認瀏覽器下載設定、其他下載管理擴充功能及同名檔案。實際檔名、同名檔案處理及子資料夾建立方式仍受瀏覽器限制。

</details>

<details>
<summary><strong>歷史縮圖消失，或無法重新下載？</strong></summary>

原推文遭刪除或媒體網址失效時，縮圖和重新下載可能無法使用。缺少封面的舊影片可嘗試使用「取得封面」，或開啟原推文後再試。

</details>

<details>
<summary><strong>下載歷史會同步到其他裝置嗎？</strong></summary>

腳本不提供雲端同步。設定及歷史保存在 Tampermonkey 的本機儲存空間，同一腳本下的不同 X 登入帳號會共用紀錄。解除安裝或清除儲存資料可能造成紀錄遺失。

</details>

## 隱私與問題回報

本腳本不包含廣告、追蹤程式或第三方下載服務。媒體及縮圖由 X 提供，設定及下載歷史保存在本機，不會上傳至第三方服務。

遇到問題或有功能建議，歡迎至 [GitHub Issues](https://github.com/OSloth/XMediaDownloader/issues) 回報。請提供腳本版本、瀏覽器與 Tampermonkey 版本、問題描述及重現步驟；必要時可附上 Tampermonkey 選單中的「診斷資訊」。請勿提供 Cookie、登入憑證或其他敏感資訊。

版本更新內容請參閱 [CHANGELOG](CHANGELOG.md)。

## 作者與授權

**作者／維護者：懶斯（[OSloth](https://github.com/OSloth)）**

Copyright (c) 2026 懶斯

本專案採用 [X Media Downloader Personal Use License 1.0](LICENSE)，為原始碼公開的免費軟體，並非開放原始碼授權。

允許免費個人非商業使用、檢視原始碼及私人修改。未經授權，不得收費、植入營利廣告、商業營利使用或對外再發布原版及修改版本。歡迎分享官方發布連結。完整權利、限制及例外以 [LICENSE](LICENSE) 為準。

本專案與 X Corp. 無隸屬或官方合作關係。請只下載你有權保存的內容。
