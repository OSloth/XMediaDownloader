// ==UserScript==
// @name         X Media Downloader
// @name:en            X Media Downloader - Twitter Video, Image & GIF Downloader
// @name:zh-TW         X Media Downloader - Twitter／推特影片、圖片、GIF 一鍵下載
// @name:zh-CN         X Media Downloader - Twitter／推特视频、图片、GIF 一键下载
// @name:ja            X Media Downloader - Twitter 動画・画像・GIF 保存
// @namespace    urn:local:x-media-downloader
// @version      1.5.5
// @description        一鍵下載 X／Twitter（推特）原尺寸圖片及可取得的最高畫質 MP4 影片，支援 GIF、動態 WebP 轉存、自訂檔名與資料夾及下載歷史。免費個人使用、無廣告、無第三方下載服務。
// @description:en     Download original-size images and the highest available MP4 videos from X (Twitter). Convert videos to GIF or animated WebP, customize filenames and folders, and view download history. Free for personal use, ad-free, no third-party download services.
// @description:zh-TW  一鍵下載 X／Twitter（推特）原尺寸圖片及可取得的最高畫質 MP4 影片，支援 GIF、動態 WebP 轉存、自訂檔名與資料夾及下載歷史。免費個人使用、無廣告、無第三方下載服務。
// @description:zh-CN  一键下载 X／Twitter（推特）原始尺寸图片及可获取的最高画质 MP4 视频，支持 GIF、动态 WebP 转换、自定义文件名与文件夹及下载历史。免费个人使用、无广告、无第三方下载服务。
// @description:ja     X（Twitter）のオリジナル画像と取得可能な最高画質のMP4動画を保存。GIF・アニメーションWebP変換、ファイル名・フォルダーのカスタマイズ、ダウンロード履歴に対応。個人利用無料・広告なし・外部ダウンロードサービス不要。
// @author       懶斯
// @homepageURL  https://github.com/OSloth/XMediaDownloader
// @supportURL   https://github.com/OSloth/XMediaDownloader/issues
// @match        https://x.com/*
// @match        https://twitter.com/*
// @run-at       document-start
// @noframes
// @grant        unsafeWindow
// @grant        GM_download
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_listValues
// @grant        GM_deleteValue
// @connect      pbs.twimg.com
// @connect      video.twimg.com
// @connect      cdn.syndication.twimg.com
// @license      LicenseRef-XMD-Personal-Use-1.0
// ==/UserScript==

/*
X Media Downloader Personal Use License 1.0
LicenseRef-XMD-Personal-Use-1.0
Copyright (c) 2026 懶斯

1. 許可範圍：允許免費下載、安裝、執行、檢視原始碼、個人非商業自用的私人修改及備份。不得將私人修改版本對外提供。
2. 禁止營利：未經授權人書面同意，不得將受本授權控制的程式碼或修改版本收費、販售、出租、綑綁付費產品或服務、植入營利廣告、付費導流、以廣告或推廣收入為目的散布，或作為其他營利產品或服務的一部分。與本程式無關的活動不受限制。
3. 限制再發布：未經授權人書面同意，不得對外再發布受本授權控制的原始碼、原版或修改版。允許分享官方發布連結。GitHub 公開倉庫依平台條款享有的檢視及 Fork 權利不受限制，但不另授予平台外再發布或商用權利。
4. 權利聲明：保留適用的著作權、授權及第三方聲明；不得冒用作者或維護者身分，或誤稱非官方版本獲得官方認可。
5. 例外及貢獻：本授權僅及於授權人有權授權的部分，不限制依法強制允許的利用、其他依法取得的權利或第三方授權。允許向官方專案提出建議及 PR；貢獻內容的授權另行約定，不自動移轉著作權。
6. 終止：違反本授權時，依本授權取得的許可可終止；其他合法取得的授權不因此終止。
7. 免責：在適用法律允許範圍內，本軟體按現狀提供，不保證適用性、持續可用性、下載成功或第三方網站相容性；責任限制受強制法律規範。
*/

(() => {
    'use strict';

    // 01. 設定與共用工具。所有網路目的地皆採明確白名單。
    const page = typeof unsafeWindow === 'object' ? unsafeWindow : window;
    const POST = '[data-navigation-stop] > article, [data-testid="tweet"], article';
    const VIDEO = 'video, [data-testid="videoPlayer"], [data-testid="videoComponent"]';
    const OWN = '[data-xmd-ui]';
    const cache = new Map(); // 僅保留媒體網址及推文 ID，不儲存完整 API 回應或帳號資料。
    const stats = { fetch: 0, xhr: 0, initial: 0, errors: 0, fetchHook: false, xhrHook: false };
    const nativeParse = JSON.parse;
    const pendingPublic = new Map(); // 同一推文的備援查詢共用一個 Promise。
    const snapshots = new WeakMap(); // 媒體 DOM 快照以推文 ID 驗證，不保留已移除的 DOM。
    const MAX_DOWNLOADS = 3;
    const perf = { last: null, active: 0, peak: 0 };
    const queue = [];
    const now = () => performance.now();
    const list = value => Array.isArray(value) ? value : [];
    const safeURL = (value, hosts) => {
        try {
            const u = new URL(value);
            return u.protocol === 'https:' && hosts.includes(u.hostname) && !u.username && !u.password && !u.port ? u : null;
        } catch { return null; }
    };
    function postInfo(value) {
        try {
            const u = new URL(value, 'https://x.com');
            if (!['x.com', 'twitter.com'].includes(u.hostname)) return null;
            const m = u.pathname.match(/^\/(?:([A-Za-z0-9_]+)\/status|i\/web\/status|i\/status)\/(\d+)(?:\/(?:photo|video)\/\d+)?\/?$/);
            return m ? { user: m[1] || 'unknown', id: m[2] } : null;
        } catch { return null; }
    }
    function photo(value) {
        const u = safeURL(value, ['pbs.twimg.com']);
        if (!u) return null;
        const m = u.pathname.match(/^\/media\/([\w-]+)(?:\.(\w+))?(?::[\w-]+)?$/);
        if (!m) return null;
        let ext = (u.searchParams.get('format') || m[2] || '').toLowerCase();
        // 無格式資訊時保留 CDN 路徑，由下載回應決定副檔名。
        if (!['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif'].includes(ext)) ext = '';
        const url = new URL('https://pbs.twimg.com/media/' + m[1]);
        if (ext) url.searchParams.set('format', ext);
        url.searchParams.set('name', 'orig');
        return { key: 'photo:' + m[1], type: 'photo', url: url.href, ext: ext === 'jpeg' ? 'jpg' : ext, quality: 0 };
    }
    // 歷史縮圖僅使用 X 的圖片 CDN，不以 MP4 或原尺寸圖片預覽。
    function thumbnailURL(value) {
        const u = safeURL(value, ['pbs.twimg.com']);
        if (!u || !/^\/(?:media|ext_tw_video_thumb|amplify_video_thumb|tweet_video_thumb)\/[\w/.-]+$/.test(u.pathname)) return '';
        const format = (u.searchParams.get('format') || u.pathname.match(/\.(\w+)$/)?.[1] || '').toLowerCase();
        const clean = new URL(u.origin + u.pathname);
        if (['jpg','jpeg','png','webp','gif','avif'].includes(format)) clean.searchParams.set('format',format);
        clean.searchParams.set('name','small');
        return clean.href;
    }
    function mp4(value) {
        const u = safeURL(value, ['video.twimg.com']);
        if (!u || !/\.mp4$/i.test(u.pathname)) return null;
        u.hash = '';
        return u.href;
    }
    function bestVariant(variants) {
        return list(variants).map(v => {
            const url = mp4(v?.url || v?.src);
            if (!url) return null;
            const size = new URL(url).pathname.match(/\/(\d+)x(\d+)\//);
            return { url, bitrate: Number(v.bitrate ?? v.bit_rate) || 0, pixels: size ? +size[1] * +size[2] : 0 };
        }).filter(Boolean).sort((a, b) => b.bitrate - a.bitrate || b.pixels - a.pixels)[0] || null;
    }
    function normalizeMedia(m) {
        if (!m || typeof m !== 'object') return null;
        const type = m.type || m.media_type;
        const poster = m.media_url_https || m.media_url || m.thumbnail_url;
        if (type === 'photo' || type === 'image') return photo(poster);
        if (!['video', 'animated_gif', 'gif'].includes(type)) return null;
        const best = bestVariant(m.video_info?.variants || m.variants);
        const url = best?.url || mp4(m.video_url);
        const mediaId = m.id_str || m.id || (typeof m.media_key === 'string' ? m.media_key.replace(/^\d+_/, '') : '');
        const key = 'video:' + (mediaId || poster || url || '');
        if (key === 'video:') return null;
        return { key, type: type === 'video' ? 'video' : 'gif', url: url || '', ext: 'mp4', quality: best?.bitrate || best?.pixels || 0, poster };
    }
    function mergeMedia(...groups) {
        const result = new Map();
        for (const item of groups.flat()) {
            if (!item) continue;
            const old = result.get(item.key);
            if (!old || (!old.url && item.url) || (item.url && item.quality > old.quality)) result.set(item.key, {...item, poster:item.poster || old?.poster});
            else if (!old.poster && item.poster) result.set(item.key, {...old,poster:item.poster});
        }
        return [...result.values()];
    }
    function put(id, media) {
        if (!/^\d+$/.test(String(id)) || !media.length) return false;
        id = String(id);
        const merged = mergeMedia(cache.get(id) || [], media);
        cache.delete(id);
        cache.set(id, merged);
        if (cache.size > 500) cache.delete(cache.keys().next().value);
        return true;
    }

    // 02. 解析 X 新舊 API 欄位；逐層遍歷以支援引用與轉推的獨立 ID。
    function ingest(root) {
        if (!root || typeof root !== 'object') return 0;
        const stack = [root];
        let count = 0, visited = 0;
        while (stack.length && visited++ < 120000) {
            const n = stack.pop();
            if (!n || typeof n !== 'object') continue;
            const id = n.rest_id || n.id_str || n.legacy?.id_str;
            const media = [n.media_entities2, n.legacy?.media_entities2, n.legacy?.extended_entities?.media, n.extended_entities?.media, n.mediaDetails].flatMap(list);
            if (id && media.length && put(id, media.map(normalizeMedia).filter(Boolean))) count++;
            for (const child of Object.values(n)) if (child && typeof child === 'object') stack.push(child);
        }
        if (count) scheduleScan();
        return count;
    }
    function apiURL(value) {
        try {
            const u = new URL(value, location.href);
            return u.protocol === 'https:' && ['x.com', 'twitter.com', 'api.x.com', 'api.twitter.com'].includes(u.hostname) && /\/(?:graphql|i\/api|2|1\.1)\//.test(u.pathname);
        } catch { return false; }
    }
    // 只旁聽網頁已經取得的 JSON；不改動原始回應、不讀取 Cookie/Token。
    function installHooks() {
        try {
            const original = page.fetch;
            page.fetch = function (...args) {
                const promise = Reflect.apply(original, this, args);
                promise.then(response => {
                    if (apiURL(response.url) && /json/i.test(response.headers.get('content-type') || '')) {
                        response.clone().json().then(data => { stats.fetch++; ingest(data); }).catch(() => { stats.errors++; });
                    }
                }).catch(() => {});
                return promise;
            };
            stats.fetchHook = true;
        } catch { stats.errors++; }
        try {
            const proto = page.XMLHttpRequest.prototype;
            const original = proto.send;
            proto.send = function (...args) {
                this.addEventListener('load', () => {
                    try {
                        if (!apiURL(this.responseURL)) return;
                        if (this.responseType === 'json') { stats.xhr++; ingest(this.response); }
                        else if ((!this.responseType || this.responseType === 'text') && /json/i.test(this.getResponseHeader('content-type') || '')) {
                            stats.xhr++; ingest(nativeParse(this.responseText));
                        }
                    } catch { stats.errors++; }
                }, { once: true });
                return Reflect.apply(original, this, args);
            };
            stats.xhrHook = true;
        } catch { stats.errors++; }
        // 新版 X 可能在首次網頁載入時直接解析 hydration JSON。
        // 只在啟動前 25 秒觀察含媒體欄位的 JSON，然後復原原方法。
        try {
            const original = page.JSON.parse;
            const wrapped = function (...args) {
                const data = Reflect.apply(original, this, args);
                try {
                    if (typeof args[0] === 'string' && /media_entities2|extended_entities|mediaDetails/.test(args[0])) {
                        stats.initial++; ingest(data);
                    }
                } catch { stats.errors++; }
                return data;
            };
            page.JSON.parse = wrapped;
            setTimeout(() => { if (page.JSON.parse === wrapped) page.JSON.parse = original; }, 25000);
        } catch { stats.errors++; }
    }

    // 03. DOM 相容層：優先推文時間連結，避免使用易變動的 CSS hash。
    function identify(root) {
        const selectors = ['a:has(> time)', 'time a', 'span > a[href*="/status/"]', 'a[href*="/status/"]'];
        for (const selector of selectors) {
            for (const a of root.querySelectorAll(selector)) {
                if (a.closest(POST) !== root) continue;
                const info = postInfo(a.href);
                if (info && !/\/(photo|video)\/\d+\/?$/.test(a.pathname)) return info;
            }
        }
        return null;
    }
    function domMedia(root, info) {
        const items = [], videos = [], order = new Map();
        const own = e => e.closest(POST) === root || !e.closest(POST);
        for (const v of root.querySelectorAll('video')) {
            if (!own(v)) continue;
            const url = mp4(v.currentSrc) || mp4(v.src) || [...v.querySelectorAll('source')].map(s => mp4(s.src)).find(Boolean);
            const poster = v.poster || '';
            const gif = safeURL(poster, ['pbs.twimg.com'])?.pathname.match(/^\/tweet_video_thumb\/([\w-]+)(?:\.|$)/);
            const resolved = url || (gif ? 'https://video.twimg.com/tweet_video/' + gif[1] + '.mp4' : '');
            if (resolved) {
                const item = { key: 'domvideo:' + resolved, type: gif ? 'gif' : 'video', url: resolved, ext: 'mp4', quality: 0, poster };
                items.push(item); order.set(item.key, v);
            }
            videos.push(poster);
        }
        // 記錄 DOM 位置，混合媒體依顯示順序編號而非先圖後片。
        for (const img of root.querySelectorAll('img')) {
            if (!own(img) || img.closest(VIDEO)) continue;
            const a = img.closest('a[href*="/status/"]');
            const owner = a && postInfo(a.href);
            if (owner && owner.id !== info.id) continue;
            const p = photo(img.currentSrc || img.src);
            if (p && !videos.some(v => photo(v)?.key === p.key)) { items.push(p); if (!order.has(p.key)) order.set(p.key, img); }
            // GIF 尚未播放時有時只顯示縮圖。
            const gif = safeURL(img.currentSrc || img.src, ['pbs.twimg.com'])?.pathname.match(/^\/tweet_video_thumb\/([\w-]+)(?:\.|$)/);
            if (gif) {
                const item = { key: 'domvideo:' + gif[1], type: 'gif', url: 'https://video.twimg.com/tweet_video/' + gif[1] + '.mp4', ext: 'mp4', quality: 0, poster:img.currentSrc || img.src };
                items.push(item); if (!order.has(item.key)) order.set(item.key, img);
            }
        }
        return mergeMedia(items).sort((a,b) => {
            const first = order.get(a.key), second = order.get(b.key);
            return first === second ? 0 : first.compareDocumentPosition(second) & 4 ? -1 : 1;
        });
    }
    function hasVideo(root) {
        return [...root.querySelectorAll(VIDEO + ', img[src*="video_thumb/"]')].some(e => !e.closest(POST) || e.closest(POST) === root);
    }
    function uniqueURLs(items) {
        const seen = new Set();
        return items.filter(item => {
            if (!item.url || seen.has(item.url)) return false;
            seen.add(item.url); return true;
        });
    }
    // 04. 只有按下下載且本地資料不完整時，才向 X 自家的公開嵌入端點查詢。
    function request(options) {
        return new Promise((resolve, reject) => GM_xmlhttpRequest({ ...options, anonymous: true, timeout: options.timeout ?? 15000,
            onload: r => r.status >= 200 && r.status < 300 ? resolve(r) : reject(new Error('HTTP ' + r.status)),
            onerror: () => reject(new Error(trUI('網路錯誤', "Network error"))), ontimeout: () => reject(new Error(trUI('連線逾時', "Connection timed out"))) }));
    }
    async function publicMedia(id) {
        if (!/^\d+$/.test(id)) return [];
        const token = ((Number(id) / 1e15) * Math.PI).toString(36).replace(/0+|\./g, '');
        const u = new URL('https://cdn.syndication.twimg.com/tweet-result');
        u.searchParams.set('id', id); u.searchParams.set('token', token); u.searchParams.set('lang', 'en');
        const r = await request({ method: 'GET', url: u.href, responseType: 'json', timeout: 5000 });
        const data = typeof r.response === 'string' ? nativeParse(r.response) : r.response;
        if (!data || String(data.id_str || data.id || '') !== id) return [];
        const items = list(data.mediaDetails).map(normalizeMedia).filter(Boolean);
        if (!items.length && data.video) {
            const best = bestVariant(data.video.variants);
            if (best) items.push({ key: 'video:public:' + id, type: 'video', url: best.url, ext: 'mp4', quality: best.bitrate, poster:data.video.poster || data.video.poster_url || data.video.thumbnail_url });
        }
        return items;
    }
    // 同一推文的查詢共用；不在背景主動請求，也不重放登入 API。
    function fallbackMedia(id) {
        if (!pendingPublic.has(id)) {
            const pending = publicMedia(id).finally(() => pendingPublic.delete(id));
            pendingPublic.set(id, pending);
        }
        return pendingPublic.get(id);
    }
    // 解析現有資料是同步操作。已知媒體直接提交，不等待缺少的影片。
    // API 無網址時仍保留媒體 ID；封面 ID 與已知來源可用於精確合併。
    function unresolvedIdentity(item) {
        const key = /^video:([\w-]+)$/.exec(item.key || '')?.[1];
        const poster = safeURL(item.poster, ['pbs.twimg.com'])?.pathname || '';
        const id = poster.match(/^\/(?:ext_tw_video_thumb|amplify_video_thumb)\/(\d+)\//)?.[1]
            || poster.match(/^\/tweet_video_thumb\/([\w-]+)(?:\.|$)/)?.[1];
        return id ? 'video:' + id : key ? 'video:' + key : item.key;
    }
    function resolveLocal(root, info, prepared, saved = []) {
        const dom = prepared?.id === info.id ? prepared.dom : domMedia(root, info);
        const api = cache.get(info.id) || [];
        const apiVideos = api.filter(m => m.type !== 'photo');
        const ready = new Map();
        const domVideos = uniqueURLs(dom.filter(m => m.type !== 'photo'));
        // 同一影片的不同畫質只算一次；DOM 來源須與已知 API 身分相符，
        // API 尚無任何可用來源時才採用 DOM 的可播放網址。
        const aliases = new Map(apiVideos.filter(m => m.url).map(m => [unresolvedIdentity(m), videoIdentity(m)]));
        const known = new Set(apiVideos.map(m => m.url ? videoIdentity(m) : aliases.get(unresolvedIdentity(m)) || unresolvedIdentity(m)));
        for (const item of [...apiVideos.filter(m => m.url), ...domVideos.filter(m => !apiVideos.some(a => a.url) || known.has(videoIdentity(m)))]) {
            const key = videoIdentity(item), old = ready.get(key);
            if (!old || old.quality < item.quality) ready.set(key, {...item,poster:item.poster || old?.poster});
            else if (!old.poster && item.poster) ready.set(key,{...old,poster:item.poster});
        }
        // 只在缺少來源時讀取同一推文的成功歷史；不得把其他推文或不同影片混入。
        const expected = Math.max(known.size, (prepared?.id === info.id ? prepared.video : hasVideo(root)) ? 1 : 0, domVideos.length, ready.size);
        for (const item of saved) {
            // 無 API 身分時，僅在同一推文只有一個可辨識的歷史影片時採用。
            if (!known.size && saved.length !== 1) break;
            if (ready.size >= expected) break;
            const key = videoIdentity(item);
            if (ready.has(key) || (known.size && !known.has(key))) continue;
            ready.set(key,item);
        }
        const videos = [...ready.values()];
        const images = api.some(m => m.type === 'photo') ? api.filter(m => m.type === 'photo') : dom.filter(m => m.type === 'photo');
        return { items: uniqueURLs([...images, ...videos]), missing: Math.max(0, expected - videos.length), videoCount: videos.length };
    }
    // 辨識不同位元率但屬於同一影片的 CDN 路徑，避免備援重複下載。
    function videoIdentity(item) {
        if (item.type === 'photo') return item.key;
        const path = new URL(item.url).pathname;
        const match = path.match(/^\/(?:ext_tw_video|amplify_video)\/(\d+)\//) || path.match(/^\/tweet_video\/([^/.]+)\.mp4$/);
        return match ? 'video:' + match[1] : path;
    }

    // 每篇推文獨立編號；先保留 API 原始順序（含尚未解析網址的影片），
    // 無 API 資料則採 DOM 順序。備援與併發完成先後不得改變已分配的序號。
    function mediaPositions(api, dom, ready) {
        const slots = new Map(), aliases = new Map();
        let next = 0;
        const resolvedKey = item => item.type === 'photo' || item.url ? videoIdentity(item) : unresolvedIdentity(item);
        // API 的媒體 ID 可能不同於 CDN ID；只對已辨識的同一影片建立別名。
        for (const item of [...api, ...ready]) {
            const alias = item.type !== 'photo' && item.url ? unresolvedIdentity(item) : null;
            if (alias) aliases.set(alias, resolvedKey(item));
        }
        const keyOf = item => aliases.get(resolvedKey(item)) || resolvedKey(item);
        function reserve(item) {
            const key = keyOf(item);
            // 延遲取得的影片可能才帶有 CDN ID；只有已保留的精確別名可沿用位置。
            const alias = item.type !== 'photo' && item.url ? unresolvedIdentity(item) : null;
            if (!slots.has(key)) slots.set(key, alias && slots.has(alias) ? slots.get(alias) : next++);
            return slots.get(key);
        }
        for (const item of api) reserve(item);
        const accepted = new Set(ready.map(keyOf));
        for (const item of dom) if (accepted.has(keyOf(item))) reserve(item);
        for (const item of ready) reserve(item);
        return { index: reserve };
    }

    // 05. 本機設定及媒體紀錄。每個媒體獨立儲存，避免併發完成時覆蓋其他紀錄。
    // 不使用網站 localStorage；不同 X 帳號共用此油猴腳本的私人資料。
    const SETTINGS = 'xmd.settings.v1', HISTORY = 'xmd.history.v1.';
    const defaults = { file: '{user}_{tweet_id}_{type}_{index}', folder: '', gifFormat: 'mp4', gifWarn: true, gifSide: '720', gifFPS: '25', language: 'auto' };
    const inFlight = new Set();
    function settings() {
        const cfg = { ...defaults, ...GM_getValue(SETTINGS, {}) };
        // 舊版 skip 設定不再生效：歷史只供查詢，不限制使用者重新下載。
        delete cfg.skip;
        return cfg;
    }
    // 語系僅影響介面文字；不翻譯儲存鍵、命名變數或網站 DOM 選擇器。
    function resolveLanguage(value) {
        if (value === 'zh-TW' || value === 'en') return value;
        return /^zh(?:-|$)/i.test(navigator.language || '') ? 'zh-TW' : 'en';
    }
    let uiLanguage = resolveLanguage(settings().language);
    const trUI = (zh, en) => uiLanguage === 'en' ? en : zh;
    // 三種輸出格式各自保留歷史與進行中鎖定；沿用既有紀錄鍵。
    function animationFormat(item, cfg, originalName = null) {
        if (item.type === 'photo') return '';
        const format = originalName ? originalName.split('.').pop().toLowerCase() : cfg.mediaOutput || (item.type === 'gif' ? cfg.gifFormat : 'mp4');
        return ['gif','webp'].includes(format) ? format : '';
    }
    function historyKey(item, format = '') { return HISTORY + encodeURIComponent(videoIdentity(item)) + (format ? '.' + format : ''); }
    function getRecord(key) { return GM_getValue(key, null); }
    function records() {
        return GM_listValues().filter(k => k.startsWith(HISTORY)).map(k => ({ key: k, ...getRecord(k) })).filter(r => r.savedAt).sort((a,b) => b.savedAt.localeCompare(a.savedAt));
    }
    // 重用歷史來源，不要求先下載 MP4；GIF/WebP 紀錄也保存原 MP4 網址。
    function savedVideoSources(id) {
        const items = new Map();
        for (const r of records()) {
            if (r.tweetId !== id || !['video','gif'].includes(r.type)) continue;
            const url = mp4(r.url);
            if (!url) continue;
            const item = {type:r.type,url,ext:'mp4',quality:0,poster:thumbnailURL(r.thumbnail)};
            const key = videoIdentity(item);
            if (key !== r.mediaId || items.has(key)) continue;
            items.set(key,item);
        }
        return [...items.values()];
    }
    // 僅允許下載目錄內的相對路徑；保留 Unicode，清理 Windows 保留字與控制字元。
    const tokens = /\{(user|tweet_id|type|index|media_id|date|year|month|day)\}/g;
    function segment(value) {
        let safe = String(value).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim().replace(/[. ]+$/g, '').slice(0, 100).replace(/[. ]+$/g, '');
        if (!safe || safe === '.' || safe === '..') safe = '_';
        if (/^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i.test(safe)) safe = '_' + safe;
        return safe;
    }
    function validateTemplates(cfg) {
        if (!cfg.file.trim() || /[\\/]/.test(cfg.file)) throw new Error(trUI('檔名不可為空或包含斜線', "Filename cannot be empty or contain slashes"));
        if (cfg.folder && (cfg.folder.startsWith('/') || /[\\:]/.test(cfg.folder) || cfg.folder.split('/').some(s => !s.trim() || /^\.{1,2}$/.test(s.trim())))) throw new Error(trUI('資料夾只能使用相對路徑，例如 X/{user}', "Folder must use a relative path, e.g. X/{user}"));
        if ([cfg.file, cfg.folder].some(s => s.replace(tokens, '').match(/[{}]/))) throw new Error(trUI('包含未知的命名變數', "Unknown naming variable"));
        if (cfg.file.length > 150 || cfg.folder.length > 150 || cfg.folder.split('/').length > 5) throw new Error(trUI('模板太長或資料夾超過五層', "Template is too long or folder exceeds five levels"));
        if (/\.(?:jpg|jpeg|png|webp|gif|mp4|avif)$/i.test(cfg.file)) throw new Error(trUI('不需填副檔名，程式會自動加上', "Do not include the extension; it is added automatically"));
    }
    function filename(info, item, index, ext = item.ext, cfg = settings(), date = new Date()) {
        const year = String(date.getFullYear()), month = String(date.getMonth()+1).padStart(2,'0'), day = String(date.getDate()).padStart(2,'0');
        const values = { user: /^[\w]+$/.test(info.user) ? info.user : 'unknown', tweet_id: info.id, type: item.type, index: String(index+1).padStart(2,'0'), media_id: videoIdentity(item).replace(/^(photo|video):/, ''), date: `${year}-${month}-${day}`, year, month, day };
        const render = template => segment(template.replace(tokens, (_, key) => values[key]));
        const file = render(cfg.file) + '.' + ext;
        const dirs = cfg.folder ? cfg.folder.split('/').map(render) : [];
        const path = [...dirs,file].join('/');
        if (path.length > 230) throw new Error(trUI('下載路徑過長，請縮短模板', "Download path is too long; shorten the template"));
        return path;
    }
    // 05. 統一實際儲存流程：先取得媒體 Blob，再依是否含相對資料夾選擇下載方式。
    // 油猴部分版本會忽略 GM_download 的 name，將 Blob 存成 UUID 檔名。
    // 無子資料夾時直接用瀏覽器的 blob URL + download 屬性指定檔名，不再經油猴儲存。
    // 此 API 無落盤回呼；只記錄已送出下載請求，不宣稱檔案已實際儲存。
    let browserSaveTail = Promise.resolve();
    function downloadNative(blob, name) {
        if (!blob?.size) throw new Error(trUI('媒體資料為空', "Empty media data"));
        if (!name.includes('/')) {
            // 錯開原生下載事件，避免同一時間多次 click 被瀏覽器合併或忽略。
            const job = browserSaveTail.then(() => {
                const objectURL = URL.createObjectURL(blob);
                const anchor = document.createElement('a');
                anchor.dataset.xmdUi = '';
                anchor.href = objectURL;
                anchor.download = name;
                anchor.style.display = 'none';
                try {
                    (document.body || document.documentElement).append(anchor);
                    anchor.click();
                    return Promise.resolve({ name, confirmed: false });
                } finally {
                    anchor.remove();
                    // 延後釋放，避免瀏覽器尚未接手下載時物件網址已失效。
                    setTimeout(() => URL.revokeObjectURL(objectURL), 60000);
                }
            });
            browserSaveTail = job.catch(() => {}).then(() => new Promise(resolve => setTimeout(resolve, 250)));
            return job;
        }
        // HTML download 不支援相對資料夾；保留油猴 Browser API 路徑功能。
        // 同時設定 File.name 與 name，改善不同油猴版本的 Blob 檔名相容性。
        const mode = typeof GM_info !== 'undefined' ? GM_info?.downloadMode : undefined;
        if (mode && mode !== 'browser') throw new Error(trUI('子資料夾下載需使用油猴 Browser API 下載模式', "Subfolder downloads require Tampermonkey Browser API download mode"));
        const file = new File([blob], name.split('/').pop(), { type: blob.type });
        return new Promise((resolve, reject) => {
            try { GM_download({ url: file, name, saveAs: false, conflictAction: 'uniquify', onload: () => resolve({ name, confirmed: true }), onerror: e => reject(new Error(e?.error || trUI('下載失敗', "Download failed"))), ontimeout: () => reject(new Error(trUI('下載逾時', "Download timed out"))) }); }
            catch (e) { reject(e); }
        });
    }
    // 05a. 本機 GIF89a 編碼：逐幀自適應色盤、可變長度 LZW、循環播放。
    // 解析度及取樣幀率可由使用者決定；不限制來源大小、時長、輸出體積或總轉換時間。
    const GIF_SIDES = ['480','720','1080','original'], GIF_FPS = ['10','15','20','25','30','50','60'];
    function gifProfile(cfg) {
        const side=GIF_SIDES.includes(String(cfg.gifSide))?String(cfg.gifSide):defaults.gifSide;
        const fps=GIF_FPS.includes(String(cfg.gifFPS))?Number(cfg.gifFPS):Number(defaults.gifFPS);
        return {side:side==='original'?Infinity:Number(side),fps};
    }
    const GIF_WARN = { seconds: 10, input: 10 * 1024 * 1024 };
    const mib = bytes => (bytes / (1024 * 1024)).toFixed(1);
    class GIFCancelled extends Error {
        constructor() { super(trUI('已取消下載或轉換', "Download or conversion cancelled")); }
    }
    // 實際大小與時長確認後、逐幀編碼前才詢問；小檔案不增加操作步驟。
    function confirmLargeGIF(size, duration, w, h, cfg, fps, format = 'gif') {
        const label=format.toUpperCase();
        if (cfg.gifWarn === false) return; // 使用者可略過確認，自行承擔資源使用風險。
        if (size < GIF_WARN.input && duration < GIF_WARN.seconds) return;
        const message = trUI(`${label} 轉換提醒\n\n來源 MP4：${mib(size)} MiB／${duration.toFixed(1)} 秒\n輸出：${w} × ${h} px、${fps} FPS${format==='gif'?trUI('、最多 256 色', ", up to 256 colors"):trUI('、全彩 WebP', ", full-color WebP")}\n\n• 轉換可能耗時並增加 CPU、記憶體使用量，網頁可能暫時變慢。\n• ${label} 可能比原始 MP4 更大，畫質或流暢度可能下降，且不保留聲音。\n• 沒有固定大小或時長上限；過大的檔案仍可能耗盡瀏覽器記憶體或轉換失敗。可在進度面板取消。\n\n建議保留 MP4。確定繼續轉換？`, `${label} conversion warning\n\nSource MP4: ${mib(size)} MiB / ${duration.toFixed(1)} seconds\nOutput: ${w} × ${h} px, ${fps} FPS${format==='gif'?', up to 256 colors':', full-color WebP'}\n\n• Conversion may take time, use CPU and memory, and temporarily slow down the page.\n• ${label} may be larger than MP4, lose quality or smoothness, and contains no audio.\n• There are no fixed size or duration limits, but large files may exhaust browser memory or fail. Cancel using the progress panel.\n\nKeeping MP4 is recommended. Continue?`);
        if (!window.confirm(message)) throw new GIFCancelled();
    }
    let gifTail = Promise.resolve(); // 同一頁面一次只轉換一支影片。
    // 使用 5-bit RGB 直方圖統計實際色彩，再依色域與像素權重分割（median cut）。
    // 每個影格最多 256 色；色盤值取實際像素平均而非固定 RGB 色階。
    function gifQuantize(rgba) {
        const counts=new Uint32Array(32768), rs=new Float64Array(32768), gs=new Float64Array(32768), bs=new Float64Array(32768);
        const bin=(r,g,b)=>((r>>3)<<10)|((g>>3)<<5)|(b>>3);
        const occupied=[];
        for(let i=0;i<rgba.length;i+=4){
            const k=bin(rgba[i],rgba[i+1],rgba[i+2]);
            if(!counts[k])occupied.push(k);
            counts[k]++;rs[k]+=rgba[i];gs[k]+=rgba[i+1];bs[k]+=rgba[i+2];
        }
        const channel=(k,c)=>(k>>[10,5,0][c])&31;
        function box(keys){
            const lo=[31,31,31],hi=[0,0,0];let weight=0;
            for(const k of keys){weight+=counts[k];for(let c=0;c<3;c++){const v=channel(k,c);lo[c]=Math.min(lo[c],v);hi[c]=Math.max(hi[c],v);}}
            const ranges=hi.map((v,c)=>v-lo[c]);
            const axis=ranges.indexOf(Math.max(...ranges));
            return {keys,weight,axis,score:keys.length>1?ranges[axis]*Math.sqrt(weight):0};
        }
        const boxes=[box(occupied)];
        while(boxes.length<256){
            let best=0;for(let j=1;j<boxes.length;j++)if(boxes[j].score>boxes[best].score)best=j;
            const {keys,weight,axis,score}=boxes[best];if(!score)break;
            keys.sort((a,b)=>channel(a,axis)-channel(b,axis));
            let n=0,split=1;for(let j=0;j<keys.length-1;j++){n+=counts[keys[j]];split=j+1;if(n>=weight/2)break;}
            boxes.splice(best,1,box(keys.slice(0,split)),box(keys.slice(split)));
        }
        const palette=new Uint8Array(768), mapping=new Uint8Array(32768);
        boxes.forEach(({keys,weight},i)=>{
            let r=0,g=0,b=0;for(const k of keys){r+=rs[k];g+=gs[k];b+=bs[k];}
            palette.set([Math.round(r/weight),Math.round(g/weight),Math.round(b/weight)],i*3);
            for(const k of keys)mapping[k]=i;
        });
        const pixels=new Uint8Array(rgba.length/4);
        for(let i=0,j=0;i<rgba.length;i+=4,j++)pixels[j]=mapping[bin(rgba[i],rgba[i+1],rgba[i+2])];
        return {palette,pixels};
    }
    // GIF LZW：9 至 12 bit；字典填滿才重置，減少舊版頻繁清空造成的輸出膨脹。
    function gifLZW(pixels) {
        const bytes=[],dictionary=new Map();let bits=0,nbits=0,next=258,width=9;
        const emit=code=>{bits|=code<<nbits;nbits+=width;while(nbits>=8){bytes.push(bits&255);bits>>>=8;nbits-=8;}};
        emit(256);let prefix=pixels[0];
        for(let i=1;i<pixels.length;i++){
            const c=pixels[i],key=prefix*256+c,found=dictionary.get(key);
            if(found!==undefined){prefix=found;continue;}
            emit(prefix);
            if(next<4096){dictionary.set(key,next++);if(next>(1<<width)&&width<12)width++;}
            else{emit(256);dictionary.clear();next=258;width=9;}
            prefix=c;
        }
        emit(prefix);if(next===(1<<width)&&width<12)width++;
        emit(257);if(nbits)bytes.push(bits&255);
        return Uint8Array.from(bytes);
    }
    function gifWriter(w,h) {
        const parts=[],word=n=>[n&255,(n>>8)&255];
        function add(bytes){parts.push(bytes instanceof Uint8Array?bytes:Uint8Array.from(bytes));}
        // 不使用全域色盤，各影格具有自己的 256 色區域色盤。
        add([71,73,70,56,57,97,...word(w),...word(h),112,0,0]);
        add([33,255,11,78,69,84,83,67,65,80,69,50,46,48,3,1,0,0,0]);
        return {frame(rgba,delay){
            const {palette,pixels}=gifQuantize(rgba);
            add([33,249,4,4,...word(delay),0,0,44,0,0,0,0,...word(w),...word(h),135]);
            add(palette);add([8]);
            const data=gifLZW(pixels),packed=new Uint8Array(data.length+Math.ceil(data.length/255)+1);let at=0;
            for(let i=0;i<data.length;i+=255){const block=data.subarray(i,i+255);packed[at++]=block.length;packed.set(block,at);at+=block.length;}
            add(packed);
        },finish(){add([59]);return new Blob(parts,{type:'image/gif'});}};
    }
    // 05b. 動態 WebP：利用瀏覽器原生 WebP 編碼器產生每幀 VP8/VP8L，
    // 依 RIFF WebP 規格封裝 VP8X、ANIM、ANMF；不依賴遠端程式庫。
    function webpWriter(w,h) {
        const ascii = text => Uint8Array.from(text,c=>c.charCodeAt(0));
        const u24 = n => Uint8Array.of(n&255,(n>>>8)&255,(n>>>16)&255);
        const u32 = n => Uint8Array.of(n&255,(n>>>8)&255,(n>>>16)&255,(n>>>24)&255);
        const parts=[];let size=4;
        function chunk(tag,payload) {
            const length=payload.reduce((n,p)=>n+p.byteLength,0);
            if(length>0xffffffff || size+8+length+(length%2)>0xffffffff) throw new Error(trUI('超過 WebP RIFF 格式的容量', "WebP RIFF capacity exceeded"));
            parts.push(ascii(tag),u32(length),...payload);
            if(length%2)parts.push(Uint8Array.of(0));
            size+=8+length+(length%2);
        }
        chunk('VP8X',[Uint8Array.of(2,0,0,0),u24(w-1),u24(h-1)]);
        chunk('ANIM',[Uint8Array.of(0,0,0,255,0,0)]);
        return {async frame(canvas,delay) {
            const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',0.92));
            if(!blob || blob.type!=='image/webp')throw new Error(trUI('瀏覽器不支援 WebP 編碼', "Browser does not support WebP encoding"));
            const data=new Uint8Array(await blob.arrayBuffer()), view=new DataView(data.buffer);
            const tagAt=i=>String.fromCharCode(...data.subarray(i,i+4));
            if(data.length<20||tagAt(0)!=='RIFF'||tagAt(8)!=='WEBP')throw new Error(trUI('WebP 影格格式錯誤', "Invalid WebP frame format"));
            let image=null;
            for(let i=12;i+8<=data.length;){
                const length=view.getUint32(i+4,true), end=i+8+length+(length%2),tag=tagAt(i);
                if(end>data.length)throw new Error(trUI('WebP 影格資料不完整', "Incomplete WebP frame data"));
                if(tag==='VP8 '||tag==='VP8L'){image=data.subarray(i,end);break;}
                i=end;
            }
            if(!image)throw new Error(trUI('WebP 影格缺少影像資料', "WebP frame has no image data"));
            // 全尺寸不透明影格：不混合前一幀，時長為毫秒。
            chunk('ANMF',[new Uint8Array(6),u24(w-1),u24(h-1),u24(delay),Uint8Array.of(2),image]);
        },finish(){return new Blob([ascii('RIFF'),u32(size),ascii('WEBP'),...parts],{type:'image/webp'});}};
    }
    function videoEvent(video,event,action,signal,timeout=10000) {
        return new Promise((resolve,reject)=>{
            const clean=()=>{clearTimeout(timer);video.removeEventListener(event,done);video.removeEventListener('error',fail);signal?.removeEventListener('abort',cancel);};
            const done=()=>{clean();resolve();},fail=()=>{clean();reject(new Error(trUI('影片解碼失敗或逾時', "Video decoding failed or timed out")));};
            const cancel=()=>{clean();reject(new GIFCancelled());};
            const timer=setTimeout(fail,timeout);
            if(signal?.aborted){cancel();return;}
            signal?.addEventListener('abort',cancel,{once:true});
            video.addEventListener(event,done,{once:true});video.addEventListener('error',fail,{once:true});
            try{action();}catch(e){clean();reject(e);}
        });
    }
    // MP4 與動畫共用進度容器；每項工作獨立顯示，避免併發下載互相覆蓋。
    // 對話框開啟時移入 top layer；未知來源總量時顯示不定進度。
    let progressStack = null;
    function attachMediaProgress() {
        if (!progressStack) return;
        const host = document.querySelector('[data-xmd-panel][open]') || document.body;
        if (progressStack.parentNode !== host) host.append(progressStack);
    }
    function startMediaProgress(name, label = 'GIF') {
        if (!progressStack) {
            progressStack=element('div',null);progressStack.dataset.xmdUi='';progressStack.dataset.xmdProgressStack='';
        }
        const direct=label==='MP4';
        const node=element('div',null,progressStack);node.dataset.xmdUi='';node.dataset.xmdGifProgress='';node.dataset.xmdMediaFormat=label;
        element('strong',label+(direct?trUI(' 下載中', " download in progress"):trUI(' 轉換中', " conversion in progress")),node);
        const file=element('div',name,node);file.dataset.xmdGifFile='';file.title=name;
        const status=element('div',null,node);status.dataset.xmdGifStatus='';status.setAttribute('role','status');
        const bar=element('progress',null,node);bar.max=100;bar.setAttribute('aria-label',label+trUI(' 目前階段進度', " current stage progress"));
        const controller=new AbortController();
        const cancel=element('button',direct?trUI('取消下載', "Cancel download"):trUI('取消轉換', "Cancel conversion"),node);cancel.type='button';cancel.dataset.xmdGifCancel='';
        cancel.onclick=()=>{cancel.disabled=true;controller.abort();};
        attachMediaProgress();
        return {
            signal:controller.signal,
            update(stage,text,percent=null) {
                if(stage==='save') cancel.disabled=true;
                node.dataset.xmdGifStage=stage;
                status.textContent=text;
                if (percent===null) bar.removeAttribute('value');
                else bar.value=Math.max(0,Math.min(100,percent));
            },
            close() {
                node.remove();
                if(progressStack&&!progressStack.childElementCount){progressStack.remove();progressStack=null;}
            }
        };
    }
    // 油猴的二進位回應可能來自不同 JS realm，不能依賴 instanceof Blob。
    // 使用原生 getter 驗證實際型別，再以目前環境的 Blob 封裝；不接受文字或 JSON 型別的回應。
    function sourceBlob(value) {
        try {
            const size=Object.getOwnPropertyDescriptor(Blob.prototype,'size').get.call(value);
            if(size>0)return new Blob([value],{type:'video/mp4'});
        } catch { /* 嘗試 ArrayBuffer。 */ }
        try {
            const size=Object.getOwnPropertyDescriptor(ArrayBuffer.prototype,'byteLength').get.call(value);
            if(size>0)return new Blob([value],{type:'video/mp4'});
        } catch { /* 未知或空白回應。 */ }
        return null;
    }
    class GIFSourceError extends Error {
        constructor(reason, retryBinary=false, transport=false) {super(trUI('無法取得 GIF 來源影片：', "Could not retrieve GIF source video: ")+reason);this.retryBinary=retryBinary;this.transport=transport;}
    }
    function requestGIFSource(url, progress, responseType, fetchMode=false) {
        return new Promise((resolve,reject)=>{
            let req, finished=false, timer;
            const signal=progress.signal;
            const clean=()=>{finished=true;clearTimeout(timer);signal.removeEventListener('abort',cancel);};
            const fail=(reason,retry=false,transport=false)=>{if(finished)return;clean();reject(new GIFSourceError(reason,retry,transport));};
            // 僅在連續無進度時重試；不是影片大小、長度或總轉換時間限制。
            const watchdog=()=>{clearTimeout(timer);timer=setTimeout(()=>{fail(trUI('來源長時間無資料', "No source data received for an extended period"),false,true);try{req?.abort?.();}catch{}},120000);};
            const cancel=()=>{if(finished)return;clean();reject(new GIFCancelled());try{req?.abort?.();}catch{/* 請求可能已結束。 */}};
            if(signal.aborted){cancel();return;}
            signal.addEventListener('abort',cancel,{once:true});
            watchdog();
            try { req=GM_xmlhttpRequest({method:'GET',url,anonymous:true,responseType,...(fetchMode?{fetch:true}:{}),
                onprogress:e=>{
                    if(finished||signal.aborted)return;
                    watchdog();
                    const known=e.lengthComputable&&e.total>0;
                    const percent=known?Math.min(100,Math.floor(e.loaded/e.total*100)):null;
                    progress.update('source',known?trUI(`取得來源 MP4：${mib(e.loaded)} / ${mib(e.total)} MiB（${percent}%）`, `Retrieving MP4: ${mib(e.loaded)} / ${mib(e.total)} MiB (${percent}%)`):trUI(`取得來源 MP4：${mib(e.loaded)} MiB`, `Retrieving MP4: ${mib(e.loaded)} MiB`),percent);
                },
                onload:r=>{
                    if(finished)return;
                    if(r.status<200||r.status>=300)return fail('HTTP '+r.status+(r.status===403||r.status===404||r.status===410?trUI('，來源可能已失效或無法存取', "; source may have expired or be inaccessible"):''));
                    if(r.finalUrl&&!mp4(r.finalUrl))return fail(trUI('來源轉址不在允許的影片 CDN', "Source redirect is outside the allowed video CDN"));
                    const blob=sourceBlob(r.response);
                    if(!blob)return fail(trUI('油猴未回傳有效的二進位影片資料', "Tampermonkey returned no valid binary video data"),true);
                    clean();resolve(blob);
                },
                onerror:()=>fail(trUI('網路或油猴跨網域請求錯誤', "Network or Tampermonkey cross-origin request error"),true,true),
                ontimeout:()=>fail(trUI('來源連線逾時', "Source connection timed out"),false,true),onabort:()=>fail(trUI('來源請求中止', "Source request aborted"),false,true)});
            } catch {fail(trUI('油猴無法啟動來源請求', "Tampermonkey could not start the source request"),true,true);}
        });
    }
    // 瀏覽器 Fetch 備援：只讀取原影片 CDN，不帶登入憑證；CORS 不允許時正常回報失敗。
    async function browserGIFSource(url,progress) {
        const controller=new AbortController(), signal=progress.signal;
        const cancel=()=>controller.abort();
        let timer, stalled=false;
        const watchdog=()=>{clearTimeout(timer);timer=setTimeout(()=>{stalled=true;controller.abort();},120000);};
        if(signal.aborted)throw new GIFCancelled();
        signal.addEventListener('abort',cancel,{once:true});watchdog();
        try {
            const response=await fetch(url,{credentials:'omit',mode:'cors',redirect:'error',signal:controller.signal});
            if(!response.ok)throw new Error('HTTP '+response.status);
            if(response.url&&!mp4(response.url))throw new Error(trUI('非允許的影片網址', "Video URL is not allowed"));
            const reader=response.body?.getReader();
            if(!reader)throw new Error(trUI('無法讀取影片資料流', "Could not read video stream"));
            const parts=[];let loaded=0;
            const total=Number(response.headers.get('content-length'))||0;
            for(;;){
                const {done,value}=await reader.read();if(done)break;
                watchdog();parts.push(value);loaded+=value.byteLength;
                const percent=total?Math.min(100,Math.floor(loaded/total*100)):null;
                progress.update('source',trUI(`瀏覽器取得 MP4：${mib(loaded)} MiB`, `Browser retrieving MP4: ${mib(loaded)} MiB`)+(total?trUI(` / ${mib(total)} MiB（${percent}%）`, ` / ${mib(total)} MiB (${percent}%)`):''),percent);
            }
            if(!loaded)throw new Error(trUI('空白影片資料', "Empty video data"));
            return new Blob(parts,{type:'video/mp4'});
        }catch(e){if(signal.aborted)throw new GIFCancelled();throw new GIFSourceError(trUI('瀏覽器 Fetch：', "Browser Fetch: ")+(stalled?trUI('來源長時間無資料', "No source data received for an extended period"):e.message),false,true);}
        finally{clearTimeout(timer);signal.removeEventListener('abort',cancel);controller.abort();}
    }
    async function gifSource(url, progress) {
        if(!mp4(url))throw new GIFSourceError(trUI('非允許的影片網址', "Video URL is not allowed"));
        let first;
        try{return await requestGIFSource(url,progress,'blob');}catch(e){first=e;}
        if(!(first instanceof GIFSourceError)||(!first.retryBinary&&!first.transport))throw first;
        if(progress.signal.aborted)throw new GIFCancelled();
        progress.update('source',trUI('正在以油猴 Fetch 相容模式重新取得 MP4…', "Retrying MP4 using Tampermonkey Fetch…"));
        let second;
        try{return await requestGIFSource(url,progress,'arraybuffer',true);}catch(e){second=e;}
        if(!(second instanceof GIFSourceError)||(!second.transport&&!second.retryBinary))throw second;
        if(progress.signal.aborted)throw new GIFCancelled();
        progress.update('source',trUI('正在以瀏覽器 Fetch 重新取得 MP4…', "Retrying MP4 using browser Fetch…"));
        try{return await browserGIFSource(url,progress);}catch(e){
            if(e instanceof GIFCancelled)throw e;
            throw new GIFSourceError(first.message.replace(trUI('無法取得 GIF 來源影片：', "Could not retrieve GIF source video: "),'')+trUI('；','; ')+second.message.replace(trUI('無法取得 GIF 來源影片：', "Could not retrieve GIF source video: "),'')+trUI('；','; ')+e.message.replace(trUI('無法取得 GIF 來源影片：', "Could not retrieve GIF source video: "),''));
        }
    }
    // 歷史網址可能過期。只有原網址失敗才重新解析，且必須匹配同一影片 ID。
    async function acquireGIFSource(info,item,progress) {
        const original=item.url, identity=videoIdentity(item);
        try{return await gifSource(original,progress);}
        catch(e){
            if(!(e instanceof GIFSourceError))throw e;
            if(progress.signal.aborted)throw new GIFCancelled();
            const matching=items=>items.filter(m=>m.type!=='photo'&&mp4(m.url)&&m.url!==original&&videoIdentity(m)===identity).sort((a,b)=>b.quality-a.quality)[0];
            let fresh=matching(cache.get(info.id)||[]);
            if(!fresh)for(const root of document.querySelectorAll(POST)){
                if(identify(root)?.id!==info.id)continue;
                fresh=matching(domMedia(root,info));if(fresh)break;
            }
            if(!fresh){
                progress.update('source',trUI('來源取得失敗，正在重新確認影片網址…', "Source retrieval failed; resolving the video URL again…"));
                try{fresh=matching(await fallbackMedia(info.id));}catch{/* 保留原始失敗原因。 */}
            }
            if(progress.signal.aborted)throw new GIFCancelled();
            if(!fresh)throw new Error(e.message+trUI('；請開啟原推文後再試', "; open the original post and try again"));
            progress.update('source',trUI('正在取得更新後的 MP4…', "Retrieving the refreshed MP4…"));
            const blob=await gifSource(fresh.url,progress);
            // 只有同一媒體的新來源確實讀取成功才更新後續 GIF 紀錄。
            item.url=fresh.url;item.poster=fresh.poster||item.poster;
            return blob;
        }
    }
    async function convertGIF(info, item, cfg, progress, format = 'gif') {
        const label=format==='webp'?'WebP':'GIF';
        progress.update('source',trUI('正在取得來源 MP4…', "Retrieving source MP4…"));
        const blob=await acquireGIFSource(info,item,progress), objectURL=URL.createObjectURL(blob), video=document.createElement('video');
        video.muted=true;video.preload='auto';video.playsInline=true;
        try {
            progress.update('decode',trUI('正在讀取影片資訊…', "Reading video information…"));
            await videoEvent(video,'loadeddata',()=>{video.src=objectURL;},progress.signal);
            const duration=video.duration;
            if(!Number.isFinite(duration)||duration<=0)throw new Error(trUI('無法取得有效影片時長', "Could not determine video duration"));
            if(!video.videoWidth||!video.videoHeight)throw new Error(trUI('無法取得影片尺寸', "Could not determine video dimensions"));
            const profile=gifProfile(cfg);
            const scale=Math.min(1,profile.side/Math.max(video.videoWidth,video.videoHeight));
            const w=Math.max(1,Math.round(video.videoWidth*scale)),h=Math.max(1,Math.round(video.videoHeight*scale));
            if(cfg.gifWarn !== false && (blob.size>=GIF_WARN.input || duration>=GIF_WARN.seconds)) progress.update('confirm',trUI('等待確認轉換…', "Waiting for conversion confirmation…"));
            if(w>(format==='webp'?16383:65535)||h>(format==='webp'?16383:65535))throw new Error(trUI('超過 ', "Exceeds the ")+label+trUI(' 格式可表示的尺寸', " format's maximum dimensions"));
            confirmLargeGIF(blob.size,duration,w,h,cfg,profile.fps,format);
            const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
            const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:format==='gif'});if(!ctx)throw new Error(trUI('瀏覽器不支援 Canvas', "Browser does not support Canvas"));
            const writer=format==='webp'?webpWriter(w,h):gifWriter(w,h), frames=Math.ceil(duration*profile.fps);
            progress.update('encode',trUI(`${label} 編碼：0 / ${frames} 幀（0%）`, `Encoding ${label}: 0 / ${frames} frames (0%)`),0);
            for(let i=0;i<frames;i++){
                if(progress.signal.aborted)throw new GIFCancelled();
                const t=i/profile.fps;
                if(i>0)await videoEvent(video,'seeked',()=>{video.currentTime=t;},progress.signal);
                ctx.drawImage(video,0,0,w,h);
                if(format==='webp')await writer.frame(canvas,Math.max(1,Math.round(Math.min(duration,(i+1)/profile.fps)*1000)-Math.round(t*1000)));
                else writer.frame(ctx.getImageData(0,0,w,h).data,Math.max(1,Math.round(Math.min(duration,(i+1)/profile.fps)*100)-Math.round(t*100)));
                const percent=Math.floor((i+1)/frames*100);
                progress.update('encode',trUI(`${label} 編碼：${i+1} / ${frames} 幀（${percent}%）`, `Encoding ${label}: ${i+1} / ${frames} frames (${percent}%)`),percent);
                // 每幀交還事件迴圈，避免連續編碼阻塞操作列。
                await new Promise(resolve=>setTimeout(resolve,0));
            }
            if(progress.signal.aborted)throw new GIFCancelled();
            return writer.finish();
        } finally { video.removeAttribute('src');video.load();URL.revokeObjectURL(objectURL); }
    }
    function queueGIF(info, item, name, cfg) {
        // 將儲存階段也納入序列，避免下一個轉換覆蓋目前的進度。
        const job=gifTail.then(async()=>{
            const format=/\.webp$/i.test(name)?'webp':'gif', label=format==='webp'?'WebP':'GIF';
            const progress=startMediaProgress(name,label);
            try {
                const blob=await convertGIF(info,item,cfg,progress,format);
                progress.update('save',trUI('編碼完成，正在儲存 ', "Encoding complete; saving ")+label+'…');
                return await downloadNative(blob,name);
            } catch(e) {if(format==='webp' && !(e instanceof GIFCancelled))throw new Error(String(e.message||e).replaceAll('GIF','WebP'));throw e;} finally {progress.close();} // 成功、取消、失敗皆清理，結果交由原有通知處理。
        });
        gifTail=job.catch(()=>{});return job;
    }
    async function download(info, item, index, cfg, originalName = null) {
        const u = safeURL(item.url, item.type === 'photo' ? ['pbs.twimg.com'] : ['video.twimg.com']);
        if (!u || (item.type !== 'photo' && !mp4(u.href))) throw new Error(trUI('非允許的媒體網址', "Media URL is not allowed"));
        if (animationFormat(item,cfg,originalName)) {
            const name=originalName || filename(info,item,index,animationFormat(item,cfg,originalName),cfg);
            return queueGIF(info,item,name,cfg);
        }
        if (item.type !== 'photo') {
            const name = originalName || filename(info, item, index, 'mp4', cfg);
            // 重用既有影片來源取得／相容備援及同媒體 ID 檢查；不重新編碼 MP4。
            const progress = startMediaProgress(name,'MP4');
            try {
                progress.update('source',trUI('正在取得 MP4…', "Retrieving MP4…"));
                const blob = await acquireGIFSource(info, item, progress);
                // 來源接收完成後仍須檢查取消；交給瀏覽器後不宣稱可取消或確認落盤。
                if(progress.signal.aborted)throw new GIFCancelled();
                progress.update('save',trUI(`已接收 ${mib(blob.size)} MiB，正在送出下載…`, `Received ${mib(blob.size)} MiB; submitting download…`));
                return await downloadNative(blob, name);
            } catch(e) {
                if(e instanceof GIFCancelled)throw e;
                throw new Error(String(e.message || e).replaceAll('GIF 來源影片','MP4 影片').replaceAll('GIF source video','MP4 video'));
            } finally {progress.close();}
        }
        // 圖片亦走相同儲存入口；由實際 MIME 決定副檔名，不把其他格式偽裝成 JPG。
        const r = await request({ method: 'GET', url: u.href, responseType: 'blob', timeout: 120000 });
        if (r.finalUrl && !safeURL(r.finalUrl, ['pbs.twimg.com'])) throw new Error(trUI('來源轉址不在允許的圖片 CDN', "Source redirect is outside the allowed image CDN"));
        const mime = r.response?.type?.split(';')[0]?.toLowerCase();
        const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' }[mime];
        if (!ext) throw new Error(trUI('無法辨識圖片格式', "Could not identify image format"));
        const blob = new Blob([r.response], { type: mime });
        if (originalName && originalName.split('.').pop().toLowerCase().replace(/^jpeg$/, 'jpg') !== ext) throw new Error(trUI('原圖片格式已變更，請從推文重新下載', "Original image format changed; download again from the post"));
        return downloadNative(blob, originalName || filename(info, item, index, ext, cfg));
    }
    // 舊圖片紀錄可由媒體 ID 還原；影片封面只採用精確匹配的媒體，避免錯配。
    function historyThumbnail(r) {
        if (r.type === 'photo') {
            const id = /^photo:([\w-]+)$/.exec(r.mediaId)?.[1];
            if (!id) return '';
            const format = String(r.name).split('.').pop().toLowerCase();
            return thumbnailURL(`https://pbs.twimg.com/media/${id}?format=${encodeURIComponent(format)}`);
        }
        if (!['video','gif'].includes(r.type)) return '';
        const saved = thumbnailURL(r.thumbnail);
        if (saved) return saved;
        const match = items => items.find(m => m.type !== 'photo' && m.url && videoIdentity(m) === r.mediaId && thumbnailURL(m.poster));
        const cached = match(cache.get(r.tweetId) || []);
        if (cached) return thumbnailURL(cached.poster);
        for (const root of document.querySelectorAll(POST)) {
            const info = identify(root);
            if (info?.id !== r.tweetId) continue;
            const item = match(domMedia(root,info));
            if (item) return thumbnailURL(item.poster);
        }
        // GIF CDN 檔名可對應其封面；一般影片的封面檔名不能只靠 MP4 ID 推測。
        const gif = r.type === 'gif' && mp4(r.url) && new URL(r.url).pathname.match(/^\/tweet_video\/([\w-]+)\.mp4$/);
        return gif ? thumbnailURL(`https://pbs.twimg.com/tweet_video_thumb/${gif[1]}.jpg`) : '';
    }
    // 保留歷史鍵及欄位；區分瀏覽器已送出與油猴回報完成，舊紀錄仍相容。
    async function trackedDownload(info, item, index, cfg, key, originalName = null) {
        const { name, confirmed } = await download(info, item, index, cfg, originalName);
        try {
            GM_setValue(key, { user: info.user, tweetId: info.id, type: item.type, name, savedAt: new Date().toISOString(), status: confirmed ? 'saved' : 'submitted', mediaId: videoIdentity(item), url: item.url, ext: name.split('.').pop().toLowerCase(), thumbnail: thumbnailURL(item.type === 'photo' ? item.url : item.poster) || thumbnailURL(getRecord(key)?.thumbnail) });
            return confirmed ? 'saved' : 'submitted';
        } catch { return 'unrecorded'; }
    }

    // 舊版歷史沒有媒體網址：圖片以 CDN ID 還原，影片須精確比對識別碼。
    async function resolveHistoryMedia(r) {
        const identity = r.mediaId;
        if (r.type === 'photo') {
            const id = /^photo:([\w-]+)$/.exec(identity)?.[1];
            if (!id) throw new Error(trUI('無法辨識原圖片', "Could not identify original image"));
            const ext = String(r.name).split('.').pop().toLowerCase();
            const format = ['jpg','jpeg','png','webp','gif','avif'].includes(ext) ? '&format='+ext : '';
            const item = photo(`https://pbs.twimg.com/media/${id}?name=orig${format}`);
            if (item?.key === identity) return item;
            throw new Error(trUI('圖片識別碼不符', "Image identifier does not match"));
        }
        if (!['video','gif'].includes(r.type)) throw new Error(trUI('未知媒體類型', "Unknown media type"));
        const matching = items => items.filter(m => m.type !== 'photo' && mp4(m.url) && videoIdentity(m) === identity).sort((a,b)=>b.quality-a.quality)[0];
        const cached = matching(cache.get(r.tweetId) || []);
        if (cached) return {...cached,type:r.type};
        const url = mp4(r.url);
        if (url) {
            const item = {type:r.type,url,ext:'mp4',quality:0,poster:r.thumbnail};
            if (videoIdentity(item) === identity) return item;
        }
        // 原推文已在頁面中時，也可直接使用同一媒體的 DOM 網址。
        for (const root of document.querySelectorAll(POST)) {
            const info = identify(root);
            if (info?.id !== r.tweetId) continue;
            const item = matching(domMedia(root,info));
            if (item) return {...item,type:r.type};
        }
        if (!/^\d+$/.test(r.tweetId)) throw new Error(trUI('無法辨識原推文', "Could not identify original post"));
        const item = matching(await fallbackMedia(r.tweetId));
        if (!item) throw new Error(trUI('找不到原影片，請開啟原推文後再試', "Original video not found; open the original post and try again"));
        return {...item,type:r.type};
    }
    // 保留歷史請求路徑，拒絕絕對路徑、穿越目錄及非法檔名。
    function originalPath(r) {
        const name = r.name;
        if (typeof name !== 'string' || name.length > 230 || name.split('/').some(part => !part || /^\.{1,2}$/.test(part) || /[<>:"\\|?*\x00-\x1f]/.test(part) || /[. ]$/.test(part) || /^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i.test(part))) throw new Error(trUI('歷史路徑不合法', "Invalid history path"));
        if (!(r.type === 'photo' ? /\.(?:jpg|jpeg|png|webp|gif|avif)$/i : /\.(?:mp4|gif|webp)$/i).test(name)) throw new Error(trUI('歷史副檔名不合法', "Invalid history file extension"));
        return name;
    }
    // 明確重下載單筆：共用全域佇列及進行中鎖定。
    async function redownloadHistory(r) {
        if (inFlight.has(r.key)) throw new Error(trUI('此媒體正在下載', "This media is being downloaded"));
        const timing = {start:now(),firstDispatchMs:null,resolveMs:null,completeMs:null};
        perf.last = timing;
        inFlight.add(r.key);
        try {
            const name = originalPath(r), item = await resolveHistoryMedia(r);
            if (historyKey(item,animationFormat(item,settings(),name)) !== r.key) throw new Error(trUI('媒體識別碼不符', "Media identifier does not match"));
            timing.resolveMs = Math.round(now()-timing.start);
            return await enqueue(()=>trackedDownload({user:r.user,id:r.tweetId},item,0,settings(),r.key,name),timing);
        } finally { inFlight.delete(r.key); timing.completeMs=Math.round(now()-timing.start); }
    }

    // 全域併發限制：跨推文也最多三個下載工作，避免一次塞滿瀏覽器。
    function pump() {
        while (perf.active < MAX_DOWNLOADS && queue.length) {
            const job = queue.shift();
            perf.active++;
            perf.peak = Math.max(perf.peak, perf.active);
            const elapsed = Math.round(now() - job.timing.start);
            if (job.timing.firstDispatchMs === null) job.timing.firstDispatchMs = elapsed;
            // download() 先取得來源 Blob；佇列限制同時進行的來源下載及儲存工作。
            Promise.resolve().then(job.run).then(job.resolve, job.reject).finally(() => { perf.active--; pump(); });
        }
    }
    function enqueue(run, timing) {
        return new Promise((resolve, reject) => { queue.push({run, timing, resolve, reject}); pump(); });
    }
    // 06. 原生操作列 UI：不複製 X 的事件或易變 CSS class，沿用現有圖示顏色。
    let scanTimer = null;
    let started = false;
    function scheduleScan() {
        if (!started || scanTimer !== null) return;
        scanTimer = setTimeout(() => { scanTimer = null; scan(); }, 100);
    }
    function toast(message) {
        document.querySelector('[data-xmd-toast]')?.remove();
        const node = document.createElement('div');
        node.dataset.xmdUi = ''; node.dataset.xmdToast = '';
        node.setAttribute('role', 'status'); node.textContent = message;
        document.body.append(node);
        setTimeout(() => node.remove(), 6000);
    }
    const paths = {
        idle: 'M12 3v12m-5-5 5 5 5-5M5 15v4a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-4',
        busy: 'M12 3a9 9 0 1 1-9 9',
        done: 'm5 12 4 4L19 6',
        skipped: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M8 12l3 3 5-6',
        partial: 'M12 3 2.5 20h19L12 3Zm0 6v5m0 3h.01',
        error: 'M12 7v6m0 4h.01'
    };
    function setState(button, state, label) {
        button.dataset.xmdState = state;
        button.title = label;
        button.setAttribute('aria-label', label);
        button.querySelector('path').setAttribute('d', paths[state]);
    }
    const SHARE = '[data-testid="share"], [data-testid="shareButton"], [aria-label="Share" i], [aria-label="分享"], [aria-label="共有"], [aria-label="Compartir" i]';
    const BOOKMARK = '[data-testid="bookmark"], [data-testid="removeBookmark"], [aria-label*="bookmark" i], [aria-label*="書籤"], [aria-label*="书签"]';
    function actionRow(root) {
        const own = e => e.closest(POST) === root;
        const groups = [...root.querySelectorAll('[role="group"]')].filter(own);
        for (const group of groups.reverse()) {
            const share = group.querySelector(SHARE);
            const bookmark = group.querySelector(BOOKMARK);
            const actions = group.querySelectorAll('button, [role="button"]');
            if (share && (bookmark || actions.length >= 3) || bookmark && actions.length >= 3) return { group, share, bookmark };
            if (actions.length >= 4 && group.querySelector('[data-testid="reply"], [data-testid="like"], [data-testid="unlike"]')) return { group, share: null, bookmark: null };
        }
        // 部分新介面沒有 role=group；從分享按鈕向上尋找同列其他操作。
        for (const share of root.querySelectorAll(SHARE)) {
            if (!own(share)) continue;
            for (let group = share.parentElement; group && group !== root; group = group.parentElement) {
                const bookmark = group.querySelector(BOOKMARK);
                const display = getComputedStyle(group).display;
                if (bookmark && /flex|grid/.test(display) && group.querySelectorAll('button,[role="button"]').length >= 2) return { group, share, bookmark };
            }
        }
        return null;
    }
    function directChild(group, node) {
        while (node && node.parentElement !== group) node = node.parentElement;
        return node;
    }
    function place(root, button, row) {
        if (!row) { // 操作列尚未載入：先提供精簡圖示，下次掃描移至原生列。
            button.dataset.xmdPlacement = 'fallback';
            if (button.parentElement !== root) root.append(button);
            return;
        }
        const { group, share, bookmark } = row;
        const reference = directChild(group, share || bookmark);
        // 書籤與分享可能共用一個右側容器，優先插入該容器的分享前方。
        let parent = group, before = share ? reference : (reference?.nextElementSibling || null);
        if (share && bookmark && reference && reference.contains(bookmark)) {
            for (let inner = share.parentElement; inner && inner !== group; inner = inner.parentElement) {
                if (inner.contains(bookmark)) { parent = inner; before = directChild(inner, share); break; }
            }
        }
        const sample = (share || bookmark)?.querySelector('svg') || share || bookmark || group.querySelector('svg');
        if (sample) button.style.color = getComputedStyle(sample).color;
        button.dataset.xmdPlacement = 'native';
        if (button.parentElement !== parent || (before && button.nextElementSibling !== before)) parent.insertBefore(button, before);
    }
    async function handleDownload(root, info, button, mode = 'default') {
        if (button.disabled) return;
        const current = identify(root);
        if (!current || current.id !== info.id) { scheduleScan(); return; }
        button.disabled = true;
        setState(button, 'busy', trUI('下載處理中', "Preparing download"));
        const timing = { start: now(), resolveMs: null, firstDispatchMs: null, fallbackMs: null, completeMs: null, items: 0, failures: 0, missing: 0 };
        perf.last = timing;
        const jobs = [], submitted = [], seen = new Set();
        let success = 0, browserSubmitted = 0, failures = 0, skipped = 0, unrecorded = 0, cancelled = 0, downloadError = "";
        const cfg = { ...settings(), mediaOutput: mode === 'default' ? null : mode };
        let positions;
        function submit(items, limit = Infinity) {
            let count = 0;
            for (const item of items) {
                if (count >= limit) break;
                const key = videoIdentity(item);
                if (seen.has(key)) continue;
                seen.add(key); submitted.push(item); count++;
                const index = positions.index(item);
                const recordKey = historyKey(item,animationFormat(item,cfg));
                if (inFlight.has(recordKey)) { skipped++; continue; }
                inFlight.add(recordKey);
                // 只有同一媒體的進行中工作才略過；歷史紀錄不阻擋任何新下載。
                jobs.push(enqueue(() => trackedDownload(info, item, index, cfg, recordKey), timing).then(result => {
                    success++; if (result === 'submitted') browserSubmitted++; if (result === 'unrecorded') unrecorded++;
                }, e => { if(e instanceof GIFCancelled) cancelled++; else { failures++; downloadError=e?.message || trUI("下載失敗", "Download failed"); } }).finally(() => inFlight.delete(recordKey)));
            }
            return count;
        }
        try {
            // 優先用掃描快照；若 DOM 有待處理的變更，重新讀取以避免 SPA 重用舊資料。
            const prepared = snapshots.get(root);
            const fresh = prepared?.id === info.id && scanTimer === null ? prepared : { id: info.id, dom: domMedia(root, info), video: hasVideo(root) };
            snapshots.set(root, fresh);
            let local = resolveLocal(root, info, snapshots.get(root));
            if (local.missing) local = resolveLocal(root, info, fresh, savedVideoSources(info.id));
            timing.resolveMs = Math.round(now() - timing.start);
            positions = mediaPositions(cache.get(info.id) || [], fresh.dom, local.items);
            submit(local.items);
            let missing = local.missing;
            if (missing) {
                const t = now();
                try {
                    const fallback = await fallbackMedia(info.id).catch(() => []);
                    // 等待期間原生 API 可能已取得資料；仍以當前快取優先。
                    const latest = identify(root)?.id === info.id ? {id:info.id,dom:domMedia(root,info),video:hasVideo(root)} : fresh;
                    local = resolveLocal(root, info, latest, savedVideoSources(info.id));
                    const localAdded = submit(local.items.filter(m => m.type !== 'photo'), missing);
                    missing -= localAdded;
                    if (missing && fallback.length) {
                        const existingVideos = submitted.filter(m => m.type !== 'photo');
                        const candidates = uniqueURLs(fallback.filter(m => m.type !== 'photo' && m.url));
                        // 若有多支影片但無法對應既有媒體，不猜測另一品質的網址是新影片。
                        const matched = existingVideos.every(v => candidates.some(c => videoIdentity(c) === videoIdentity(v)));
                        if (matched) missing -= submit(candidates, missing);
                        if (matched && !missing) {
                            // 以完整的備援影片集合替換缺失的快取項，避免同一影片因 ID 格式不同重複出現。
                            const previous = cache.get(info.id) || [];
                            const unique = new Map();
                            for (const m of [...previous, ...fallback]) {
                                if (!m.url) continue;
                                const key = videoIdentity(m);
                                if (!unique.has(key) || unique.get(key).quality < m.quality) unique.set(key, m);
                            }
                            // 保留首次分配的媒體順序，避免下次下載因備援快取更新而重新編號。
                            const ordered = [...unique.values()];
                            ordered.forEach(m => positions.index(m));
                            ordered.sort((a,b) => positions.index(a)-positions.index(b));
                            cache.delete(info.id);
                            put(info.id, ordered);
                        }
                    }
                } catch { /* 已開始的圖片/影片下載不受備援失敗影響。 */ }
                timing.fallbackMs = Math.round(now() - t);
            }
            await Promise.all(jobs);
            timing.items = submitted.length; timing.browserSubmitted = browserSubmitted; timing.skipped = skipped; timing.unrecorded = unrecorded; timing.failures = failures; timing.missing = missing; timing.cancelled = cancelled;
            if (!submitted.length) throw new Error(trUI('找不到可下載的 MP4 或圖片，請開啟推文單頁再試', "No downloadable MP4 or image found; open the original post and try again"));
            // 僅更換固定尺寸圖示；詳細計數放在浮動通知，不占操作列空間。
            const issues = failures + missing + unrecorded;
            const state = issues ? (success || skipped ? 'partial' : 'error') : success ? 'done' : cancelled ? 'idle' : 'skipped';
            const details = [success && trUI(`已送出下載 ${success}`, `Download requests sent: ${success}`), skipped && trUI(`處理中 ${skipped}`, `In progress ${skipped}`), cancelled && trUI(`已取消 ${cancelled} 項工作`, `Cancelled tasks: ${cancelled}`), failures && trUI(`失敗 ${failures}`, `Failed ${failures}`), missing && trUI(`缺少 MP4 ${missing}`, `Missing MP4 ${missing}`), unrecorded && trUI(`未寫入歷史 ${unrecorded}`, `Not recorded ${unrecorded}`), downloadError].filter(Boolean).join(' · ');
            const label = state === 'idle' ? trUI('已取消下載或轉換', "Download or conversion cancelled") : state === 'skipped' ? trUI('此媒體正在處理中，請勿重複提交', "This media is already being processed") : state === 'partial' ? trUI('部分媒體未完成或未記錄', "Some media could not be saved or recorded") : state === 'error' ? trUI('下載失敗', "Download failed") : trUI('已送出下載', "Download requested");
            setState(button, state, `${label}：${details}`);
            toast(state === 'idle' ? details : state === 'skipped' ? trUI(`已有工作進行中 · ${details}`, `Already in progress · ${details}`) : state === 'done' ? `✓ ${details}` : `⚠ ${details}`);
        } catch (error) {
            setState(button, 'error', trUI('下載失敗', "Download failed")); toast(error.message || trUI('下載失敗', "Download failed"));
        } finally {
            timing.completeMs = Math.round(now() - timing.start);
            // 診斷僅記錄耗時，不包含推文 ID、網址或帳號。
            setTimeout(() => { button.disabled = false; setState(button, 'idle', trUI('下載媒體', "Download media")); }, 900);
        }
    }
    // 所有媒體共用浮動選單；管理入口不佔用原生操作列。
    let downloadMenu = null;
    function closeDownloadMenu(restoreFocus = false) {
        if (!downloadMenu) return;
        const {node,button}=downloadMenu; downloadMenu=null;
        node.remove(); button.setAttribute('aria-expanded','false');
        if(restoreFocus && button.isConnected)button.focus({preventScroll:true});
    }
    function hasConvertible(root, info) {
        return hasVideo(root) || domMedia(root,info).some(m=>m.type!=='photo') || (cache.get(info.id)||[]).some(m=>m.type!=='photo');
    }
    function positionDownloadMenu() {
        if(!downloadMenu)return;
        const {node,button}=downloadMenu;
        if(!button.isConnected){closeDownloadMenu();return;}
        const r=button.getBoundingClientRect(), w=node.offsetWidth, h=node.offsetHeight;
        if(r.bottom<0||r.top>innerHeight||r.right<0||r.left>innerWidth){closeDownloadMenu();return;}
        node.style.left=Math.max(8,Math.min(r.right-w,innerWidth-w-8))+'px';
        node.style.top=Math.max(8,Math.min(innerHeight-h-8,r.bottom+h+8<=innerHeight?r.bottom+4:r.top-h-4))+'px';
    }
    function openDownloadMenu(root, info, button) {
        if(downloadMenu?.button===button){closeDownloadMenu(true);return;}
        closeDownloadMenu();
        const node=element('div',null,document.body);node.dataset.xmdUi='';node.dataset.xmdDownloadMenu='';
        node.setAttribute('role','dialog');node.setAttribute('aria-label',trUI('媒體下載選項', "Media download options"));
        node.addEventListener('click',e=>e.stopPropagation());
        // 混合推文同時保存圖片；格式選擇僅改變影片輸出，避免圖片漏下載。
        const mixed=domMedia(root,info).some(m=>m.type==='photo') || (cache.get(info.id)||[]).some(m=>m.type==='photo');
        const convertible=hasConvertible(root,info);
        const choices=convertible?[['mp4',mixed?trUI('下載圖片及 MP4', "Download images and MP4"):trUI('下載 MP4', "Download MP4")],['gif',mixed?trUI('下載圖片及轉存 GIF', "Download images and convert to GIF"):trUI('轉存 GIF', "Convert to GIF")],['webp',mixed?trUI('下載圖片及轉存 WebP', "Download images and convert to WebP"):trUI('轉存 WebP', "Convert to WebP")]]:[['photo',trUI('下載圖片', "Download images")]];
        // 保留既有設定，但只決定選單優先順序，不隱藏另一格式或自行開始下載。
        if(convertible){const first=choices.findIndex(([mode])=>mode===settings().gifFormat);if(first>0)choices.unshift(choices.splice(first,1)[0]);}
        for(const [mode,label] of choices){
            const option=element('button',label,node);option.type='button';option.dataset.xmdDownloadOption=mode;
            option.onclick=()=>{closeDownloadMenu(true);void handleDownload(root,info,button,mode);};
        }
        const separator=element('div',null,node);separator.dataset.xmdMenuDivider='';separator.setAttribute('role','separator');
        for(const [mode,label,action] of [['settings',trUI('設定', "Settings"),showSettings],['history',trUI('下載歷史', "Download history"),showHistory]]){
            const option=element('button',label,node);option.type='button';option.dataset.xmdMenuAction=mode;
            option.onclick=()=>{closeDownloadMenu(true);action();};
        }
        // 依按鈕所在頁面主題選擇背景色，並限制在可視區域。
        const bg=getComputedStyle(document.body).backgroundColor;
        const rgb=bg.match(/\d+(?:\.\d+)?/g)?.map(Number);
        if(rgb && rgb.length>=3 && (rgb.length<4||rgb[3]>0))node.dataset.xmdDark=String(rgb.slice(0,3).reduce((a,b)=>a+b,0)<384);
        downloadMenu={node,button};positionDownloadMenu();button.setAttribute('aria-expanded','true');
        node.querySelector('button').focus({preventScroll:true});
    }
    function mount(root, info) {
        const old = [...root.querySelectorAll('[data-xmd-button]')].find(b => b.closest(POST) === root);
        const prepared = { id: info.id, dom: domMedia(root, info), video: hasVideo(root) };
        snapshots.set(root, prepared);
        const present = (cache.get(info.id) || []).length || prepared.video || prepared.dom.length;
        if (!present) { if(downloadMenu?.button===old)closeDownloadMenu(); old?.remove(); return; }
        const row = actionRow(root);
        if (old && old.dataset.xmdId === info.id) { old.setAttribute('aria-haspopup','dialog'); place(root, old, row); return; }
        if(downloadMenu?.button===old)closeDownloadMenu();
        old?.remove();
        const button = document.createElement('button');
        button.type = 'button'; button.dataset.xmdUi = ''; button.dataset.xmdButton = ''; button.dataset.xmdId = info.id;
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
        const path = document.createElementNS(svg.namespaceURI, 'path');
        path.setAttribute('fill', 'none'); path.setAttribute('stroke', 'currentColor'); path.setAttribute('stroke-width', '1.7'); path.setAttribute('stroke-linecap', 'round'); path.setAttribute('stroke-linejoin', 'round');
        svg.append(path); button.append(svg); setState(button, 'idle', trUI('下載媒體', "Download media"));
        button.addEventListener('pointerdown', e => e.stopPropagation());
        button.setAttribute('aria-haspopup','dialog');
        button.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); if(button.disabled)return; openDownloadMenu(root,info,button); });
        place(root, button, row);
    }
    function scan() {
        if(downloadMenu && !downloadMenu.button.isConnected)closeDownloadMenu();
        for (const root of document.querySelectorAll(POST)) {
            try {
                // 非 article 的外層包裝不重複掛載；引用推文若有獨立 article 可各自處理。
                if (root.tagName !== 'ARTICLE' && root.querySelector('article')) continue;
                const info = identify(root);
                if (info) mount(root, info);
                else for (const b of root.querySelectorAll('[data-xmd-button]')) if (b.closest(POST) === root) b.remove();
            } catch { stats.errors++; }
        }
    }
    // 07. 設定與歷史面板。只在使用者打開選單時讀取完整歷史。
    function element(tag, text, parent) {
        const node = document.createElement(tag);
        if (text != null) node.textContent = text;
        if (parent) parent.append(node);
        return node;
    }
    function panel(title) {
        closeDownloadMenu();
        document.querySelector('[data-xmd-panel]')?.remove();
        const d = element('dialog', null, document.body);
        d.dataset.xmdUi = ''; d.dataset.xmdPanel = '';
        const top = element('header', null, d); element('h2', title, top);
        const close = element('button', trUI('關閉', "Close"), top); close.onclick = () => d.close();
        // 原生 dialog 的 backdrop 事件會落在 dialog 本身；需比對座標，
        // 避免點擊內部留白、拖曳選字或浮動轉換進度面板時誤關閉。
        const outside=e=>{const r=d.getBoundingClientRect();return e.target===d&&(e.clientX<r.left||e.clientX>=r.right||e.clientY<r.top||e.clientY>=r.bottom);};
        let startedOutside=false;
        d.addEventListener('pointerdown',e=>{startedOutside=outside(e);});
        d.addEventListener('click',e=>{if(startedOutside&&outside(e))d.close();startedOutside=false;});
        d.addEventListener('close', () => {attachMediaProgress();d.remove();});
        d.showModal(); attachMediaProgress(); return d;
    }
    function showSettings() {
        const d = panel(trUI('X Media Downloader · 設定', "X Media Downloader · Settings")), cfg = settings();
        function field(label, value, id) {
            const l = element('label', label, d), input = element('input', null, l);
            input.value = value; input.dataset.xmdField = id; input.maxLength = 150; return input;
        }
        const langLabel = element('label', trUI('介面語言 / Language','Interface language / 語言'), d);
        const lang = element('select', null, langLabel); lang.dataset.xmdField='language';
        for (const [value, text] of [['auto','Auto / 自動'],['zh-TW','繁體中文'],['en','English']]) { const opt=element('option',text,lang); opt.value=value; }
        lang.value=['auto','zh-TW','en'].includes(cfg.language)?cfg.language:'auto';
        element('p',trUI('變更語言後請重新整理 X，所有介面及油猴選單將套用新語言。','Refresh X after changing the language to update the interface and Tampermonkey menu.'),d);
        const file = field(trUI('檔名模板（自動附副檔名）', "Filename template (extension added automatically)"),cfg.file,'file');
        const folder = field(trUI('資料夾模板（留空即直接存入下載目錄）', "Folder template (leave blank to use the download directory)"),cfg.folder,'folder');
        // 可展開的命名字典，兩種模板共用；點擊變數會插入選定欄位的游標位置。
        const guide = element('details',null,d); guide.dataset.xmdGuide='';
        element('summary',trUI('命名變數與使用說明', "Naming variables and help"),guide);
        element('p',trUI('選擇插入目標，再點擊變數；兩種模板皆適用。', "Select a target field, then click a variable. Both templates support these variables."),guide);
        const controls=element('div',null,guide); controls.dataset.xmdTargets='';
        let target=file;
        const targetButtons=[file,folder].map((input,i)=>{
            const b=element('button',i?trUI('插入資料夾', "Insert into folder"):trUI('插入檔名', "Insert into filename"),controls); b.type='button';
            b.onclick=()=>choose(input); return b;
        });
        function choose(input){target=input;targetButtons.forEach((b,i)=>b.setAttribute('aria-pressed',String([file,folder][i]===input)));}
        file.addEventListener('focus',()=>choose(file)); folder.addEventListener('focus',()=>choose(folder)); choose(file);
        const vars=[['user',trUI('作者帳號', "Author username"),'alice'],['tweet_id',trUI('推文 ID', "Post ID"),'123456789'],['type',trUI('媒體類型', "Media type"),'photo / video / gif'],['index',trUI('同一推文的媒體序號（從 01 起）', "Media index within each post (starting at 01)"),'01 / 02 / 03'],['media_id',trUI('媒體識別碼', "Media identifier"),'ABC'],['date',trUI('本機下載日期', "Local download date"),'2026-12-07'],['year',trUI('下載年份', "Download year"),'2026'],['month',trUI('下載月份', "Download month"),'12'],['day',trUI('下載日', "Download day"),'07']];
        const table=element('table',null,guide); table.dataset.xmdVariables='';
        const head=element('thead',null,table), hr=element('tr',null,head);
        for(const title of [trUI('變數（點擊插入）', "Variable (click to insert)"),trUI('用途', "Meaning"),trUI('範例', "Example")])element('th',title,hr);
        const body=element('tbody',null,table);
        for(const [key,desc,example] of vars){
            const row=element('tr',null,body), cell=element('td',null,row), b=element('button',`{${key}}`,cell); b.type='button';b.dataset.xmdToken=key;
            element('td',desc,row);element('td',example,row);
            b.onclick=()=>{const start=target.selectionStart??target.value.length,end=target.selectionEnd??start,token=`{${key}}`;if(target.value.length-(end-start)+token.length>target.maxLength)return;target.setRangeText(token,start,end,'end');target.focus();refresh();};
        }
        element('p',trUI('檔名範例：{user}_{tweet_id}_{index}；資料夾範例：X/{user}/{type}。序號每篇推文從 01 開始，混合媒體共用序號；日期是下載當日，不是發文日期；副檔名由程式附加。', "Filename example: {user}_{tweet_id}_{index}; folder example: X/{user}/{type}. Indices restart at 01 for each post and are shared across media types. Dates refer to the download date, not the post date. Extensions are added automatically."),guide);
        element('p',trUI('未指定資料夾時使用瀏覽器原生檔名；子資料夾須使用油猴 Browser API 下載模式。瀏覽器仍可能調整檔名。', "Without a folder, filenames use browser-native downloads. Subfolders require Tampermonkey Browser API mode. Your browser may still adjust names."),d);
        element('p',trUI('已下載的媒體可隨時再次下載或轉存；僅防止同頁同一工作同時重複提交。', "Download or convert media again at any time. Only simultaneous duplicate jobs on the same page are prevented."),d);
        const gifLabel=element('label',trUI('影片下載選單優先格式', "Preferred video download menu format"),d), gifFormat=element('select',null,gifLabel);gifFormat.dataset.xmdField='gifFormat';
        for(const [value,text] of [['mp4',trUI('MP4（快速、原始影片）', "MP4 (fast, original video)")],['gif',trUI('GIF（本機轉換）', "GIF (local conversion)")],['webp',trUI('WebP（本機轉換）', "WebP (local conversion)")]]){const opt=element('option',text,gifFormat);opt.value=value;}
        gifFormat.value=['gif','webp'].includes(cfg.gifFormat)?cfg.gifFormat:'mp4';
        element('p',trUI('決定影片下載選單的第一個選項；每次仍可自由選擇 MP4、GIF 或動態 WebP。', "Controls the first menu option. You can still choose MP4, GIF or animated WebP each time."),d);
        const warnLabel=element('label',null,d), gifWarn=element('input',null,warnLabel);gifWarn.type='checkbox';gifWarn.checked=cfg.gifWarn!==false;gifWarn.dataset.xmdField='gifWarn';warnLabel.append(trUI(' 顯示 GIF / WebP 轉換警告（大檔案或長影片）', " Show GIF / WebP conversion warning (large or long videos)"));
        element('p',trUI('關閉警告後直接轉換；進度仍會顯示，並可在儲存前取消。', "Disable the warning to convert directly. Progress remains visible and conversion can be cancelled before saving."),d);
        function profileField(label,id,options,value){
            const l=element('label',label,d), select=element('select',null,l);select.dataset.xmdField=id;
            for(const [v,text] of options){const opt=element('option',text,select);opt.value=v;}
            select.value=options.some(([v])=>v===String(value))?String(value):defaults[id];return select;
        }
        const gifSide=profileField(trUI('GIF / WebP 解析度（長邊，不放大）', "GIF / WebP resolution (long edge, no upscaling)"),'gifSide',[['480','480 px'],['720',trUI('720 px（預設）', "720 px (default)")],['1080','1080 px'],['original',trUI('原始解析度', "Original resolution")]],cfg.gifSide);
        const gifFPS=profileField(trUI('GIF / WebP 取樣幀率', "GIF / WebP sampling frame rate"),'gifFPS',GIF_FPS.map(v=>[v,v+' FPS'+(v==='25'?trUI('（預設）', " (default)"):'')]),cfg.gifFPS);
        element('p',trUI('每幀自適應色盤（最多 256 色），畫質與流暢度優於舊版固定色盤。較高解析度／幀率會增加轉換時間、檔案大小與記憶體使用；取樣幀率超過來源也不會創造新畫面。動態 WebP 採全彩、品質 92%，不受 GIF 的 256 色限制。兩種動畫格式均無音訊，保留原始畫質建議下載 MP4。未設來源大小、時長或總轉換時間上限；過大的檔案仍可能耗盡瀏覽器記憶體。需要支援 Blob 下載的 Tampermonkey。', "Higher resolution and frame rates increase conversion time, file size and memory use. Sampling above the source frame rate does not create new motion. GIF uses up to 256 colors per frame; animated WebP uses full color at 92% encoding quality. Neither format retains audio. Choose MP4 for original quality. There are no fixed source size or duration limits, but very large files may exhaust browser memory. Requires Tampermonkey with Blob download support."),d);
        const preview = element('p',null,d); preview.dataset.xmdPreview=''; preview.setAttribute('role','status');
        const values = () => ({file:file.value,folder:folder.value,gifFormat:gifFormat.value,gifWarn:gifWarn.checked,gifSide:gifSide.value,gifFPS:gifFPS.value,language:lang.value});
        function refresh() { try { const c=values();validateTemplates(c);preview.textContent=trUI('預覽：', "Preview: ")+[0,1].map(i=>filename({user:'example',id:'123456789'},{type:'photo',key:'photo:'+['ABC','DEF'][i],ext:'jpg'},i,'jpg',c)).join(' · '); } catch(e) { preview.textContent=e.message; } }
        file.oninput=folder.oninput=refresh; refresh();
        const save=element('button',trUI('儲存設定', "Save settings"),d); save.dataset.xmdSave=''; save.onclick=()=>{try {const c=values();validateTemplates(c);GM_setValue(SETTINGS,c);d.close();toast(resolveLanguage(c.language)!==uiLanguage?trUI('語言已儲存，請重新整理 X 套用。','Language saved. Refresh X to apply.'):trUI('設定已儲存', "Settings saved"));}catch(e){preview.textContent=e.message;}};
        const reset=element('button',trUI('恢復預設', "Restore defaults"),d); reset.onclick=()=>{file.value=defaults.file;folder.value=defaults.folder;gifFormat.value=defaults.gifFormat;gifWarn.checked=defaults.gifWarn;gifSide.value=defaults.gifSide;gifFPS.value=defaults.gifFPS;lang.value=defaults.language;refresh();};
    }
    // 固定尺寸、延遲載入的縮圖；錯誤時顯示替代文字而非破圖。
    function historyPreview(row, r) {
        const frame=element('div',null,row); frame.dataset.xmdThumbnail='';
        const fallback=element('span',r.type==='photo'?trUI('圖片', "Image"):r.type==='gif'?'GIF':trUI('影片', "Video"),frame);
        fallback.dataset.xmdThumbnailFallback='';
        const badge=element('span',r.type==='photo'?'':r.ext==='webp'?'WebP':r.type==='gif'||r.ext==='gif'?'GIF':'▶',frame);badge.dataset.xmdThumbnailBadge='';
        const url=historyThumbnail(r);
        if (url) {
            const img=element('img',null,frame);img.alt=trUI('媒體縮圖', "Media thumbnail");img.loading='lazy';img.decoding='async';img.referrerPolicy='no-referrer';
            img.addEventListener('load',()=>{fallback.hidden=true;frame.dataset.xmdThumbnailState='ready';},{once:true});
            img.addEventListener('error',()=>{img.remove();fallback.hidden=false;fallback.textContent=trUI('縮圖無法載入', "Thumbnail could not load");frame.dataset.xmdThumbnailState='error';},{once:true});
            frame.dataset.xmdThumbnailState='loading';img.src=url;
        } else {fallback.textContent=trUI('無可用縮圖', "No thumbnail available");frame.dataset.xmdThumbnailState='missing';}
        return frame;
    }
    function showHistory() {
        const d=panel(trUI('X Media Downloader · 下載歷史', "X Media Downloader · Download history"));
        element('p',trUI('記錄已送出至瀏覽器或油猴回報完成的下載；顯示請求的檔名／路徑，無法確認實際落盤或檔案仍存在。重新下載使用原請求路徑；移除紀錄不會刪除本機檔案。縮圖來自 X CDN，可能因原媒體失效而無法顯示。', "Records downloads submitted to the browser or reported complete by Tampermonkey. The requested filename/path is shown; actual disk writes and file existence cannot be verified. Download again uses the original requested path. Removing records does not delete local files. Thumbnails come from X and may become unavailable."),d);
        const search=element('input',null,d);search.placeholder=trUI('搜尋帳號、檔名、推文 ID', "Search username, filename or post ID");search.dataset.xmdSearch='';search.setAttribute('aria-label',trUI('搜尋歷史', "Search history"));
        const filter=element('select',null,d); for(const [value,label] of [['',trUI('全部類型', "All types")],['photo',trUI('圖片', "Image")],['video',trUI('影片', "Video")],['gif','GIF'],['webp',trUI('動態 WebP', "Animated WebP")]]){const opt=element('option',label,filter);opt.value=value;}
        const summary=element('p',null,d), notice=element('p',null,d), results=element('div',null,d);results.dataset.xmdRecords='';
        notice.dataset.xmdHistoryStatus='';notice.setAttribute('role','status');
        const pending=new Set(), previewPending=new Set();
        const nav=element('div',null,d), prev=element('button',trUI('上一頁', "Previous"),nav), next=element('button',trUI('下一頁', "Next"),nav), refresh=element('button',trUI('重新整理', "Refresh"),nav);
        const clear=element('button',trUI('清除全部紀錄', "Clear all records"),d);clear.dataset.xmdClear='';
        let entries=records(), pageIndex=0; const pageSize=30;
        function render(){
            const q=search.value.trim().toLowerCase(), rows=entries.filter(r=>(!filter.value||(filter.value==='webp'?r.type!=='photo'&&/\.webp$/i.test(r.name):r.type===filter.value))&&[r.user,r.name,r.tweetId,r.mediaId].some(v=>String(v).toLowerCase().includes(q)));
            const pages=Math.max(1,Math.ceil(rows.length/pageSize));pageIndex=Math.min(pageIndex,pages-1);results.replaceChildren();
            summary.textContent=trUI(`共 ${entries.length} 筆；符合 ${rows.length} 筆｜第 ${pageIndex+1}/${pages} 頁`, `${entries.length} total; ${rows.length} matches | Page ${pageIndex+1}/${pages}`);clear.disabled=pending.size>0;prev.disabled=pageIndex===0;next.disabled=pageIndex+1>=pages;
            if(!rows.length) element('p',trUI('沒有符合的下載紀錄', "No matching downloads"),results);
            for(const r of rows.slice(pageIndex*pageSize,(pageIndex+1)*pageSize)){
                const row=element('section',null,results);row.dataset.xmdRecord='';
                const frame=historyPreview(row,r);
                const details=element('div',null,row);details.dataset.xmdRecordDetails='';element('strong',r.name,details);
                element('p',`@${r.user} · ${r.type!=='photo'&&r.ext==='webp'?trUI('動態 WebP', "Animated WebP"):{photo:trUI('圖片', "Image"),video:trUI('影片', "Video"),gif:'GIF'}[r.type] || r.type} · ${new Date(r.savedAt).toLocaleString(uiLanguage)}${r.status==='submitted'?' · '+trUI('已送出下載', 'Download requested'):''}`,details);
                if(/^\d+$/.test(r.tweetId)){const a=element('a',trUI('開啟原推文', "Open original post"),details);a.href='https://x.com/i/web/status/'+r.tweetId;a.target='_blank';a.rel='noopener noreferrer';}
                const actions=element('div',null,details);actions.dataset.xmdHistoryActions='';
                // 舊影片缺少封面時，讓使用者主動查找；不對每筆歷史自動呼叫公開 API。
                if(frame.dataset.xmdThumbnailState==='missing' && ['video','gif'].includes(r.type)){
                    const get=element('button',previewPending.has(r.key)?trUI('取得中…', "Retrieving…"):trUI('取得封面', "Get thumbnail"),actions);get.dataset.xmdGetThumbnail='';get.disabled=previewPending.has(r.key);
                    get.onclick=async()=>{
                        if(previewPending.has(r.key))return;
                        previewPending.add(r.key);get.disabled=true;get.textContent=trUI('取得中…', "Retrieving…");
                        try {
                            const items=await fallbackMedia(r.tweetId);
                            const match=items.find(m=>m.type!=='photo'&&m.url&&videoIdentity(m)===r.mediaId&&thumbnailURL(m.poster));
                            const current=getRecord(r.key);
                            if(!match||!current||current.mediaId!==r.mediaId)throw new Error(trUI('找不到相符封面', "Matching thumbnail not found"));
                            GM_setValue(r.key,{...current,thumbnail:thumbnailURL(match.poster)});
                            notice.textContent=trUI('已取得封面', "Thumbnail retrieved");
                        }catch(e){notice.textContent=trUI('無法取得封面，請開啟原推文後再試', "Could not retrieve thumbnail; open the original post and try again");}
                        finally{previewPending.delete(r.key);entries=records();if(d.isConnected&&d.open)render();}
                    };
                }
                const again=element('button',trUI('重新下載', "Download again"),actions);again.dataset.xmdRedownload='';
                const del=element('button',trUI('移除紀錄', "Remove record"),actions);del.dataset.xmdRemove='';
                if(['gif','video'].includes(r.type) && /\.mp4$/i.test(r.name)) {
                    for(const format of ['gif','webp']){
                    const label=format==='webp'?'WebP':'GIF';
                    const convert=element('button',trUI('轉存 ', "Convert to ")+label,actions);if(format==='gif')convert.dataset.xmdConvertGif='';else convert.dataset.xmdConvertWebp='';convert.title=trUI('本機轉換：', "Local conversion: ")+label+trUI(' 可能更大、無聲音、畫質下降；不設固定大小及時長上限。啟用警告時，大檔或長影片會先詢問。', " may be larger, silent and lower quality. No fixed size or duration limits. If warnings are enabled, large or long videos require confirmation.");
                    const key=HISTORY+encodeURIComponent(r.mediaId)+'.'+format;
                    convert.disabled=pending.has(r.key)||inFlight.has(key);
                    convert.onclick=async()=>{
                        if(inFlight.has(key)||pending.has(r.key))return;
                        pending.add(r.key);inFlight.add(key);notice.textContent=trUI('正在轉存 ', "Converting to ")+label+'…';render();
                        const timing={start:now(),firstDispatchMs:null};
                        try{
                            const name=originalPath(r).replace(/\.mp4$/i,'.'+format),item=await resolveHistoryMedia(r);
                            if(historyKey(item,format)!==key)throw new Error(trUI('媒體識別碼不符', "Media identifier does not match"));
                            const result=await enqueue(()=>trackedDownload({user:r.user,id:r.tweetId},item,0,settings(),key,name),timing);
                            notice.textContent=result==='saved'?label+trUI(' 轉存完成', " conversion complete"):result==='submitted'?label+trUI(' 已送出下載', " download requested"):label+trUI(' 已送出下載，但未能更新歷史紀錄', " download requested, but history could not be updated");
                        }catch(e){notice.textContent=e instanceof GIFCancelled?trUI('已取消 ', "Cancelled ")+label+trUI(' 轉換，原 MP4 紀錄保留', " conversion; original MP4 record retained"):label+trUI(' 轉存失敗：', " conversion failed: ")+(e.message||trUI('未知錯誤', "Unknown error"));}
                        finally{pending.delete(r.key);inFlight.delete(key);entries=records();if(d.isConnected&&d.open)render();else toast(notice.textContent);}
                    };
                }
                }
                again.disabled=del.disabled=pending.has(r.key);
                if(pending.has(r.key)) again.textContent=trUI('下載中…', "Downloading…");
                again.onclick=async()=>{
                    if(pending.has(r.key)||inFlight.has(r.key)){notice.textContent=trUI('此媒體正在下載', "This media is being downloaded");return;}
                    pending.add(r.key);notice.textContent=trUI('正在重新下載：', "Downloading again: ")+r.name;render();
                    try {
                        const result=await redownloadHistory(r);
                        notice.textContent=result==='saved'?trUI('重新下載完成：', "Download complete: ")+r.name:result==='submitted'?trUI('已送出重新下載：', "Download requested: ")+r.name:trUI('已送出下載，但未能更新歷史紀錄', "Download requested, but history could not be updated");
                        if(!d.isConnected||!d.open) toast(notice.textContent);
                    } catch(e){notice.textContent=e instanceof GIFCancelled?trUI('已取消下載或轉換，原紀錄保留', "Download or conversion cancelled; original record retained"):trUI('重新下載失敗：', "Download failed: ")+(e.message||trUI('未知錯誤', "Unknown error"));if(!d.isConnected||!d.open)toast(notice.textContent);}
                    finally{pending.delete(r.key);entries=records();if(d.isConnected&&d.open)render();}
                };
                del.onclick=()=>{if(inFlight.has(r.key)){notice.textContent=trUI('此媒體正在下載，請完成後再移除', "This media is downloading; wait before removing its record");return;}GM_deleteValue(r.key);notice.textContent=trUI('已移除紀錄；本機檔案未刪除', "Record removed; local file not deleted");entries=records();render();};
            }
        }
        search.oninput=filter.onchange=()=>{pageIndex=0;render();};prev.onclick=()=>{pageIndex--;render();};next.onclick=()=>{pageIndex++;render();};refresh.onclick=()=>{entries=records();render();};
        clear.onclick=()=>{if(inFlight.size){notice.textContent=trUI('有媒體正在下載，請完成後再清除紀錄', "Downloads are in progress; wait before clearing history");return;}if(confirm(trUI('清除所有下載歷史？磁碟檔案不會刪除。', "Clear all download history? Local files will not be deleted."))){for(const r of records())GM_deleteValue(r.key);entries=records();render();}};render();
    }
    function startup() {
        if (started || !document.body) return;
        started = true;
        const style = document.createElement('style');
        style.dataset.xmdUi = '';
        style.textContent = `
            [data-xmd-button]{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;width:34px;height:34px;min-width:0;padding:0;margin:0;border:0;border-radius:50%;background:transparent;color:#71767b;cursor:pointer;position:relative;vertical-align:middle;transition:color .15s,background-color .15s;appearance:none}
            [data-xmd-button] svg{width:20px;height:20px;display:block;pointer-events:none}
            [data-xmd-button]:hover,[data-xmd-button]:focus-visible{color:#1d9bf0!important;background:rgba(29,155,240,.1)}
            [data-xmd-button]:focus-visible{outline:2px solid #1d9bf0;outline-offset:1px}
            [data-xmd-button][data-xmd-placement="fallback"]{align-self:flex-end;margin:0 12px 4px auto}
            [data-xmd-button][data-xmd-state="busy"]{color:#1d9bf0!important;cursor:progress}
            [data-xmd-button][data-xmd-state="busy"] svg{animation:xmd-spin .85s linear infinite}
            [data-xmd-button][data-xmd-state="done"]{color:#00ba7c!important}
            [data-xmd-button][data-xmd-state="error"]{color:#f4212e!important}
            [data-xmd-button][data-xmd-state="skipped"]{color:#00ba7c!important}
            [data-xmd-button][data-xmd-state="partial"]{color:#e5a000!important}
            @keyframes xmd-spin{to{transform:rotate(360deg)}}
            @media(prefers-reduced-motion:reduce){[data-xmd-button]{transition:none}[data-xmd-button][data-xmd-state="busy"] svg{animation:none}}
            [data-xmd-download-menu]{position:fixed;z-index:2147483646;min-width:190px;max-width:calc(100vw - 16px);padding:4px;border:1px solid #71767b55;border-radius:12px;background:#fff;color:#0f1419;box-shadow:0 3px 16px #0004;font:14px/1.5 system-ui,sans-serif;box-sizing:border-box}
            @media(prefers-color-scheme:dark){[data-xmd-download-menu]{background:#16181c;color:#e7e9ea}}
            [data-xmd-download-menu][data-xmd-dark="true"]{background:#16181c;color:#e7e9ea}
            [data-xmd-download-menu][data-xmd-dark="false"]{background:#fff;color:#0f1419}
            [data-xmd-menu-divider]{border-top:1px solid #71767b55;margin:4px 8px}
            [data-xmd-download-menu] button{display:block;width:100%;text-align:left;padding:10px 12px;border:0;border-radius:8px;background:transparent;color:inherit;font:inherit;cursor:pointer}
            [data-xmd-download-menu] button:hover,[data-xmd-download-menu] button:focus-visible{background:#1d9bf018;outline:none}
            [data-xmd-panel]{box-sizing:border-box;width:min(680px,92vw);max-height:82vh;overflow:auto;border:1px solid #71767b;border-radius:16px;padding:20px;background:#fff;color:#0f1419;font:14px/1.5 system-ui,sans-serif;z-index:2147483647;color-scheme:light dark}
            [data-xmd-panel]::backdrop{background:#0009}
            @media(prefers-color-scheme:dark){[data-xmd-panel]{background:#16181c;color:#e7e9ea}}
            [data-xmd-panel] header{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px}
            [data-xmd-panel] h2{font-size:19px;margin:0}
            [data-xmd-panel] label{display:block;margin:12px 0}
            [data-xmd-panel] input:not([type=checkbox]),[data-xmd-panel] select{display:block;box-sizing:border-box;width:100%;padding:9px;margin:6px 0;border:1px solid #71767b;border-radius:8px;background:transparent;color:inherit;font:inherit}
            [data-xmd-panel] button{padding:6px 12px;margin:4px;border:1px solid #71767b;border-radius:18px;background:transparent;color:inherit;cursor:pointer;font:inherit}
            [data-xmd-panel] button:disabled{opacity:.4;cursor:default}
            [data-xmd-panel] p{margin:8px 0;overflow-wrap:anywhere}
            [data-xmd-panel] section{border-top:1px solid #71767b66;padding:12px 0;overflow-wrap:anywhere}
            [data-xmd-guide]{border:1px solid #71767b66;border-radius:12px;padding:10px 12px;margin:12px 0}
            [data-xmd-guide] summary{cursor:pointer;font-weight:600;color:#1d9bf0}
            [data-xmd-targets] button[aria-pressed="true"]{border-color:#1d9bf0;color:#1d9bf0;background:#1d9bf012}
            [data-xmd-variables]{border-collapse:collapse;width:100%;font-size:13px;text-align:left;table-layout:fixed}
            [data-xmd-variables] th,[data-xmd-variables] td{border-bottom:1px solid #71767b33;padding:5px;overflow-wrap:anywhere}
            [data-xmd-variables] button{font-family:monospace;margin:0;padding:3px 6px;border-radius:6px;max-width:100%;overflow-wrap:anywhere;color:#1d9bf0}
            [data-xmd-record]{display:grid;grid-template-columns:104px minmax(0,1fr);align-items:start;gap:12px}
            [data-xmd-record-details]{min-width:0;overflow-wrap:anywhere}
            [data-xmd-thumbnail]{position:relative;width:104px;height:80px;border-radius:10px;overflow:hidden;background:#71767b19;border:1px solid #71767b44;box-sizing:border-box;display:grid;place-items:center;color:inherit;text-align:center;font-size:12px}
            [data-xmd-thumbnail] img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#71767b12;display:block}
            [data-xmd-thumbnail-fallback]{padding:6px}
            [data-xmd-thumbnail-badge]{position:absolute;right:4px;bottom:4px;color:white;background:#000b;padding:1px 5px;border-radius:4px;font-size:11px;z-index:1}
            [data-xmd-thumbnail-badge]:empty{display:none}
            @media(max-width:440px){[data-xmd-record]{grid-template-columns:76px minmax(0,1fr);gap:8px}[data-xmd-thumbnail]{width:76px;height:64px}}
            [data-xmd-history-actions]{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}
            [data-xmd-history-actions] button{margin:0}
            [data-xmd-history-actions] [data-xmd-redownload]{color:#1d9bf0;border-color:#1d9bf0}
            [data-xmd-history-actions] [data-xmd-remove]:hover{color:#f4212e;border-color:#f4212e}
            [data-xmd-history-status]:empty{display:none}
            [data-xmd-history-status]{padding:8px 10px;border-radius:8px;background:#1d9bf012;overflow-wrap:anywhere}
            [data-xmd-panel] a{color:#1d9bf0;margin-right:8px}
            [data-xmd-progress-stack]{position:fixed;right:16px;bottom:80px;width:min(310px,calc(100vw - 32px));max-height:calc(100vh - 96px);overflow:auto;display:flex;flex-direction:column;gap:8px;z-index:2147483647;pointer-events:auto}
            [data-xmd-gif-progress]{flex-shrink:0;width:100%;padding:12px 14px;box-sizing:border-box;background:#202832;color:#fff;border:1px solid #71767b;border-radius:14px;box-shadow:0 3px 16px #0005;font:13px/1.5 system-ui,sans-serif;z-index:2147483647;pointer-events:auto;text-align:left}
            [data-xmd-gif-progress] strong{font-size:14px}
            [data-xmd-gif-file]{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;opacity:.8;margin:3px 0}
            [data-xmd-gif-progress] button{display:block;margin:9px 0 0 auto;padding:4px 12px;border:1px solid #71767b;border-radius:16px;background:transparent;color:#fff;font:inherit;cursor:pointer}
            [data-xmd-gif-progress] button:disabled{opacity:.45;cursor:default}
            [data-xmd-gif-progress] progress{display:block;width:100%;height:10px;margin-top:8px;accent-color:#1d9bf0}
            [data-xmd-toast]{position:fixed;bottom:24px;left:50%;transform:translateX(-50%);max-width:min(90vw,640px);padding:8px 14px;border-radius:18px;background:#202832;color:#fff;box-shadow:0 3px 16px #0005;font:13px/1.5 system-ui,sans-serif;z-index:2147483647;pointer-events:none;box-sizing:border-box;text-align:center;overflow-wrap:anywhere}`;
        (document.head || document.documentElement).append(style);
        // JSON script 標籤是另一種初始資料來源；只解析含媒體欄位的內容。
        for (const script of document.querySelectorAll('script[type="application/json"]')) {
            try { if (/media_entities2|extended_entities|mediaDetails/.test(script.textContent)) ingest(nativeParse(script.textContent)); } catch { stats.errors++; }
        }
        const observer = new MutationObserver(records => {
            if (records.some(r => !r.target.closest?.(OWN) && (r.type === 'attributes' || [...r.addedNodes, ...r.removedNodes].some(n => n.nodeType === 1 && !n.matches(OWN))))) scheduleScan();
        });
        observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'poster', 'href', 'data-testid', 'aria-label', 'role'] });
        const themeObserver = new MutationObserver(scheduleScan);
        themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
        themeObserver.observe(document.body, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
        document.addEventListener('pointerdown',e=>{if(downloadMenu && !downloadMenu.node.contains(e.target) && !downloadMenu.button.contains(e.target))closeDownloadMenu();},true);
        document.addEventListener('keydown',e=>{if(e.key==='Escape'&&downloadMenu){e.preventDefault();e.stopPropagation();closeDownloadMenu(true);}},true);
        window.addEventListener('scroll',positionDownloadMenu,true);
        window.addEventListener('resize',positionDownloadMenu);
        window.addEventListener('popstate',()=>{closeDownloadMenu();scheduleScan();});
        scan();
    }
    installHooks();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startup, { once: true });
    else startup();
    if (typeof GM_registerMenuCommand === 'function') {
        GM_registerMenuCommand(trUI('X Media Downloader：設定', "X Media Downloader: Settings"), showSettings);
        GM_registerMenuCommand(trUI('X Media Downloader：下載歷史', "X Media Downloader: Download history"), showHistory);
        GM_registerMenuCommand(trUI('X Media Downloader：診斷資訊', "X Media Downloader: Diagnostics"), () => {
        const counts = { ...stats, cachedPosts: cache.size, oldDOM: document.querySelectorAll('[data-testid="tweet"]').length, newDOM: document.querySelectorAll('[data-navigation-stop] > article').length, buttons: document.querySelectorAll('[data-xmd-button]').length };
        // 只顯示計數，不包含推文、媒體網址或登入資料。
        const { start, ...last } = perf.last || {};
        const metrics = { ...counts, nativeButtons: document.querySelectorAll('[data-xmd-placement="native"]').length, queued: queue.length, active: perf.active, peak: perf.peak, ...last };
        alert('X Media Downloader 1.5.5\n' + Object.entries(metrics).map(([k, v]) => `${k}: ${v ?? 'N/A'}`).join('\n'));
    });
    }
})();
