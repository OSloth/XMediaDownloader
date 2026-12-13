# X Media Downloader

[繁體中文](README.md) · **English**

A one-click video and image downloader for X (Twitter), supporting original-size images, MP4 video downloads and GIF or animated WebP conversion.

![Version](https://img.shields.io/badge/version-1.5.5-1d9bf0) ![Tampermonkey](https://img.shields.io/badge/Tampermonkey-supported-00485b) ![License](https://img.shields.io/badge/license-Personal%20Use-orange)

**Free for personal use. No ads, tracking or third-party download sites.**

[![Install from Greasy Fork](https://img.shields.io/badge/Greasy%20Fork-Install-990000?style=for-the-badge)](https://greasyfork.org/en/scripts/610522-x-media-downloader) [![Install from GitHub](https://img.shields.io/badge/GitHub-Install-24292f?style=for-the-badge)](https://raw.githubusercontent.com/OSloth/XMediaDownloader/main/XMediaDownloader.user.js)

[Installation](#installation) · [Usage](#usage) · [Custom filenames and folders](#custom-filenames-and-folders) · [Download history](#download-history) · [FAQ](#faq)

## Features

- **Original-size images:** Save single or multiple images directly from X.
- **Video downloads:** Save the highest-quality MP4 available to the script.
- **Animated images:** Convert videos to GIF or animated WebP, with adjustable resolution and frame rate.
- **Native-style interface:** Access download options directly from the post action bar.
- **Custom file organization:** Customize filenames and folder templates with live previews.
- **Download history:** Browse thumbnails, search, filter, download again or convert saved media.
- **Download again freely:** Previous downloads never prevent you from saving or converting the same media again.
- **Bilingual interface:** English and Traditional Chinese, with automatic language detection or manual selection.

## Installation

1. Install the latest [Tampermonkey](https://www.tampermonkey.net/) browser extension.
2. Choose one official installation source:
   - **[Greasy Fork (recommended)](https://greasyfork.org/en/scripts/610522-x-media-downloader):** Open the script page and click Install this script.
   - **[GitHub](https://raw.githubusercontent.com/OSloth/XMediaDownloader/main/XMediaDownloader.user.js):** Opens the Tampermonkey installation screen directly.
3. Confirm installation in Tampermonkey.
4. Open or refresh [X](https://x.com/).

> Disable similar download scripts to avoid conflicts. Update the existing script rather than uninstalling it first, to preserve settings and download history.

## Usage

Click the download icon between Bookmark and Share on any post containing media.

| Option | What it does |
| --- | --- |
| Download images | Save the images in the post. |
| Download MP4 | Save the available original video. |
| Convert to GIF | Convert a video into a GIF animation. |
| Convert to WebP | Convert a video into a full-color WebP animation. |
| Settings | Customize language, naming, folders, animation quality and warnings. |
| Download history | Browse and manage previous downloads. |

Options depend on the media in the post. Mixed-media posts can save both images and videos. Settings and history are also available in the Tampermonkey menu. Click outside a panel, press Esc or click Close to dismiss it.

### Interface language

In Settings, choose **Auto / 自動**, **繁體中文** or **English** under Interface language. Auto uses your browser language (Chinese uses Traditional Chinese; other languages use English). Click Save settings and refresh X to apply the change to all controls and Tampermonkey commands. Existing settings and history are preserved.

MP4 downloads display individual progress panels with received data size and a percentage when the total size is known. Cancel before the save request is submitted. Concurrent downloads have separate indicators; 100% means the source has been received, not that the file is saved to disk.

### GIF and animated WebP

Convert directly from a post or from an MP4 entry in download history; there is no need to save an MP4 first.

| Format | Best for |
| --- | --- |
| MP4 | Original quality and audio; fast downloads. |
| GIF | Broad animation compatibility, with limited color quality. |
| Animated WebP | Full-color animations and higher frame rates. |

| Setting | Options |
| --- | --- |
| Preferred video download menu format | MP4 (default), GIF or WebP; affects menu order only. |
| GIF / WebP resolution (long edge) | 480, 720 (default), 1080 px or original resolution; no upscaling. |
| GIF / WebP sampling frame rate | 10, 15, 20, 25 (default), 30, 50 or 60 FPS. |
| Conversion warning | Enabled by default for sources of at least 10 MiB or 10 seconds; can be disabled. |

Conversion takes place locally in your browser, displays progress and can be cancelled before saving. GIF and animated WebP loop and do not retain audio.

> High resolutions, frame rates and long videos can require substantial time and memory. Animated files may be larger than the original MP4. There are no fixed source size or duration limits, but browser, device and file-format limits still apply. Choose MP4 for original quality or animated WebP for full-color, high-frame-rate animations.

## Custom filenames and folders

Open Settings to edit templates. Expand Naming variables and help to insert variables into either field and preview the output path.

Default filename: `{user}_{tweet_id}_{type}_{index}`. The extension is added automatically. Leave the folder template blank to save to your browser's download directory.

| Organization | Folder template |
| --- | --- |
| No subfolder | Leave blank |
| By author | `X/{user}` |
| By media type | `X/{type}` |
| By author and media type | `X/{user}/{type}` |
| By year, month and author | `X/{year}/{month}/{user}` |

<details>
<summary>All naming variables</summary>

| Variable | Meaning |
| --- | --- |
| `{user}` | Post author's username |
| `{tweet_id}` | Post ID |
| `{media_id}` | Media identifier |
| `{type}` | Source media type (photo / video / gif) |
| `{index}` | Media index within each post (01, 02, 03…; shared across media types; resets for each post) |
| `{date}` | Download date (YYYY-MM-DD) |
| `{year}` | Download year |
| `{month}` | Download month |
| `{day}` | Download day |

Date variables refer to the download date, not the post date.

</details>

> Folder paths are relative to the browser download directory. Without a folder, the browser-native download requests the configured filename. For subfolders, use Tampermonkey's Browser API download mode and allow the required file extensions. MP4 and image downloads obtain the full media data before handing it to the browser; large files may need more temporary storage and time. If batch downloads are blocked, allow automatic multiple downloads for X in your browser.

For posts containing multiple media files, browser download requests are briefly spaced apart. If your browser asks whether to allow multiple automatic downloads, allow them as needed. Browser restrictions may still apply.

## Download history

Open Download history from a post's download menu to see image thumbnails and video covers. Search by username, filename or post ID, or filter by media type.

| Action | Description |
| --- | --- |
| Open original post | Visit the post containing the media. |
| Download again | Save the media using the original requested filename and path. |
| Convert to GIF / WebP | Convert an MP4 entry to an animation without removing the original entry or file. |
| Remove record | Remove the history entry, not the local file. |
| Clear all records | Clear download history without deleting local files. |

You can download or convert the same media again without removing its record. Submitting the same format again updates the existing record. Native downloads have no disk-write completion callback; history distinguishes requests sent to the browser from completion reported by Tampermonkey. It shows the requested filename and cannot verify actual files on disk. Thumbnails and repeat downloads depend on the availability of the original media.

## FAQ

<details>
<summary><strong>Can't find the download icon?</strong></summary>

Make sure Tampermonkey and the script are enabled, allow userscript execution if your browser requires it, and refresh X. The icon appears on posts containing media.

</details>

<details>
<summary><strong>Can't download or convert a video?</strong></summary>

Open the original post and try again. Media may be unavailable because the source expired or platform restrictions apply. HLS-only videos without an available MP4 are not supported. The script selects the highest-quality MP4 it can obtain, but cannot guarantee maximum quality for every video.

</details>

<details>
<summary><strong>Why does GIF or WebP quality differ from the source?</strong></summary>

Increase resolution and sampling frame rate in Settings if appropriate. Higher sampling rates cannot create frames absent from the source. GIF supports up to 256 colors per frame, and high-frame-rate playback depends on the viewer. Choose animated WebP or MP4 for better color fidelity. Some viewers cannot play animated WebP.

</details>

<details>
<summary><strong>Why doesn't the filename or folder match my settings?</strong></summary>

For subfolders, check Tampermonkey's Browser API mode and allowed extensions. Also check browser download settings, other download extensions and filename conflicts. The browser may adjust names, resolve filename conflicts or restrict subfolders.

</details>

<details>
<summary><strong>Why are thumbnails missing or repeat downloads failing?</strong></summary>

The original post or media URL may no longer be available. For older video records without a thumbnail, try Get thumbnail or open the original post and try again.

</details>

<details>
<summary><strong>Does history sync across devices?</strong></summary>

No cloud sync is provided. Settings and history are stored locally by Tampermonkey and shared by X accounts using the same script installation. Uninstalling the script or clearing its storage may remove those records.

</details>

## Privacy and support

The script contains no ads, tracking or third-party download services. Media and thumbnails come from X; settings and history stay in local storage and are not uploaded to third-party services.

Report bugs or suggest features on [GitHub Issues](https://github.com/OSloth/XMediaDownloader/issues). Include the script, browser and Tampermonkey versions, a description and steps to reproduce. If helpful, include Diagnostics from the Tampermonkey menu. Never share cookies, login credentials or other sensitive information.

See [CHANGELOG](CHANGELOG.md) for version history.

## Author and license

**Author / Maintainer: 懶斯 ([OSloth](https://github.com/OSloth))**

Copyright (c) 2026 懶斯

This project is source-available freeware under the [X Media Downloader Personal Use License 1.0](LICENSE), not open-source software under an open-source license.

Free personal non-commercial use, source inspection and private modifications are permitted. Charging fees, adding monetized advertising, commercial use or redistribution of original or modified versions requires permission. Sharing official release links is welcome. The complete rights, restrictions and exceptions are defined in [LICENSE](LICENSE), which governs in case of any discrepancy.

This project is not affiliated with or endorsed by X Corp. Download only content you are entitled to save.
