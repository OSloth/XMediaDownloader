A one-click video and image downloader for X (Twitter), supporting original-size images, MP4 video downloads and GIF or animated WebP conversion.

**Free for personal use. No ads, tracking or third-party download sites.**

[繁體中文](https://github.com/OSloth/XMediaDownloader/blob/main/GREASYFORK.md) · [Full English guide](https://github.com/OSloth/XMediaDownloader/blob/main/README.en.md)

## Features

- Original-size single and multiple image downloads.
- Highest available MP4 video quality.
- Direct GIF and animated WebP conversion, with adjustable resolution and up to 60 FPS sampling.
- Native-style download menu in the post action bar.
- Custom filenames, folders and live path previews.
- Download history with thumbnails, search, filters, repeat downloads and conversions.
- English and Traditional Chinese interface.
- Download or convert the same media again at any time.

## Installation and usage

1. Install [Tampermonkey](https://www.tampermonkey.net/).
2. Click Install this script at the top of this page and confirm installation.
3. Open or refresh [X](https://x.com/).
4. Click the download icon between Bookmark and Share on a media post, then choose an option.

Settings and Download history are available from the download menu or Tampermonkey. Click outside a panel, press Esc or click Close to dismiss it. Disable similar scripts to avoid conflicts. Update the existing script rather than uninstalling it first to preserve settings and history.

## Interface language

Choose Auto, Traditional Chinese (繁體中文) or English in Settings. Auto follows your browser language (Chinese uses Traditional Chinese; other languages use English). Save settings and refresh X to apply the language.

MP4 downloads display individual progress panels with received data size and a percentage when the total size is known. Cancel before the save request is submitted. Concurrent downloads have separate indicators; 100% means the source has been received, not that the file is saved to disk.

## GIF and animated WebP

- **MP4:** Original video quality and audio, with fast downloads.
- **GIF:** Widely supported animations, with limited colors.
- **Animated WebP:** Full-color animations and higher frame rates.

Adjust these options in Settings:

- Preferred video format: MP4 (default), GIF or WebP. Affects menu order only.
- Resolution (long edge): 480, 720 (default), 1080 px or original resolution; no upscaling.
- Sampling rate: 10, 15, 20, 25 (default), 30, 50 or 60 FPS.
- Conversion warnings: enabled by default for files of at least 10 MiB or 10 seconds; can be disabled.

Conversion runs locally in the browser, displays progress and can be cancelled before saving. GIF and WebP loop and do not retain audio.

> High resolution, high frame rates or long videos may use substantial time and memory and produce larger files. Actual limits depend on the browser, device and file format. MP4 is recommended for original quality.

## Custom filenames and folders

Default filename: `{user}_{tweet_id}_{type}_{index}` (extension added automatically).

Folder examples:

- `X/{user}` — by author.
- `X/{type}` — by source media type.
- `X/{user}/{type}` — by author and type.
- `X/{year}/{month}/{user}` — by year, month and author.

Leave the folder template blank to save directly to the download directory. The naming guide in Settings lets you insert variables and preview paths. Available variables are `{user}`, `{tweet_id}`, `{media_id}`, `{type}`, `{index}`, `{date}`, `{year}`, `{month}` and `{day}`. Media indices start at 01 for each post, following the media order across images and videos. Dates refer to the download date.

Without a folder, the browser-native download requests the configured filename. For subfolders, use Tampermonkey's Browser API download mode and allow the required file extensions. Folders are relative to your browser download directory. MP4 and image downloads obtain the full media data before handing it to the browser; large files may need more temporary storage and time. If batch downloads are blocked, allow automatic multiple downloads for X in your browser.

For posts containing multiple media files, browser download requests are briefly spaced apart. If your browser asks whether to allow multiple automatic downloads, allow them as needed. Browser restrictions may still apply.

## Download history

Browse thumbnails and covers, search by username, filename or post ID and filter by media type.

- **Open original post:** Visit the original media post.
- **Download again:** Save with the original requested filename and path.
- **Convert to GIF / WebP:** Convert from an MP4 entry without removing its original record or file.
- **Remove record / Clear all records:** Remove history without deleting local files.

Previous downloads do not block new downloads or conversions. A repeat download request updates the existing record for that format. Native browser downloads have no disk-write completion callback; history distinguishes requests sent from completion reported by Tampermonkey. It shows the requested filename and cannot verify files on disk.

## FAQ

**Can't find the download icon?** Ensure the script is enabled, allow userscript execution if required and refresh X.

**Can't download or convert a video?** Open the original post and try again. Expired or restricted media may be unavailable. HLS-only videos without MP4 are not supported.

**Animation quality differs from the source?** Adjust resolution and frame rate. Higher sampling cannot create new source frames. Choose animated WebP or MP4 for better colors. Some viewers do not support animated WebP.

**Unexpected filenames or folders?** For subfolders, check Tampermonkey's Browser API mode and permitted extensions. Also check browser download settings and other download extensions.

**Missing thumbnails or repeat download failures?** Original media may be unavailable. For older video records, try Get thumbnail.

## Privacy and license

Settings and history stay in Tampermonkey's local storage. There is no cloud sync or upload to third-party services.

**Author / Maintainer: 懶斯 ([OSloth](https://github.com/OSloth))**

Licensed under the [X Media Downloader Personal Use License 1.0](https://github.com/OSloth/XMediaDownloader/blob/main/LICENSE). Personal non-commercial use and private modifications are permitted; commercial use, charging fees, monetized advertising and redistribution require permission. Full terms and exceptions are governed by LICENSE.

This project is not affiliated with or endorsed by X Corp. Download only content you are entitled to save.

## Links

- [GitHub project and English guide](https://github.com/OSloth/XMediaDownloader/blob/main/README.en.md)
- [Bug reports and feature requests](https://github.com/OSloth/XMediaDownloader/issues)
- [Changelog](https://github.com/OSloth/XMediaDownloader/blob/main/CHANGELOG.md)

When reporting issues, include script, browser and Tampermonkey versions and reproduction steps. Do not share cookies or credentials.
