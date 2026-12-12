// ==UserScript==
// @name         X Media Downloader
// @namespace    urn:local:x-media-downloader
// @version      1.2.9
// @description  一鍵下載 X/Twitter 原尺寸圖片、影片與 GIF；無廣告、無第三方下載服務。
// @author       懶斯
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
        const items = [], videos = [];
        const own = e => e.closest(POST) === root || !e.closest(POST);
        for (const v of root.querySelectorAll('video')) {
            if (!own(v)) continue;
            const url = mp4(v.currentSrc) || mp4(v.src) || [...v.querySelectorAll('source')].map(s => mp4(s.src)).find(Boolean);
            const poster = v.poster || '';
            const gif = safeURL(poster, ['pbs.twimg.com'])?.pathname.match(/^\/tweet_video_thumb\/([\w-]+)(?:\.|$)/);
            const resolved = url || (gif ? 'https://video.twimg.com/tweet_video/' + gif[1] + '.mp4' : '');
            if (resolved) items.push({ key: 'domvideo:' + resolved, type: gif ? 'gif' : 'video', url: resolved, ext: 'mp4', quality: 0, poster });
            videos.push(poster);
        }
        for (const img of root.querySelectorAll('img')) {
            if (!own(img) || img.closest(VIDEO)) continue;
            const a = img.closest('a[href*="/status/"]');
            const owner = a && postInfo(a.href);
            if (owner && owner.id !== info.id) continue;
            const p = photo(img.currentSrc || img.src);
            if (p && !videos.some(v => photo(v)?.key === p.key)) items.push(p);
            // GIF 尚未播放時有時只顯示縮圖。
            const gif = safeURL(img.currentSrc || img.src, ['pbs.twimg.com'])?.pathname.match(/^\/tweet_video_thumb\/([\w-]+)(?:\.|$)/);
            if (gif) items.push({ key: 'domvideo:' + gif[1], type: 'gif', url: 'https://video.twimg.com/tweet_video/' + gif[1] + '.mp4', ext: 'mp4', quality: 0, poster:img.currentSrc || img.src });
        }
        return mergeMedia(items);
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
            onerror: () => reject(new Error('網路錯誤')), ontimeout: () => reject(new Error('連線逾時')) }));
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
    function resolveLocal(root, info, prepared) {
        const dom = prepared?.id === info.id ? prepared.dom : domMedia(root, info);
        const api = cache.get(info.id) || [];
        const apiVideos = api.filter(m => m.type !== 'photo');
        const ready = [...apiVideos.filter(m => m.url).reduce((map, m) => {
            const key = videoIdentity(m);
            if (!map.has(key) || map.get(key).quality < m.quality) map.set(key, m);
            return map;
        }, new Map()).values()];
        const domVideos = uniqueURLs(dom.filter(m => m.type !== 'photo'));
        // API 已有最高品質時優先使用；沒有 API MP4 時直接採用 DOM MP4。
        // 部分 API 媒體缺失時不盲目加入不同品質的同一支影片。
        const videos = ready.length ? ready.map(item => {
            // API 缺少封面時，只使用同一影片的 DOM 封面。
            const match = domVideos.find(m => videoIdentity(m) === videoIdentity(item) && thumbnailURL(m.poster));
            return thumbnailURL(item.poster) || !match ? item : {...item, poster:match.poster};
        }) : domVideos;
        const images = api.some(m => m.type === 'photo') ? api.filter(m => m.type === 'photo') : dom.filter(m => m.type === 'photo');
        const expected = Math.max(new Set(apiVideos.map(m => m.url ? videoIdentity(m) : m.key)).size, (prepared?.id === info.id ? prepared.video : hasVideo(root)) ? 1 : 0, domVideos.length);
        return { items: uniqueURLs([...images, ...videos]), missing: Math.max(0, expected - videos.length), videoCount: videos.length };
    }
    // 辨識不同位元率但屬於同一影片的 CDN 路徑，避免備援重複下載。
    function videoIdentity(item) {
        if (item.type === 'photo') return item.key;
        const path = new URL(item.url).pathname;
        const match = path.match(/^\/(?:ext_tw_video|amplify_video)\/(\d+)\//) || path.match(/^\/tweet_video\/([^/.]+)\.mp4$/);
        return match ? 'video:' + match[1] : path;
    }

    // 05. 本機設定及媒體紀錄。每個媒體獨立儲存，避免併發完成時覆蓋其他紀錄。
    // 不使用網站 localStorage；不同 X 帳號共用此油猴腳本的私人資料。
    const SETTINGS = 'xmd.settings.v1', HISTORY = 'xmd.history.v1.';
    const defaults = { file: '{user}_{tweet_id}_{type}_{index}', folder: '', skip: true, gifFormat: 'mp4', gifWarn: true };
    const inFlight = new Set();
    function settings() { return { ...defaults, ...GM_getValue(SETTINGS, {}) }; }
    // MP4 沿用舊儲存鍵；轉換版另存 GIF 鍵，兩種格式不互相阻擋。
    function outputGIF(item, cfg, originalName = null) {
        return item.type !== 'photo' && (originalName ? /\.gif$/i.test(originalName) : cfg.mediaOutput ? cfg.mediaOutput === 'gif' : item.type === 'gif' && cfg.gifFormat === 'gif');
    }
    function historyKey(item, gif = false) { return HISTORY + encodeURIComponent(videoIdentity(item)) + (gif ? '.gif' : ''); }
    function getRecord(key) { return GM_getValue(key, null); }
    function records() {
        return GM_listValues().filter(k => k.startsWith(HISTORY)).map(k => ({ key: k, ...getRecord(k) })).filter(r => r.savedAt).sort((a,b) => b.savedAt.localeCompare(a.savedAt));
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
        if (!cfg.file.trim() || /[\\/]/.test(cfg.file)) throw new Error('檔名不可為空或包含斜線');
        if (cfg.folder && (cfg.folder.startsWith('/') || /[\\:]/.test(cfg.folder) || cfg.folder.split('/').some(s => !s.trim() || /^\.{1,2}$/.test(s.trim())))) throw new Error('資料夾只能使用相對路徑，例如 X/{user}');
        if ([cfg.file, cfg.folder].some(s => s.replace(tokens, '').match(/[{}]/))) throw new Error('包含未知的命名變數');
        if (cfg.file.length > 150 || cfg.folder.length > 150 || cfg.folder.split('/').length > 5) throw new Error('模板太長或資料夾超過五層');
        if (/\.(?:jpg|jpeg|png|webp|gif|mp4|avif)$/i.test(cfg.file)) throw new Error('不需填副檔名，程式會自動加上');
    }
    function filename(info, item, index, ext = item.ext, cfg = settings(), date = new Date()) {
        const year = String(date.getFullYear()), month = String(date.getMonth()+1).padStart(2,'0'), day = String(date.getDate()).padStart(2,'0');
        const values = { user: /^[\w]+$/.test(info.user) ? info.user : 'unknown', tweet_id: info.id, type: item.type, index: String(index+1).padStart(2,'0'), media_id: videoIdentity(item).replace(/^(photo|video):/, ''), date: `${year}-${month}-${day}`, year, month, day };
        const render = template => segment(template.replace(tokens, (_, key) => values[key]));
        const file = render(cfg.file) + '.' + ext;
        const dirs = cfg.folder ? cfg.folder.split('/').map(render) : [];
        const path = [...dirs,file].join('/');
        if (path.length > 230) throw new Error('下載路徑過長，請縮短模板');
        return path;
    }
    function downloadNative(url, name) {
        return new Promise((resolve, reject) => {
            try { GM_download({ url, name, saveAs: false, conflictAction: 'uniquify', onload: () => resolve(name), onerror: e => reject(new Error(e?.error || '下載失敗')), ontimeout: () => reject(new Error('下載逾時')) }); }
            catch (e) { reject(e); }
        });
    }
    // 05a. 本機 GIF89a 編碼：固定 RGB 3-3-2 色盤、LZW 9-bit 區段及循環播放。
    // 不載入第三方程式碼；保留輸出畫質規格，不限制來源大小、時長、輸出體積或總轉換時間。
    const GIF_PROFILE = { side: 480, fps: 10 };
    const GIF_WARN = { seconds: 10, input: 10 * 1024 * 1024 };
    const mib = bytes => (bytes / (1024 * 1024)).toFixed(1);
    class GIFCancelled extends Error {
        constructor() { super('已取消 GIF 轉換'); }
    }
    // 實際大小與時長確認後、逐幀編碼前才詢問；小檔案不增加操作步驟。
    function confirmLargeGIF(size, duration, w, h, cfg) {
        if (cfg.gifWarn === false) return; // 使用者可略過確認，自行承擔資源使用風險。
        if (size < GIF_WARN.input && duration < GIF_WARN.seconds) return;
        const message = `GIF 轉換提醒\n\n來源 MP4：${mib(size)} MiB／${duration.toFixed(1)} 秒\n輸出：${w} × ${h} px、10 FPS、最多 256 色\n\n• 轉換可能耗時並增加 CPU、記憶體使用量，網頁可能暫時變慢。\n• GIF 可能比原始 MP4 更大，畫質、色彩及流暢度可能下降，且不保留聲音。\n• 沒有固定大小或時長上限；過大的檔案仍可能耗盡瀏覽器記憶體或轉換失敗。可在進度面板取消。\n\n建議保留 MP4。確定繼續轉換？`;
        if (!window.confirm(message)) throw new GIFCancelled();
    }
    let gifTail = Promise.resolve(); // 同一頁面一次只轉換一支影片。
    function gifLZW(rgba) {
        const bytes = [], dictionary = new Map();
        let bits = 0, nbits = 0, next = 258;
        const emit = code => { bits |= code << nbits; nbits += 9; while (nbits >= 8) { bytes.push(bits & 255); bits >>>= 8; nbits -= 8; } };
        const index = i => (rgba[i] & 224) | ((rgba[i+1] & 224) >> 3) | (rgba[i+2] >> 6);
        emit(256); let prefix = index(0);
        for (let i=4; i<rgba.length; i+=4) {
            const c = index(i), key = prefix * 256 + c, found = dictionary.get(key);
            if (found !== undefined) { prefix = found; continue; }
            emit(prefix);
            // 提早清空字典，讓解碼器永遠不跨越 9-bit 邊界。
            if (next < 510) dictionary.set(key, next++);
            else { emit(256); dictionary.clear(); next=258; }
            prefix=c;
        }
        emit(prefix); emit(257); if (nbits) bytes.push(bits & 255);
        return Uint8Array.from(bytes);
    }
    function gifWriter(w,h) {
        const parts = [], word = n => [n & 255, (n >> 8) & 255];
        function add(bytes) {
            const data = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes);
            parts.push(data);
        }
        add([71,73,70,56,57,97,...word(w),...word(h),247,0,0]);
        const palette=[]; for(let i=0;i<256;i++)palette.push(Math.round((i>>5)*255/7),Math.round(((i>>2)&7)*255/7),Math.round((i&3)*255/3)); add(palette);
        add([33,255,11,78,69,84,83,67,65,80,69,50,46,48,3,1,0,0,0]);
        return { frame(rgba,delay) {
            add([33,249,4,4,...word(delay),0,0,44,0,0,0,0,...word(w),...word(h),0,8]);
            const data=gifLZW(rgba);
            const packed=new Uint8Array(data.length+Math.ceil(data.length/255)+1); let at=0;
            for(let i=0;i<data.length;i+=255){const block=data.subarray(i,i+255);packed[at++]=block.length;packed.set(block,at);at+=block.length;}
            add(packed);
        }, finish(){add([59]);return new Blob(parts,{type:'image/gif'});} };
    }
    function videoEvent(video,event,action,signal,timeout=10000) {
        return new Promise((resolve,reject)=>{
            const clean=()=>{clearTimeout(timer);video.removeEventListener(event,done);video.removeEventListener('error',fail);signal?.removeEventListener('abort',cancel);};
            const done=()=>{clean();resolve();},fail=()=>{clean();reject(new Error('影片解碼失敗或逾時'));};
            const cancel=()=>{clean();reject(new GIFCancelled());};
            const timer=setTimeout(fail,timeout);
            if(signal?.aborted){cancel();return;}
            signal?.addEventListener('abort',cancel,{once:true});
            video.addEventListener(event,done,{once:true});video.addEventListener('error',fail,{once:true});
            try{action();}catch(e){clean();reject(e);}
        });
    }
    // 轉換進度獨立於推文操作列；若歷史或設定對話框開啟，移入其 top layer。
    // 同時只顯示正在處理的 GIF，來源未知總量時用不定進度，不捏造百分比。
    let gifProgress = null;
    function attachGIFProgress() {
        if (!gifProgress) return;
        const host = document.querySelector('[data-xmd-panel][open]') || document.body;
        if (gifProgress.parentNode !== host) host.append(gifProgress);
    }
    function startGIFProgress(name) {
        const node = element('div',null); node.dataset.xmdUi=''; node.dataset.xmdGifProgress='';
        element('strong','GIF 轉換中',node);
        const file=element('div',name,node);file.dataset.xmdGifFile='';file.title=name;
        const status=element('div',null,node);status.dataset.xmdGifStatus='';status.setAttribute('role','status');
        const bar=element('progress',null,node);bar.max=100;bar.setAttribute('aria-label','GIF 目前階段進度');
        const controller=new AbortController();
        const cancel=element('button','取消轉換',node);cancel.type='button';cancel.dataset.xmdGifCancel='';
        cancel.onclick=()=>{cancel.disabled=true;controller.abort();};
        gifProgress=node;attachGIFProgress();
        return {
            signal:controller.signal,
            update(stage,text,percent=null) {
                if(stage==='save') cancel.disabled=true;
                node.dataset.xmdGifStage=stage;
                status.textContent=text;
                if (percent===null) bar.removeAttribute('value');
                else bar.value=Math.max(0,Math.min(100,percent));
            },
            close() {node.remove();if(gifProgress===node)gifProgress=null;}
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
        constructor(reason, retryBinary=false, transport=false) {super('無法取得 GIF 來源影片：'+reason);this.retryBinary=retryBinary;this.transport=transport;}
    }
    function requestGIFSource(url, progress, responseType, fetchMode=false) {
        return new Promise((resolve,reject)=>{
            let req, finished=false, timer;
            const signal=progress.signal;
            const clean=()=>{finished=true;clearTimeout(timer);signal.removeEventListener('abort',cancel);};
            const fail=(reason,retry=false,transport=false)=>{if(finished)return;clean();reject(new GIFSourceError(reason,retry,transport));};
            // 僅在連續無進度時重試；不是影片大小、長度或總轉換時間限制。
            const watchdog=()=>{clearTimeout(timer);timer=setTimeout(()=>{fail('來源長時間無資料',false,true);try{req?.abort?.();}catch{}},120000);};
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
                    progress.update('source',known?`取得來源 MP4：${mib(e.loaded)} / ${mib(e.total)} MiB（${percent}%）`:`取得來源 MP4：${mib(e.loaded)} MiB`,percent);
                },
                onload:r=>{
                    if(finished)return;
                    if(r.status<200||r.status>=300)return fail('HTTP '+r.status+(r.status===403||r.status===404||r.status===410?'，來源可能已失效或無法存取':''));
                    if(r.finalUrl&&!mp4(r.finalUrl))return fail('來源轉址不在允許的影片 CDN');
                    const blob=sourceBlob(r.response);
                    if(!blob)return fail('油猴未回傳有效的二進位影片資料',true);
                    clean();resolve(blob);
                },
                onerror:()=>fail('網路或油猴跨網域請求錯誤',true,true),
                ontimeout:()=>fail('來源連線逾時',false,true),onabort:()=>fail('來源請求中止',false,true)});
            } catch {fail('油猴無法啟動來源請求',true,true);}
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
            if(response.url&&!mp4(response.url))throw new Error('非允許的影片網址');
            const reader=response.body?.getReader();
            if(!reader)throw new Error('無法讀取影片資料流');
            const parts=[];let loaded=0;
            const total=Number(response.headers.get('content-length'))||0;
            for(;;){
                const {done,value}=await reader.read();if(done)break;
                watchdog();parts.push(value);loaded+=value.byteLength;
                const percent=total?Math.min(100,Math.floor(loaded/total*100)):null;
                progress.update('source',`瀏覽器取得 MP4：${mib(loaded)} MiB`+(total?` / ${mib(total)} MiB（${percent}%）`:''),percent);
            }
            if(!loaded)throw new Error('空白影片資料');
            return new Blob(parts,{type:'video/mp4'});
        }catch(e){if(signal.aborted)throw new GIFCancelled();throw new GIFSourceError('瀏覽器 Fetch：'+(stalled?'來源長時間無資料':e.message),false,true);}
        finally{clearTimeout(timer);signal.removeEventListener('abort',cancel);controller.abort();}
    }
    async function gifSource(url, progress) {
        if(!mp4(url))throw new GIFSourceError('非允許的影片網址');
        let first;
        try{return await requestGIFSource(url,progress,'blob');}catch(e){first=e;}
        if(!(first instanceof GIFSourceError)||(!first.retryBinary&&!first.transport))throw first;
        if(progress.signal.aborted)throw new GIFCancelled();
        progress.update('source','正在以油猴 Fetch 相容模式重新取得 MP4…');
        let second;
        try{return await requestGIFSource(url,progress,'arraybuffer',true);}catch(e){second=e;}
        if(!(second instanceof GIFSourceError)||(!second.transport&&!second.retryBinary))throw second;
        if(progress.signal.aborted)throw new GIFCancelled();
        progress.update('source','正在以瀏覽器 Fetch 重新取得 MP4…');
        try{return await browserGIFSource(url,progress);}catch(e){
            if(e instanceof GIFCancelled)throw e;
            throw new GIFSourceError(first.message.replace('無法取得 GIF 來源影片：','')+'；'+second.message.replace('無法取得 GIF 來源影片：','')+'；'+e.message.replace('無法取得 GIF 來源影片：',''));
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
                progress.update('source','來源取得失敗，正在重新確認影片網址…');
                try{fresh=matching(await fallbackMedia(info.id));}catch{/* 保留原始失敗原因。 */}
            }
            if(progress.signal.aborted)throw new GIFCancelled();
            if(!fresh)throw new Error(e.message+'；請開啟原推文後再試');
            progress.update('source','正在取得更新後的 MP4…');
            const blob=await gifSource(fresh.url,progress);
            // 只有同一媒體的新來源確實讀取成功才更新後續 GIF 紀錄。
            item.url=fresh.url;item.poster=fresh.poster||item.poster;
            return blob;
        }
    }
    async function convertGIF(info, item, cfg, progress) {
        progress.update('source','正在取得來源 MP4…');
        const blob=await acquireGIFSource(info,item,progress), objectURL=URL.createObjectURL(blob), video=document.createElement('video');
        video.muted=true;video.preload='auto';video.playsInline=true;
        try {
            progress.update('decode','正在讀取影片資訊…');
            await videoEvent(video,'loadeddata',()=>{video.src=objectURL;},progress.signal);
            const duration=video.duration;
            if(!Number.isFinite(duration)||duration<=0)throw new Error('無法取得有效影片時長');
            if(!video.videoWidth||!video.videoHeight)throw new Error('無法取得影片尺寸');
            const scale=Math.min(1,GIF_PROFILE.side/Math.max(video.videoWidth,video.videoHeight));
            const w=Math.max(1,Math.round(video.videoWidth*scale)),h=Math.max(1,Math.round(video.videoHeight*scale));
            if(cfg.gifWarn !== false && (blob.size>=GIF_WARN.input || duration>=GIF_WARN.seconds)) progress.update('confirm','等待確認轉換…');
            confirmLargeGIF(blob.size,duration,w,h,cfg);
            const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
            const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)throw new Error('瀏覽器不支援 Canvas');
            const writer=gifWriter(w,h), frames=Math.ceil(duration*GIF_PROFILE.fps);
            progress.update('encode',`GIF 編碼：0 / ${frames} 幀（0%）`,0);
            for(let i=0;i<frames;i++){
                if(progress.signal.aborted)throw new GIFCancelled();
                const t=i/GIF_PROFILE.fps;
                if(i>0)await videoEvent(video,'seeked',()=>{video.currentTime=t;},progress.signal);
                ctx.drawImage(video,0,0,w,h);
                writer.frame(ctx.getImageData(0,0,w,h).data,Math.max(1,Math.round((Math.min(duration,(i+1)/GIF_PROFILE.fps)-t)*100)));
                const percent=Math.floor((i+1)/frames*100);
                progress.update('encode',`GIF 編碼：${i+1} / ${frames} 幀（${percent}%）`,percent);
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
            const progress=startGIFProgress(name);
            try {
                const blob=await convertGIF(info,item,cfg,progress);
                progress.update('save','編碼完成，正在儲存 GIF…');
                return await downloadNative(blob,name);
            } finally {progress.close();} // 成功、取消、失敗皆清理，結果交由原有通知處理。
        });
        gifTail=job.catch(()=>{});return job;
    }
    async function download(info, item, index, cfg, originalName = null) {
        const u = safeURL(item.url, item.type === 'photo' ? ['pbs.twimg.com'] : ['video.twimg.com']);
        if (!u || (item.type !== 'photo' && !mp4(u.href))) throw new Error('非允許的媒體網址');
        if (outputGIF(item,cfg,originalName)) {
            const name=originalName || filename(info,item,index,'gif',cfg);
            return queueGIF(info,item,name,cfg);
        }
        if (item.ext) return downloadNative(u.href, originalName || filename(info, item, index, item.ext, cfg));
        // 未知格式先辨識 MIME，仍經 GM_download 成功回呼才寫入歷史。
        const r = await request({ method: 'GET', url: u.href, responseType: 'blob' });
        const blob = r.response;
        const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' }[blob?.type?.split(';')[0]];
        if (!ext) throw new Error('無法辨識圖片格式');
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
    // 成功紀錄只在下載管理器回報完成後建立；失敗可立即重試。
    async function trackedDownload(info, item, index, cfg, key, originalName = null) {
        const name = await download(info, item, index, cfg, originalName);
        try {
            GM_setValue(key, { user: info.user, tweetId: info.id, type: item.type, name, savedAt: new Date().toISOString(), mediaId: videoIdentity(item), url: item.url, ext: name.split('.').pop().toLowerCase(), thumbnail: thumbnailURL(item.type === 'photo' ? item.url : item.poster) || thumbnailURL(getRecord(key)?.thumbnail) });
            return 'saved';
        } catch { return 'unrecorded'; }
    }

    // 舊版歷史沒有媒體網址：圖片以 CDN ID 還原，影片須精確比對識別碼。
    async function resolveHistoryMedia(r) {
        const identity = r.mediaId;
        if (r.type === 'photo') {
            const id = /^photo:([\w-]+)$/.exec(identity)?.[1];
            if (!id) throw new Error('無法辨識原圖片');
            const ext = String(r.name).split('.').pop().toLowerCase();
            const format = ['jpg','jpeg','png','webp','gif','avif'].includes(ext) ? '&format='+ext : '';
            const item = photo(`https://pbs.twimg.com/media/${id}?name=orig${format}`);
            if (item?.key === identity) return item;
            throw new Error('圖片識別碼不符');
        }
        if (!['video','gif'].includes(r.type)) throw new Error('未知媒體類型');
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
        if (!/^\d+$/.test(r.tweetId)) throw new Error('無法辨識原推文');
        const item = matching(await fallbackMedia(r.tweetId));
        if (!item) throw new Error('找不到原影片，請開啟原推文後再試');
        return {...item,type:r.type};
    }
    // 保留歷史請求路徑，拒絕絕對路徑、穿越目錄及非法檔名。
    function originalPath(r) {
        const name = r.name;
        if (typeof name !== 'string' || name.length > 230 || name.split('/').some(part => !part || /^\.{1,2}$/.test(part) || /[<>:"\\|?*\x00-\x1f]/.test(part) || /[. ]$/.test(part) || /^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i.test(part))) throw new Error('歷史路徑不合法');
        if (!(r.type === 'photo' ? /\.(?:jpg|jpeg|png|webp|gif|avif)$/i : /\.(?:mp4|gif)$/i).test(name)) throw new Error('歷史副檔名不合法');
        return name;
    }
    // 明確重下載單筆：略過歷史去重，仍共用全域佇列及進行中鎖定。
    async function redownloadHistory(r) {
        if (inFlight.has(r.key)) throw new Error('此媒體正在下載');
        const timing = {start:now(),firstDispatchMs:null,resolveMs:null,completeMs:null};
        perf.last = timing;
        inFlight.add(r.key);
        try {
            const name = originalPath(r), item = await resolveHistoryMedia(r);
            if (historyKey(item,outputGIF(item,settings(),name)) !== r.key) throw new Error('媒體識別碼不符');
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
            // download() 在第一個 await 前即呼叫 GM_download 或未知格式的 GET。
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
        setState(button, 'busy', '下載處理中');
        const timing = { start: now(), resolveMs: null, firstDispatchMs: null, fallbackMs: null, completeMs: null, items: 0, failures: 0, missing: 0 };
        perf.last = timing;
        const jobs = [], submitted = [], seen = new Set();
        let success = 0, failures = 0, skipped = 0, unrecorded = 0, cancelled = 0, gifError = "";
        const cfg = { ...settings(), mediaOutput: mode === 'default' ? null : mode };
        const positions = new Map();
        function submit(items, limit = Infinity) {
            let count = 0;
            for (const item of items) {
                if (count >= limit) break;
                const key = videoIdentity(item);
                if (!positions.has(key)) positions.set(key, positions.size);
                if (seen.has(key)) continue;
                seen.add(key); submitted.push(item); count++;
                const index = positions.get(key);
                const recordKey = historyKey(item,outputGIF(item,cfg));
                if (inFlight.has(recordKey) || (cfg.skip && getRecord(recordKey))) { skipped++; continue; }
                inFlight.add(recordKey);
                jobs.push(enqueue(async () => {
                    // 排隊期間其他分頁可能已完成同一媒體，再檢查一次。
                    if (cfg.skip && getRecord(recordKey)) return 'skipped';
                    return trackedDownload(info, item, index, cfg, recordKey);
                }, timing).then(result => {
                    if (result === 'skipped') skipped++;
                    else { success++; if (result === 'unrecorded') unrecorded++; }
                }, e => { if(e instanceof GIFCancelled) cancelled++; else { failures++; if(outputGIF(item,cfg))gifError=e?.message || "GIF 轉換失敗"; } }).finally(() => inFlight.delete(recordKey)));
            }
            return count;
        }
        try {
            // 優先用掃描快照；若 DOM 有待處理的變更，重新讀取以避免 SPA 重用舊資料。
            const prepared = snapshots.get(root);
            const fresh = prepared?.id === info.id && scanTimer === null ? prepared : { id: info.id, dom: domMedia(root, info), video: hasVideo(root) };
            snapshots.set(root, fresh);
            let local = resolveLocal(root, info, snapshots.get(root));
            timing.resolveMs = Math.round(now() - timing.start);
            submit(local.items);
            let missing = local.missing;
            if (missing) {
                const t = now();
                try {
                    const fallback = await fallbackMedia(info.id);
                    // 等待期間原生 API 可能已取得資料；仍以當前快取優先。
                    local = resolveLocal(root, info, fresh);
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
                            const combined = mergeMedia(previous.filter(m => m.type === 'photo'), fallback);
                            const unique = new Map();
                            for (const m of [...previous.filter(m => m.type !== 'photo' && m.url), ...combined.filter(m => m.type !== 'photo' && m.url)]) {
                                const key = videoIdentity(m);
                                if (!unique.has(key) || unique.get(key).quality < m.quality) unique.set(key, m);
                            }
                            cache.delete(info.id);
                            put(info.id, [...combined.filter(m => m.type === 'photo'), ...unique.values()]);
                        }
                    }
                } catch { /* 已開始的圖片/影片下載不受備援失敗影響。 */ }
                timing.fallbackMs = Math.round(now() - t);
            }
            await Promise.all(jobs);
            timing.items = submitted.length; timing.skipped = skipped; timing.unrecorded = unrecorded; timing.failures = failures; timing.missing = missing; timing.cancelled = cancelled;
            if (!submitted.length) throw new Error('找不到可下載的 MP4 或圖片，請開啟推文單頁再試');
            // 僅更換固定尺寸圖示；詳細計數放在浮動通知，不占操作列空間。
            const issues = failures + missing + unrecorded;
            const state = issues ? (success || skipped ? 'partial' : 'error') : success ? 'done' : cancelled ? 'idle' : 'skipped';
            const details = [success && `下載 ${success}`, skipped && `跳過 ${skipped}`, cancelled && `已取消 GIF 轉換 ${cancelled}`, failures && `失敗 ${failures}`, missing && `缺少 MP4 ${missing}`, unrecorded && `未寫入歷史 ${unrecorded}`, gifError].filter(Boolean).join(' · ');
            const label = state === 'idle' ? '已取消 GIF 轉換' : state === 'skipped' ? '已保存／正在下載，略過重複媒體' : state === 'partial' ? '部分媒體未完成或未記錄' : state === 'error' ? '下載失敗' : '下載完成';
            setState(button, state, `${label}：${details}`);
            toast(state === 'idle' ? details : state === 'skipped' ? `無需重複下載 · ${details}` : state === 'done' ? `✓ ${details}` : `⚠ ${details}`);
        } catch (error) {
            setState(button, 'error', '下載失敗'); toast(error.message || '下載失敗');
        } finally {
            timing.completeMs = Math.round(now() - timing.start);
            // 診斷僅記錄耗時，不包含推文 ID、網址或帳號。
            setTimeout(() => { button.disabled = false; setState(button, 'idle', '下載媒體'); }, 900);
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
        node.setAttribute('role','dialog');node.setAttribute('aria-label','媒體下載選項');
        node.addEventListener('click',e=>e.stopPropagation());
        // 混合推文同時保存圖片；格式選擇僅改變影片輸出，避免圖片漏下載。
        const mixed=domMedia(root,info).some(m=>m.type==='photo') || (cache.get(info.id)||[]).some(m=>m.type==='photo');
        const convertible=hasConvertible(root,info);
        const choices=convertible?[['mp4',mixed?'下載圖片及 MP4':'下載 MP4'],['gif',mixed?'下載圖片及轉存 GIF':'轉存 GIF']]:[['photo','下載圖片']];
        // 保留既有設定，但只決定選單優先順序，不隱藏另一格式或自行開始下載。
        if(convertible&&settings().gifFormat==='gif')choices.reverse();
        for(const [mode,label] of choices){
            const option=element('button',label,node);option.type='button';option.dataset.xmdDownloadOption=mode;
            option.onclick=()=>{closeDownloadMenu(true);void handleDownload(root,info,button,mode);};
        }
        const separator=element('div',null,node);separator.dataset.xmdMenuDivider='';separator.setAttribute('role','separator');
        for(const [mode,label,action] of [['settings','設定',showSettings],['history','下載歷史',showHistory]]){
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
        svg.append(path); button.append(svg); setState(button, 'idle', '下載媒體');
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
        const close = element('button', '關閉', top); close.onclick = () => d.close();
        d.addEventListener('close', () => {attachGIFProgress();d.remove();});
        d.showModal(); attachGIFProgress(); return d;
    }
    function showSettings() {
        const d = panel('X Media Downloader · 設定'), cfg = settings();
        function field(label, value, id) {
            const l = element('label', label, d), input = element('input', null, l);
            input.value = value; input.dataset.xmdField = id; input.maxLength = 150; return input;
        }
        const file = field('檔名模板（自動附副檔名）',cfg.file,'file');
        const folder = field('資料夾模板（留空即直接存入下載目錄）',cfg.folder,'folder');
        // 可展開的命名字典，兩種模板共用；點擊變數會插入選定欄位的游標位置。
        const guide = element('details',null,d); guide.dataset.xmdGuide='';
        element('summary','命名變數與使用說明',guide);
        element('p','選擇插入目標，再點擊變數；兩種模板皆適用。',guide);
        const controls=element('div',null,guide); controls.dataset.xmdTargets='';
        let target=file;
        const targetButtons=[file,folder].map((input,i)=>{
            const b=element('button',i?'插入資料夾':'插入檔名',controls); b.type='button';
            b.onclick=()=>choose(input); return b;
        });
        function choose(input){target=input;targetButtons.forEach((b,i)=>b.setAttribute('aria-pressed',String([file,folder][i]===input)));}
        file.addEventListener('focus',()=>choose(file)); folder.addEventListener('focus',()=>choose(folder)); choose(file);
        const vars=[['user','作者帳號','alice'],['tweet_id','推文 ID','123456789'],['type','媒體類型','photo / video / gif'],['index','媒體序號（從 01 起）','01'],['media_id','媒體識別碼','ABC'],['date','本機下載日期','2026-12-07'],['year','下載年份','2026'],['month','下載月份','12'],['day','下載日','07']];
        const table=element('table',null,guide); table.dataset.xmdVariables='';
        const head=element('thead',null,table), hr=element('tr',null,head);
        for(const title of ['變數（點擊插入）','用途','範例'])element('th',title,hr);
        const body=element('tbody',null,table);
        for(const [key,desc,example] of vars){
            const row=element('tr',null,body), cell=element('td',null,row), b=element('button',`{${key}}`,cell); b.type='button';b.dataset.xmdToken=key;
            element('td',desc,row);element('td',example,row);
            b.onclick=()=>{const start=target.selectionStart??target.value.length,end=target.selectionEnd??start,token=`{${key}}`;if(target.value.length-(end-start)+token.length>target.maxLength)return;target.setRangeText(token,start,end,'end');target.focus();refresh();};
        }
        element('p','檔名範例：{user}_{tweet_id}_{index}；資料夾範例：X/{user}/{type}。日期是下載當日，不是發文日期；副檔名由程式附加。',guide);
        element('p','資料夾建議使用油猴 Browser API 下載模式；瀏覽器可能調整實際檔名。',d);
        const label = element('label',null,d), skip = element('input',null,label); skip.type='checkbox'; skip.checked=cfg.skip; skip.dataset.xmdField='skip'; label.append(' 自動跳過已有成功紀錄的媒體');
        const gifLabel=element('label','影片下載選單優先格式',d), gifFormat=element('select',null,gifLabel);gifFormat.dataset.xmdField='gifFormat';
        for(const [value,text] of [['mp4','MP4（快速、原始影片）'],['gif','GIF（本機轉換）']]){const opt=element('option',text,gifFormat);opt.value=value;}
        gifFormat.value=cfg.gifFormat==='gif'?'gif':'mp4';
        element('p','決定影片下載選單的第一個選項；每次仍可自由選擇 MP4 或 GIF。',d);
        const warnLabel=element('label',null,d), gifWarn=element('input',null,warnLabel);gifWarn.type='checkbox';gifWarn.checked=cfg.gifWarn!==false;gifWarn.dataset.xmdField='gifWarn';warnLabel.append(' 顯示 GIF 轉換警告（大檔案或長影片）');
        element('p','關閉警告後直接轉換；進度仍會顯示，並可在儲存前取消。',d);
        element('p','GIF 轉換：不限制來源大小、影片長度、輸出大小或總轉換時間；輸出長邊 480 px、10 FPS、256 色，無聲音。啟用警告時，來源達 10 MiB 或 10 秒會先詢問是否繼續；GIF 可能較大、畫質下降、轉換耗時，過大的檔案可能耗盡記憶體。需要支援 Blob 下載的 Tampermonkey。一般 MP4 下載不受影響。',d);
        const preview = element('p',null,d); preview.dataset.xmdPreview=''; preview.setAttribute('role','status');
        const values = () => ({file:file.value,folder:folder.value,skip:skip.checked,gifFormat:gifFormat.value,gifWarn:gifWarn.checked});
        function refresh() { try { const c=values();validateTemplates(c);preview.textContent='預覽：'+filename({user:'example',id:'123456789'},{type:'photo',key:'photo:ABC',ext:'jpg'},0,'jpg',c); } catch(e) { preview.textContent=e.message; } }
        file.oninput=folder.oninput=refresh; refresh();
        const save=element('button','儲存設定',d); save.dataset.xmdSave=''; save.onclick=()=>{try {const c=values();validateTemplates(c);GM_setValue(SETTINGS,c);d.close();toast('設定已儲存');}catch(e){preview.textContent=e.message;}};
        const reset=element('button','恢復預設',d); reset.onclick=()=>{file.value=defaults.file;folder.value=defaults.folder;skip.checked=defaults.skip;gifFormat.value=defaults.gifFormat;gifWarn.checked=defaults.gifWarn;refresh();};
    }
    // 固定尺寸、延遲載入的縮圖；錯誤時顯示替代文字而非破圖。
    function historyPreview(row, r) {
        const frame=element('div',null,row); frame.dataset.xmdThumbnail='';
        const fallback=element('span',r.type==='photo'?'圖片':r.type==='gif'?'GIF':'影片',frame);
        fallback.dataset.xmdThumbnailFallback='';
        const badge=element('span',r.type==='photo'?'':r.type==='gif'||r.ext==='gif'?'GIF':'▶',frame);badge.dataset.xmdThumbnailBadge='';
        const url=historyThumbnail(r);
        if (url) {
            const img=element('img',null,frame);img.alt='媒體縮圖';img.loading='lazy';img.decoding='async';img.referrerPolicy='no-referrer';
            img.addEventListener('load',()=>{fallback.hidden=true;frame.dataset.xmdThumbnailState='ready';},{once:true});
            img.addEventListener('error',()=>{img.remove();fallback.hidden=false;fallback.textContent='縮圖無法載入';frame.dataset.xmdThumbnailState='error';},{once:true});
            frame.dataset.xmdThumbnailState='loading';img.src=url;
        } else {fallback.textContent='無可用縮圖';frame.dataset.xmdThumbnailState='missing';}
        return frame;
    }
    function showHistory() {
        const d=panel('X Media Downloader · 下載歷史');
        element('p','記錄油猴回報成功的下載；顯示的是請求的檔名／路徑，無法確認檔案目前仍存在。重新下載使用原請求路徑；移除紀錄會解除重複偵測，不會刪除本機檔案。縮圖來自 X CDN，可能因原媒體失效而無法顯示。',d);
        const search=element('input',null,d);search.placeholder='搜尋帳號、檔名、推文 ID';search.dataset.xmdSearch='';search.setAttribute('aria-label','搜尋歷史');
        const filter=element('select',null,d); for(const [value,label] of [['','全部類型'],['photo','圖片'],['video','影片'],['gif','GIF']]){const opt=element('option',label,filter);opt.value=value;}
        const summary=element('p',null,d), notice=element('p',null,d), results=element('div',null,d);results.dataset.xmdRecords='';
        notice.dataset.xmdHistoryStatus='';notice.setAttribute('role','status');
        const pending=new Set(), previewPending=new Set();
        const nav=element('div',null,d), prev=element('button','上一頁',nav), next=element('button','下一頁',nav), refresh=element('button','重新整理',nav);
        const clear=element('button','清除全部紀錄',d);clear.dataset.xmdClear='';
        let entries=records(), pageIndex=0; const pageSize=30;
        function render(){
            const q=search.value.trim().toLowerCase(), rows=entries.filter(r=>(!filter.value||r.type===filter.value)&&[r.user,r.name,r.tweetId,r.mediaId].some(v=>String(v).toLowerCase().includes(q)));
            const pages=Math.max(1,Math.ceil(rows.length/pageSize));pageIndex=Math.min(pageIndex,pages-1);results.replaceChildren();
            summary.textContent=`共 ${entries.length} 筆；符合 ${rows.length} 筆｜第 ${pageIndex+1}/${pages} 頁`;clear.disabled=pending.size>0;prev.disabled=pageIndex===0;next.disabled=pageIndex+1>=pages;
            if(!rows.length) element('p','沒有符合的下載紀錄',results);
            for(const r of rows.slice(pageIndex*pageSize,(pageIndex+1)*pageSize)){
                const row=element('section',null,results);row.dataset.xmdRecord='';
                const frame=historyPreview(row,r);
                const details=element('div',null,row);details.dataset.xmdRecordDetails='';element('strong',r.name,details);
                element('p',`@${r.user} · ${{photo:'圖片',video:'影片',gif:'GIF'}[r.type] || r.type} · ${new Date(r.savedAt).toLocaleString()}`,details);
                if(/^\d+$/.test(r.tweetId)){const a=element('a','開啟原推文',details);a.href='https://x.com/i/web/status/'+r.tweetId;a.target='_blank';a.rel='noopener noreferrer';}
                const actions=element('div',null,details);actions.dataset.xmdHistoryActions='';
                // 舊影片缺少封面時，讓使用者主動查找；不對每筆歷史自動呼叫公開 API。
                if(frame.dataset.xmdThumbnailState==='missing' && ['video','gif'].includes(r.type)){
                    const get=element('button',previewPending.has(r.key)?'取得中…':'取得封面',actions);get.dataset.xmdGetThumbnail='';get.disabled=previewPending.has(r.key);
                    get.onclick=async()=>{
                        if(previewPending.has(r.key))return;
                        previewPending.add(r.key);get.disabled=true;get.textContent='取得中…';
                        try {
                            const items=await fallbackMedia(r.tweetId);
                            const match=items.find(m=>m.type!=='photo'&&m.url&&videoIdentity(m)===r.mediaId&&thumbnailURL(m.poster));
                            const current=getRecord(r.key);
                            if(!match||!current||current.mediaId!==r.mediaId)throw new Error('找不到相符封面');
                            GM_setValue(r.key,{...current,thumbnail:thumbnailURL(match.poster)});
                            notice.textContent='已取得封面';
                        }catch(e){notice.textContent='無法取得封面，請開啟原推文後再試';}
                        finally{previewPending.delete(r.key);entries=records();if(d.isConnected&&d.open)render();}
                    };
                }
                const again=element('button','重新下載',actions);again.dataset.xmdRedownload='';
                const del=element('button','移除紀錄',actions);del.dataset.xmdRemove='';
                if(['gif','video'].includes(r.type) && /\.mp4$/i.test(r.name)) {
                    const convert=element('button','轉存 GIF',actions);convert.dataset.xmdConvertGif='';convert.title='本機轉換：GIF 可能更大、無聲音、畫質下降；不設固定大小及時長上限。啟用警告時，大檔或長影片會先詢問。';
                    const key=HISTORY+encodeURIComponent(r.mediaId)+'.gif';
                    convert.disabled=pending.has(r.key)||inFlight.has(key);
                    convert.onclick=async()=>{
                        if(inFlight.has(key)||pending.has(r.key))return;
                        if(getRecord(key)&&settings().skip){notice.textContent='已保存 GIF；請在 GIF 紀錄按重新下載';return;}
                        pending.add(r.key);inFlight.add(key);notice.textContent='正在轉存 GIF…';render();
                        const timing={start:now(),firstDispatchMs:null};
                        try{
                            const name=originalPath(r).replace(/\.mp4$/i,'.gif'),item=await resolveHistoryMedia(r);
                            if(historyKey(item,true)!==key)throw new Error('媒體識別碼不符');
                            const result=await enqueue(()=>trackedDownload({user:r.user,id:r.tweetId},item,0,settings(),key,name),timing);
                            notice.textContent=result==='saved'?'GIF 轉存完成':'GIF 已下載，但未能更新歷史紀錄';
                        }catch(e){notice.textContent=e instanceof GIFCancelled?'已取消 GIF 轉換，原 MP4 紀錄保留':'GIF 轉存失敗：'+(e.message||'未知錯誤');}
                        finally{pending.delete(r.key);inFlight.delete(key);entries=records();if(d.isConnected&&d.open)render();else toast(notice.textContent);}
                    };
                }
                again.disabled=del.disabled=pending.has(r.key);
                if(pending.has(r.key)) again.textContent='下載中…';
                again.onclick=async()=>{
                    if(pending.has(r.key)||inFlight.has(r.key)){notice.textContent='此媒體正在下載';return;}
                    pending.add(r.key);notice.textContent='正在重新下載：'+r.name;render();
                    try {
                        const result=await redownloadHistory(r);
                        notice.textContent=result==='saved'?'重新下載完成：'+r.name:'下載完成，但未能更新歷史紀錄';
                        if(!d.isConnected||!d.open) toast(notice.textContent);
                    } catch(e){notice.textContent=e instanceof GIFCancelled?'已取消 GIF 轉換，原紀錄保留':'重新下載失敗：'+(e.message||'未知錯誤');if(!d.isConnected||!d.open)toast(notice.textContent);}
                    finally{pending.delete(r.key);entries=records();if(d.isConnected&&d.open)render();}
                };
                del.onclick=()=>{if(inFlight.has(r.key)){notice.textContent='此媒體正在下載，請完成後再移除';return;}GM_deleteValue(r.key);notice.textContent='已移除紀錄，可再次下載此媒體；本機檔案未刪除';entries=records();render();};
            }
        }
        search.oninput=filter.onchange=()=>{pageIndex=0;render();};prev.onclick=()=>{pageIndex--;render();};next.onclick=()=>{pageIndex++;render();};refresh.onclick=()=>{entries=records();render();};
        clear.onclick=()=>{if(inFlight.size){notice.textContent='有媒體正在下載，請完成後再清除紀錄';return;}if(confirm('清除所有下載歷史？之後媒體可重新下載，磁碟檔案不會刪除。')){for(const r of records())GM_deleteValue(r.key);entries=records();render();}};render();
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
            [data-xmd-gif-progress]{position:fixed;right:16px;bottom:80px;width:min(310px,calc(100vw - 32px));padding:12px 14px;box-sizing:border-box;background:#202832;color:#fff;border:1px solid #71767b;border-radius:14px;box-shadow:0 3px 16px #0005;font:13px/1.5 system-ui,sans-serif;z-index:2147483647;pointer-events:auto;text-align:left}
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
        GM_registerMenuCommand('X Media Downloader：設定', showSettings);
        GM_registerMenuCommand('X Media Downloader：下載歷史', showHistory);
        GM_registerMenuCommand('X Media Downloader：診斷資訊', () => {
        const counts = { ...stats, cachedPosts: cache.size, oldDOM: document.querySelectorAll('[data-testid="tweet"]').length, newDOM: document.querySelectorAll('[data-navigation-stop] > article').length, buttons: document.querySelectorAll('[data-xmd-button]').length };
        // 只顯示計數，不包含推文、媒體網址或登入資料。
        const { start, ...last } = perf.last || {};
        const metrics = { ...counts, nativeButtons: document.querySelectorAll('[data-xmd-placement="native"]').length, queued: queue.length, active: perf.active, peak: perf.peak, ...last };
        alert('X Media Downloader 1.2.9\n' + Object.entries(metrics).map(([k, v]) => `${k}: ${v ?? 'N/A'}`).join('\n'));
    });
    }
})();
