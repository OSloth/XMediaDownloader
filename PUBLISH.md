# GitHub + Greasy Fork 發布指南

## 發布前

先完成實際 X 網頁測試。v1.5.3 沿用 `LICENSE` 所列的 X Media Downloader Personal Use License 1.0，作者懶斯；腳本內嵌完整條款。公開前確認實際有權授權的範圍、第三方授權及平台最新規則。不要宣稱為 OSI 開源授權。

## GitHub

1. 前往 https://github.com/new，建立 Public repository，例如 `XMediaDownloader`。
2. 確認 Raw 安裝網址可匿名存取；Private 倉庫會導致安裝 HTTP 404。上傳本資料夾內的檔案，包含測試及文件。不要上傳 ZIP、瀏覽器個資或登入資訊。預設分支採 `main`。
3. 建立 Release / tag，例如 `v1.5.3`，保留版本歷史；未來先測試再更新 `@version`、CHANGELOG，提交至 main。
4. 在 Settings → Rules / Rulesets（依介面可見項目）限制主分支直接推送、強制推送及刪除，並啟用帳號雙重驗證。這不會阻止別人 fork，會保護你的正式倉庫。

## Greasy Fork

1. 登入 https://greasyfork.org/zh-TW，使用網站發布新腳本或匯入腳本的功能。
2. 建議以 GitHub 的 Raw 腳本網址同步：`https://raw.githubusercontent.com/<GitHub帳號>/<倉庫>/main/XMediaDownloader.user.js`。這是模板，須換成自己的真實帳號/倉庫。
3. 確認同步網址、腳本名稱、描述、授權、版本與執行網站，提交；可先手動同步確認，再依 Greasy Fork 提供的 webhook 設定說明連動 GitHub Push。
4. 腳本已包含官方 GitHub 的 `@homepageURL` 與 `@supportURL`。不使用第三方更新網址。確認 Greasy Fork 安裝時產生的更新來源指向自己的發布頁。
5. 未來先更新 GitHub，完成同步後核對 Greasy Fork 的版本和原始碼；避免兩邊手動維護不同版本。

## 保護正式來源

GitHub 公開倉庫可以被檢視及 fork。本版自訂授權禁止未經許可的營利及再發布，但不取消平台 Fork 權限、既有合法授權或法定例外。公開的程式碼無法技術性阻止複製。Greasy Fork 要求程式碼可供檢視，不能以混淆當作保護手段。可使用正式發布網址、帳號雙重驗證、分支保護、簽署提交/標籤與版本歷史辨別官方來源；侵權或冒名時依平台規則申訴。AI 生成部分是否具著作權亦視適用法及實際人類創作貢獻而定。

官方文件：
- https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository
- https://greasyfork.org/en/help/code-rules
- https://greasyfork.org/en/help/meta-keys
- https://greasyfork.org/en/help/api

## 多語系文件維護

- GitHub：`README.md`（繁中）與 `README.en.md`（英文），互相連結。
- Greasy Fork：新增語系的其他資訊前，須在腳本標頭宣告對應語系的 `@name:語系`，並提供相應描述（例如 `@name:en` 與 `@description:en`）。v1.5.2 已提供繁中（zh-TW）、英文（en）、簡中（zh-CN）及日文（ja）名稱與描述；預設 `@name`、namespace 不變。簡中及日文目前僅有發布中繼資料，不代表操作介面或完整介紹已翻譯。同步後核對各語系名稱與描述，以及既有安裝的更新相容性。
- Greasy Fork：「其他資訊」預設網址維持 `GREASYFORK.md`；若要提供英文翻譯，可新增語言 English 的其他資訊同步，網址 `https://raw.githubusercontent.com/OSloth/XMediaDownloader/main/GREASYFORK.en.md`，格式 Markdown。
- 新增 UI 文字時使用 `trUI(繁中, 英文)`；保留識別碼、檔名變數、DOM 選擇器及歷史儲存格式。介面語言設定儲存後，重新整理 X 生效。

## 下載檔名驗收

- 實際下載 MP4、GIF、WebP 與圖片，核對瀏覽器下載檔名，而非只確認歷史顯示；再測自訂模板、重下載、歷史轉存與 Browser API 子資料夾路徑。
- 原生下載無落盤回呼，紀錄狀態為已送出；不得當成磁碟儲存成功。子資料夾仍需油猴 Browser API，實際路徑由下載管理器決定。

- MP4 進度驗收：檢查已接收容量、已知／未知總大小、同時下載多支影片、歷史重下載及儲存前取消；來源 100% 不代表磁碟寫入完成。
