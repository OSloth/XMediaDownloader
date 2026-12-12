"""離線 Chromium 回歸測試；模擬 X 與油猴 API。"""
from pathlib import Path
import os, unittest
from playwright.sync_api import sync_playwright
SCRIPT=Path(__file__).resolve().parents[1]/'XMediaDownloader.user.js'
STUB='''window.calls=[];window.requests=[];window.active=0;window.peak=0;window.delay=250;window.fallbackDelay=500;window.payload=null;
window.GM_download=o=>{calls.push({url:o.url,name:o.name,time:performance.now()});active++;peak=Math.max(peak,active);setTimeout(()=>{active--;if(window.failDownload)o.onerror({error:"test"});else o.onload()},delay)};
window.GM_xmlhttpRequest=o=>{requests.push({url:o.url,time:performance.now(),timeout:o.timeout});setTimeout(()=>{if(payload)o.onload({status:200,response:payload});else o.onerror()},fallbackDelay)};
window.store={};window.menus={};window.GM_getValue=(k,d)=>Object.hasOwn(store,k)?structuredClone(store[k]):d;window.GM_setValue=(k,v)=>{store[k]=structuredClone(v)};window.GM_listValues=()=>Object.keys(store);window.GM_deleteValue=k=>delete store[k];window.GM_registerMenuCommand=(name,fn)=>{menus[name]=fn;window.diagnostics=fn};window.alert=s=>window.diag=s;window.unsafeWindow=window;'''
def tweet(id='123',photos=1,video=False,direct=False,nested=False,row=True,legacy=False):
    imgs=''.join(f'<a href="https://x.com/alice/status/{id}/photo/{i+1}"><img src="https://pbs.twimg.com/media/P{id}_{i}?format=png&name=small"></a>' for i in range(photos))
    src='src="https://video.twimg.com/ext_tw_video/777/pu/vid/640x360/a.mp4"' if direct else ''
    v=f'<div data-testid="videoPlayer"><video {src}></video></div>' if video else ''
    def act(t): return f'<div><button data-testid="{t}"><svg style="color:rgb(113,118,123)"></svg></button></div>'
    right=act('bookmark')+act('share'); right=f'<div style="display:flex">{right}</div>' if nested else right
    actions=''.join(act(t) for t in ['reply','retweet','like'])+right
    bar=f'<div role="group" style="display:flex;align-items:center;justify-content:space-between">{actions}</div>' if row else ''
    return f'<article {"data-testid=tweet" if legacy else ""}><a href="https://x.com/alice/status/{id}"><time>now</time></a>{imgs}{v}{bar}</article>'
def vid(mid='777',url=True):
    return {'id_str':mid,'type':'video','video_info':{'variants':[{'url':f'https://video.twimg.com/ext_tw_video/{mid}/pu/vid/640x360/a.mp4','bitrate':100},{'url':f'https://video.twimg.com/ext_tw_video/{mid}/pu/vid/1280x720/b.mp4','bitrate':900}] if url else []}}
class Browser(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.p=sync_playwright().start();cls.browser=cls.p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,args=['--no-sandbox'])
    @classmethod
    def tearDownClass(cls):cls.browser.close();cls.p.stop()
    def setUp(self):
        self.open_locale()
    def open_locale(self, locale="zh-TW", saved=None):
        self.page=self.browser.new_page(locale=locale);self.errors=[];self.page.on('pageerror',lambda e:self.errors.append(str(e)));self.page.set_default_timeout(5000)
        self.page.route('**/*',lambda r:r.fulfill(status=200,content_type='text/html',body='<html><body></body></html>') if r.request.is_navigation_request() else r.abort())
        self.page.evaluate(STUB)
        if saved is not None: self.page.evaluate("data=>Object.assign(store,data)",saved)
        self.page.add_script_tag(path=str(SCRIPT))
    def tearDown(self):self.assertEqual(self.errors,[]);self.page.close()
    def load(self,html):self.page.evaluate('(html)=>document.body.innerHTML=html',html);self.page.wait_for_selector('[data-xmd-button]')
    def ingest(self,items):self.page.evaluate('(data)=>JSON.parse(JSON.stringify(data))',{'rest_id':'123','media_entities2':items})
    def click(self, mode='default'):
        self.page.locator('[data-xmd-button]').first.click()
        menu=self.page.locator('[data-xmd-download-menu]')
        if menu.count():
            if mode=='default':menu.locator('button').first.click()
            else:menu.locator(f'[data-xmd-download-option={mode}]').click()
    def wait_calls(self,n):self.page.wait_for_function('(n)=>calls.length>=n',arg=n)
    def test_native_and_theme(self):
        self.load(tweet(nested=True));self.assertTrue(self.page.evaluate('''()=>{let b=document.querySelector('[data-xmd-button]');return !!(b.dataset.xmdPlacement==='native'&&b.previousElementSibling.querySelector('[data-testid=bookmark]')&&b.nextElementSibling.querySelector('[data-testid=share]'))}'''))
        self.page.evaluate('''()=>{document.querySelector('[data-testid=share] svg').style.color='rgb(83,100,113)';document.body.className='light'}''');self.page.wait_for_function('document.querySelector("[data-xmd-button]").style.color === "rgb(83, 100, 113)"')
    def test_photo_immediate_parallel(self):
        self.load(tweet(photos=4,legacy=True));self.page.evaluate('window.delay=800');self.click();self.wait_calls(3);self.assertEqual(self.page.evaluate('calls.length'),3);self.assertEqual(self.page.evaluate('requests.length'),0);self.assertEqual(self.page.evaluate('peak'),3);self.wait_calls(4);self.assertTrue(self.page.evaluate('calls.every(c=>c.url.includes("name=orig")&&c.name.endsWith(".png"))'));self.page.wait_for_function('active===0');self.page.evaluate('diagnostics()');self.assertIn('firstDispatchMs:',self.page.evaluate('diag'))
    def test_highest_mp4(self):
        self.load(tweet(photos=0,video=True));self.ingest([vid()]);self.click();self.wait_calls(1);self.assertIn('1280x720',self.page.evaluate('calls[0].url'));self.assertEqual(self.page.evaluate('requests.length'),0)
    def test_dom_mp4(self):
        self.load(tweet(photos=0,video=True,direct=True));self.click();self.wait_calls(1);self.assertEqual(self.page.evaluate('requests.length'),0)
    def test_photo_not_blocked(self):
        self.load(tweet(video=True));self.page.evaluate('window.fallbackDelay=1000');self.page.evaluate('(m)=>window.payload={id_str:"123",mediaDetails:[m]}',vid());self.click();self.wait_calls(1);self.assertIn('/media/',self.page.evaluate('calls[0].url'));self.assertEqual(self.page.evaluate('calls.length'),1);self.wait_calls(2);self.assertIn('1280x720',self.page.evaluate('calls[1].url'));self.assertEqual(self.page.evaluate('requests[0].timeout'),5000)
    def test_fallback_failure(self):
        self.load(tweet(video=True));self.click();self.wait_calls(1);self.page.wait_for_function('document.querySelector("[data-xmd-button]").dataset.xmdState === "partial"');self.assertEqual(self.page.evaluate('calls.length'),1)
    def test_dynamic_reuse_late_row(self):
        self.load(tweet(row=False));self.assertEqual(self.page.locator('[data-xmd-button]').get_attribute('data-xmd-placement'),'fallback');self.page.evaluate('(html)=>{const a=document.querySelector("article");const tmp=document.createElement("div");tmp.innerHTML=html;a.append(tmp.querySelector("[role=group]"))}',tweet());self.page.wait_for_function('document.querySelector("[data-xmd-button]").dataset.xmdPlacement === "native"');self.page.evaluate('''()=>{const a=document.querySelector('article');for(const link of a.querySelectorAll('a'))link.href=link.href.replace('/123','/456');a.querySelector('img').src='https://pbs.twimg.com/media/NEW?format=jpg&name=small'}''');self.page.wait_for_function('document.querySelector("[data-xmd-button]").dataset.xmdId === "456"');self.click();self.wait_calls(1);self.assertIn('alice_456',self.page.evaluate('calls[0].name'));self.assertEqual(self.page.locator('[data-xmd-button]').count(),1)
    def test_gif(self):
        self.load(tweet(photos=0,video=True));g=vid();g['type']='animated_gif';self.ingest([g]);self.click();self.wait_calls(1);self.assertIn('_gif_',self.page.evaluate('calls[0].name'))
    def test_partial_no_duplicate(self):
        self.load(tweet(photos=0,video=True));self.ingest([vid(),vid('888',False)]);self.page.evaluate('(m)=>window.payload={id_str:"123",mediaDetails:m}',[vid(),vid('888')]);self.click();self.wait_calls(2);self.assertEqual(self.page.evaluate('calls.length'),2);self.assertIn('/888/',self.page.evaluate('calls[1].url'))
    def test_global_concurrency(self):
        self.load(tweet('123',3)+tweet('456',3));self.page.wait_for_function('document.querySelectorAll("[data-xmd-button]").length===2');self.page.evaluate('window.delay=800');self.click();self.page.locator('[data-xmd-button]').last.click();self.page.locator('[data-xmd-download-option=photo]').click();self.wait_calls(6);self.assertEqual(self.page.evaluate('peak'),3)
    def test_settings_and_history(self):
        self.load(tweet());self.page.evaluate('menus["X Media Downloader：設定"]()')
        self.page.locator('[data-xmd-field=file]').fill('{tweet_id}-{index}')
        self.page.locator('[data-xmd-field=folder]').fill('X/{user}/{type}')
        self.page.locator('[data-xmd-save]').click();self.click();self.wait_calls(1)
        self.assertEqual(self.page.evaluate('calls[0].name'),'X/alice/photo/123-01.png')
        self.page.wait_for_function('Object.keys(store).some(k=>k.startsWith("xmd.history"))')
        self.page.evaluate('menus["X Media Downloader：下載歷史"]()');self.assertIn('X/alice/photo/123-01.png',self.page.locator('[data-xmd-record]').inner_text())
        self.page.locator('[data-xmd-search]').fill('no-match');self.assertEqual(self.page.locator('[data-xmd-record]').count(),0)
        self.page.locator('[data-xmd-search]').fill('alice');self.assertEqual(self.page.locator('[data-xmd-record]').count(),1)
    def test_repeat_then_remove_record(self):
        self.load(tweet());self.click();self.wait_calls(1);self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled');self.click();self.wait_calls(2);self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled')
        self.assertEqual(self.page.evaluate('Object.keys(store).filter(k=>k.startsWith("xmd.history")).length'),1)
        self.page.evaluate('menus["X Media Downloader：下載歷史"]()');self.page.get_by_text('移除紀錄',exact=True).click();self.page.get_by_text('關閉',exact=True).click();self.click();self.wait_calls(3)
    def test_failure_not_recorded(self):
        self.load(tweet());self.page.evaluate('window.failDownload=true');self.click();self.wait_calls(1);self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled');self.assertEqual(self.page.evaluate('Object.keys(store).length'),0);self.page.evaluate('window.failDownload=false');self.click();self.wait_calls(2);self.page.wait_for_function('Object.keys(store).length===1')
    def test_invalid_folder(self):
        self.load(tweet());self.page.evaluate('menus["X Media Downloader：設定"]()');self.page.locator('[data-xmd-field=folder]').fill('../outside');self.page.locator('[data-xmd-save]').click();self.assertIn('相對路徑',self.page.locator('[data-xmd-preview]').inner_text());self.assertEqual(self.page.evaluate('Object.keys(store).length'),0)
    def test_same_media_across_posts_inflight(self):
        self.load(tweet('123')+tweet('456').replace('P456_0','P123_0'));self.page.wait_for_function('document.querySelectorAll("[data-xmd-button]").length===2');self.page.evaluate('window.delay=800');self.click();self.page.locator('[data-xmd-button]').last.click();self.page.locator('[data-xmd-download-option=photo]').click();self.page.wait_for_function('!Array.from(document.querySelectorAll("[data-xmd-button]")).some(b=>b.disabled)');self.assertEqual(self.page.evaluate('calls.length'),1)
    def test_legacy_skip_true_ignored(self):
        self.load(tweet());self.page.evaluate('store["xmd.settings.v1"]={skip:true}');self.click();self.wait_calls(1);self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled');self.click();self.wait_calls(2)
    def test_variable_guide_insert(self):
        self.load(tweet());self.page.evaluate('menus["X Media Downloader：設定"]()')
        self.page.locator('[data-xmd-guide] summary').click();self.assertEqual(self.page.locator('[data-xmd-token]').count(),9)
        f=self.page.locator('[data-xmd-field=file]');f.fill('a_b');f.evaluate('(e)=>e.setSelectionRange(1,2)')
        self.page.locator('[data-xmd-token=user]').click();self.assertEqual(f.input_value(),'a{user}b')
        self.page.get_by_role('button',name='插入資料夾').click();self.page.locator('[data-xmd-token=type]').click()
        self.assertEqual(self.page.locator('[data-xmd-field=folder]').input_value(),'{type}');self.assertIn('photo/aexampleb.jpg',self.page.locator('[data-xmd-preview]').inner_text())
    def test_result_icon_and_overlay(self):
        self.load(tweet(photos=2));b=self.page.locator('[data-xmd-button]');geometry=lambda: b.evaluate('(e)=>{const b=e.getBoundingClientRect(),r=e.closest("[role=group]").getBoundingClientRect();return [b.width,b.height,b.x-r.x,b.y-r.y,r.width,r.height]}');before=geometry();self.click();self.wait_calls(2)
        self.page.wait_for_function('document.querySelector("[data-xmd-button]").dataset.xmdState === "done"');self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled')
        self.page.evaluate('delete store[Object.keys(store).filter(k=>k.startsWith("xmd.history"))[0]]');self.click();self.wait_calls(4)
        self.page.wait_for_function('document.querySelector("[data-xmd-toast]").textContent.includes("下載 2") && !document.querySelector("[data-xmd-button]").disabled');self.assertEqual(geometry(),before)
        self.assertEqual(self.page.locator('[data-xmd-toast]').evaluate('(e)=>getComputedStyle(e).position'),'fixed');self.assertEqual(b.inner_text(),'')
        self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled');self.click();self.wait_calls(6);self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled');self.assertEqual(geometry(),before)
    def test_history_redownload_and_remove(self):
        self.load(tweet());self.click();self.wait_calls(1);self.page.wait_for_function('Object.keys(store).some(k=>k.startsWith("xmd.history"))')
        self.page.evaluate('menus["X Media Downloader：下載歷史"]()');self.page.locator('[data-xmd-redownload]').click();self.wait_calls(2)
        self.page.wait_for_function('document.querySelector("[data-xmd-history-status]").textContent.includes("重新下載完成")')
        self.assertEqual(self.page.evaluate('calls[0].name'),self.page.evaluate('calls[1].name'));self.assertEqual(self.page.locator('[data-xmd-record]').count(),1)
        self.page.locator('[data-xmd-remove]').click();self.assertEqual(self.page.locator('[data-xmd-record]').count(),0);self.assertEqual(self.page.evaluate('calls.length'),2)
    def test_history_legacy_photo_failure_retains_record(self):
        self.load(tweet());self.page.evaluate('store["xmd.history.v1.photo%3AP123_0"]={user:"alice",tweetId:"123",type:"photo",name:"old/photo.png",savedAt:"2026-01-01T00:00:00.000Z",mediaId:"photo:P123_0"};window.failDownload=true;menus["X Media Downloader：下載歷史"]()')
        self.page.locator('[data-xmd-redownload]').click();self.wait_calls(1);self.page.wait_for_function('document.querySelector("[data-xmd-history-status]").textContent.includes("重新下載失敗")')
        self.assertEqual(self.page.evaluate('Object.values(store)[0].savedAt'),'2026-01-01T00:00:00.000Z');self.assertEqual(self.page.evaluate('calls[0].name'),'old/photo.png');self.assertIn('format=png',self.page.evaluate('calls[0].url'))
        self.page.evaluate('window.failDownload=false');self.page.locator('[data-xmd-redownload]').click();self.wait_calls(2);self.page.wait_for_function('document.querySelector("[data-xmd-history-status]").textContent.includes("重新下載完成")')
    def test_history_legacy_video_exact_match(self):
        self.load(tweet(photos=0,video=True));self.page.evaluate('store["xmd.history.v1.video%3A777"]={user:"alice",tweetId:"123",type:"video",name:"old.mp4",savedAt:"2026-01-01T00:00:00.000Z",mediaId:"video:777"};menus["X Media Downloader：下載歷史"]()')
        self.page.evaluate('(items)=>window.payload={id_str:"123",mediaDetails:items}',[vid('888'),vid()]);self.page.locator('[data-xmd-redownload]').click();self.wait_calls(1);self.assertIn('/777/pu/vid/1280x720/',self.page.evaluate('calls[0].url'));self.assertEqual(self.page.evaluate('requests.length'),1)
    def test_history_legacy_video_wrong_media(self):
        self.load(tweet(photos=0,video=True));self.page.evaluate('store["xmd.history.v1.video%3A777"]={user:"alice",tweetId:"123",type:"video",name:"old.mp4",savedAt:"2026-01-01T00:00:00.000Z",mediaId:"video:777"};menus["X Media Downloader：下載歷史"]()')
        self.page.evaluate('(m)=>window.payload={id_str:"123",mediaDetails:[m]}',vid('888'));self.page.locator('[data-xmd-redownload]').click();self.page.wait_for_function('document.querySelector("[data-xmd-history-status]").textContent.includes("重新下載失敗")');self.assertEqual(self.page.evaluate('calls.length'),0);self.assertEqual(self.page.locator('[data-xmd-record]').count(),1)
    def test_history_photo_thumbnail_and_legacy(self):
        self.load(tweet());self.click();self.wait_calls(1)
        self.page.wait_for_function('Object.keys(store).some(k=>k.startsWith("xmd.history"))')
        self.assertIn('name=small',self.page.evaluate('Object.values(store)[0].thumbnail'))
        self.page.evaluate('delete Object.values(store)[0].thumbnail')
        self.page.route('https://pbs.twimg.com/**',lambda r:r.fulfill(status=200,content_type='image/svg+xml',body='<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"/>'))
        self.page.evaluate('menus["X Media Downloader：下載歷史"]()')
        img=self.page.locator('[data-xmd-thumbnail] img');self.assertIn('/media/P123_0',img.get_attribute('src'));self.assertIn('name=small',img.get_attribute('src'));self.assertEqual(img.get_attribute('loading'),'lazy');self.assertEqual(img.get_attribute('referrerpolicy'),'no-referrer')
        self.page.wait_for_function('document.querySelector("[data-xmd-thumbnail]").dataset.xmdThumbnailState === "ready"')
        self.assertEqual(self.page.evaluate('requests.length'),0)
    def test_history_video_and_gif_poster(self):
        self.load(tweet(photos=0,video=True));v=vid();v['media_url_https']='https://pbs.twimg.com/ext_tw_video_thumb/777/pu/img/cover.jpg';g=vid('888');g['type']='animated_gif';g['media_url_https']='https://pbs.twimg.com/tweet_video_thumb/gifcover.jpg';self.ingest([v,g]);self.click();self.wait_calls(2)
        self.page.wait_for_function('Object.keys(store).length===2');self.assertTrue(self.page.evaluate('Object.values(store).every(r=>r.thumbnail.startsWith("https://pbs.twimg.com/")&&r.thumbnail.includes("name=small"))'))
        self.page.route('https://pbs.twimg.com/**',lambda r:r.fulfill(status=200,content_type='image/svg+xml',body='<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"/>'))
        self.page.evaluate('menus["X Media Downloader：下載歷史"]()');self.assertEqual(self.page.locator('[data-xmd-thumbnail] img').count(),2);self.assertCountEqual(self.page.locator('[data-xmd-thumbnail-badge]').all_text_contents(),['▶','GIF']);self.assertEqual(self.page.locator('[data-xmd-record] video').count(),0)
    def test_history_legacy_video_preview_exact(self):
        self.load(tweet(photos=0,video=True));self.page.evaluate('store["xmd.history.v1.video%3A777"]={user:"alice",tweetId:"123",type:"video",name:"old.mp4",savedAt:"2026-01-01T00:00:00.000Z",mediaId:"video:777"};menus["X Media Downloader：下載歷史"]()')
        self.assertEqual(self.page.evaluate('requests.length'),0)
        wrong=vid('888');wrong['media_url_https']='https://pbs.twimg.com/ext_tw_video_thumb/888/pu/img/wrong.jpg';right=vid();right['media_url_https']='https://pbs.twimg.com/ext_tw_video_thumb/777/pu/img/right.jpg'
        self.page.evaluate('(m)=>window.payload={id_str:"123",mediaDetails:m}',[wrong]);self.page.locator('[data-xmd-get-thumbnail]').click();self.page.wait_for_function('document.querySelector("[data-xmd-history-status]").textContent.includes("無法取得封面")');self.assertFalse(self.page.evaluate('Object.values(store)[0].thumbnail'))
        self.page.evaluate('(m)=>window.payload={id_str:"123",mediaDetails:m}',[wrong,right]);self.page.locator('[data-xmd-get-thumbnail]').click();self.page.wait_for_function('document.querySelector("[data-xmd-history-status]").textContent.includes("已取得封面")');self.assertIn('/777/',self.page.evaluate('Object.values(store)[0].thumbnail'));self.assertEqual(self.page.evaluate('calls.length'),0)
    def test_history_thumbnail_failure_and_invalid_host(self):
        self.load(tweet());self.page.evaluate('store["xmd.history.v1.video%3A777"]={user:"alice",tweetId:"123",type:"video",name:"old.mp4",savedAt:"2026-01-01T00:00:00.000Z",mediaId:"video:777",thumbnail:"https://evil.example/cover.jpg"};store["xmd.history.v1.photo%3AP123_0"]={user:"alice",tweetId:"123",type:"photo",name:"old.png",savedAt:"2026-01-02T00:00:00.000Z",mediaId:"photo:P123_0"};menus["X Media Downloader：下載歷史"]()')
        self.page.wait_for_function('document.querySelector("[data-xmd-thumbnail]").dataset.xmdThumbnailState === "error"');self.assertEqual(self.page.locator('[data-xmd-thumbnail][data-xmd-thumbnail-state=missing]').count(),1);self.assertEqual(self.page.locator('[data-xmd-thumbnail] img').count(),0);self.assertEqual(self.page.locator('[data-xmd-record]').count(),2);self.assertEqual(self.page.evaluate('requests.length'),0)
    def install_mp4_fixture(self, padding=0, fixture="gif_sample.mp4"):
        import base64
        raw=base64.b64encode((SCRIPT.parent/'tests'/fixture).read_bytes()).decode()
        self.page.evaluate("""([raw,padding])=>{const data=Uint8Array.from(atob(raw),c=>c.charCodeAt(0));const free=new Uint8Array(padding);if(padding){new DataView(free.buffer).setUint32(0,padding);free.set([102,114,101,101],4)};const old=GM_xmlhttpRequest;GM_xmlhttpRequest=o=>{if(o.url.startsWith('https://video.twimg.com/')){requests.push({url:o.url});setTimeout(()=>o.onload({status:200,response:new Blob([data,free],{type:'video/mp4'})}),0)}else old(o)};const dl=GM_download;GM_download=o=>{if(o.url instanceof Blob){window.gifBlob=o.url;dl({...o,url:'local-blob'})}else dl(o)}}""",[raw,padding])
    def verify_gif(self):
        import base64, io
        from PIL import Image, ImageSequence
        raw=self.page.evaluate("async()=>{const a=new Uint8Array(await gifBlob.arrayBuffer());return btoa(String.fromCharCode(...a))}")
        im=Image.open(io.BytesIO(base64.b64decode(raw)))
        self.assertEqual(im.format,'GIF');self.assertEqual(im.size,(64,48));self.assertEqual(im.n_frames,25)
        self.assertEqual(im.info['loop'],0)
        frames=[f.convert('RGB').tobytes() for f in ImageSequence.Iterator(im)]
        self.assertGreater(len(set(frames)),1)
    def test_native_gif_conversion_and_format_history(self):
        self.load(tweet(photos=0,video=True));g=vid();g['type']='animated_gif';self.ingest([g]);self.install_mp4_fixture()
        self.click();self.wait_calls(1);self.page.wait_for_function('Object.keys(store).some(k=>k.startsWith("xmd.history"))');self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled')
        self.page.evaluate('menus["X Media Downloader：設定"]()');self.page.locator('[data-xmd-field=gifFormat]').select_option('gif');self.page.locator('[data-xmd-save]').click();self.click();self.wait_calls(2);self.verify_gif()
        self.page.wait_for_function('Object.keys(store).some(k=>k.endsWith(".gif"))');self.assertTrue(self.page.evaluate('calls[1].name.endsWith(".gif")'));self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled');self.click();self.wait_calls(3);self.verify_gif();self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled')
        self.page.evaluate('menus["X Media Downloader：下載歷史"]()');self.page.locator('[data-xmd-record]').filter(has_text='.gif').locator('[data-xmd-redownload]').click();self.wait_calls(4);self.verify_gif()
    def test_manual_video_to_gif_and_failure(self):
        self.load(tweet(photos=0,video=True));self.ingest([vid()]);self.click();self.wait_calls(1);self.page.wait_for_function('Object.keys(store).some(k=>k.startsWith("xmd.history"))');self.page.evaluate('menus["X Media Downloader：下載歷史"]()');self.page.locator('[data-xmd-convert-gif]').click();self.page.wait_for_function('document.querySelector("[data-xmd-history-status]").textContent.includes("轉存失敗")');self.assertEqual(self.page.locator('[data-xmd-record]').count(),1)
        self.install_mp4_fixture();self.page.locator('[data-xmd-convert-gif]').click();self.wait_calls(2);self.verify_gif();self.page.wait_for_function('document.querySelector("[data-xmd-history-status]").textContent.includes("轉存完成")');self.assertEqual(self.page.locator('[data-xmd-record]').count(),2)
    def test_large_gif_confirmation_cancel_and_retry(self):
        self.load(tweet(photos=0,video=True));self.ingest([vid()]);self.click();self.wait_calls(1);self.page.wait_for_function('Object.keys(store).some(k=>k.startsWith("xmd.history"))')
        self.install_mp4_fixture(10*1024*1024)
        messages=[]
        def handle(dialog):
            messages.append(dialog.message)
            if len(messages)==1:dialog.dismiss()
            else:dialog.accept()
        self.page.on('dialog',handle)
        self.page.evaluate('menus["X Media Downloader：下載歷史"]()');self.page.locator('[data-xmd-convert-gif]').click()
        self.page.wait_for_function('document.querySelector("[data-xmd-history-status]").textContent.includes("已取消 GIF")')
        self.assertEqual(self.page.evaluate('calls.length'),1);self.assertEqual(self.page.locator('[data-xmd-record]').count(),1)
        self.assertEqual(self.page.locator('[data-xmd-gif-progress]').count(),0);self.assertIn('10.0 MiB',messages[0]);self.assertIn('CPU',messages[0]);self.assertIn('不保留聲音',messages[0])
        self.page.locator('[data-xmd-convert-gif]').click();self.wait_calls(2);self.verify_gif();self.page.wait_for_function('document.querySelector("[data-xmd-history-status]").textContent.includes("轉存完成")');self.assertEqual(len(messages),2)
    def test_gif_large_input_user_choice(self):
        self.load(tweet(photos=0,video=True));self.ingest([vid()]);self.install_mp4_fixture(25*1024*1024)
        messages=[];self.page.on('dialog',lambda d:(messages.append(d.message),d.accept()))
        self.click('gif');self.wait_calls(1);self.verify_gif();self.assertIn('25.0 MiB',messages[0]);self.assertTrue(self.page.evaluate('calls[0].name.endsWith(".gif")'))
    def test_gif_long_duration_user_choice(self):
        self.load(tweet(photos=0,video=True));self.ingest([vid()]);self.install_mp4_fixture(fixture='gif_long_sample.mp4')
        messages=[];self.page.on('dialog',lambda d:(messages.append(d.message),d.accept()))
        self.click('gif');self.page.wait_for_function('calls.length===1',timeout=45000)
        self.assertIn('16.0 秒',messages[0]);self.assertTrue(self.page.evaluate('calls[0].name.endsWith(".gif")'))
        import base64,io
        from PIL import Image
        raw=self.page.evaluate("async()=>{const a=new Uint8Array(await gifBlob.arrayBuffer());let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s)}")
        self.assertEqual(Image.open(io.BytesIO(base64.b64decode(raw))).n_frames,400)
    def test_gif_warning_setting_persist_reset_and_bypass(self):
        self.load(tweet(photos=0,video=True));g=vid();g['type']='animated_gif';self.ingest([g]);self.install_mp4_fixture(10*1024*1024)
        self.page.evaluate('menus["X Media Downloader：設定"]()');warn=self.page.locator('[data-xmd-field=gifWarn]');self.assertTrue(warn.is_checked());warn.uncheck();self.page.locator('[data-xmd-field=gifFormat]').select_option('gif');self.page.locator('[data-xmd-save]').click()
        self.page.evaluate('menus["X Media Downloader：設定"]()');self.assertFalse(warn.is_checked());self.page.get_by_role('button',name='恢復預設').click();self.assertTrue(warn.is_checked());self.page.get_by_role('button',name='關閉').click()
        self.assertFalse(self.page.evaluate('store["xmd.settings.v1"].gifWarn'))
        messages=[];self.page.on('dialog',lambda d:(messages.append(d.message),d.dismiss()))
        self.click();self.wait_calls(1);self.verify_gif();self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled');self.assertEqual(messages,[]);self.assertEqual(self.page.locator('[data-xmd-gif-progress]').count(),0)
        # 關閉警告後超過舊上限的來源仍可轉換。
        self.install_mp4_fixture(25*1024*1024)
        self.click();self.wait_calls(2);self.verify_gif();self.assertEqual(messages,[])
    def test_download_menu_mixed_and_explicit_formats(self):
        self.load(tweet(video=True));self.ingest([vid()]);self.install_mp4_fixture()
        b=self.page.locator('[data-xmd-button]');before=b.evaluate('(e)=>[e.offsetWidth,e.offsetHeight]')
        b.click();menu=self.page.locator('[data-xmd-download-menu]');self.assertEqual(menu.locator('button').all_text_contents(),['下載圖片及 MP4','下載圖片及轉存 GIF','下載圖片及轉存 WebP','設定','下載歷史']);self.assertEqual(self.page.evaluate('calls.length'),0)
        self.assertEqual(b.evaluate('(e)=>[e.offsetWidth,e.offsetHeight]'),before);self.page.keyboard.press('Escape');self.assertEqual(menu.count(),0)
        self.click('gif');self.wait_calls(2);self.verify_gif();self.assertTrue(self.page.evaluate('calls.some(c=>c.name.endsWith(".gif"))&&calls.some(c=>c.name.endsWith(".png"))'));self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled')
        self.click('mp4');self.wait_calls(4);self.assertTrue(self.page.evaluate('calls.slice(2,4).some(c=>c.name.endsWith(".mp4"))'));self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled')
        self.click();self.wait_calls(6);self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled');self.assertEqual(self.page.evaluate('calls.length'),6)
    def test_cancel_gif_source_and_retry(self):
        self.load(tweet(photos=0,video=True));self.ingest([vid()]);self.page.evaluate("""()=>{window.aborted=false;GM_xmlhttpRequest=o=>{return {abort(){aborted=true;o.onabort()}}}}""")
        self.click('gif');self.page.locator('[data-xmd-gif-cancel]').click();self.page.wait_for_function('document.querySelector("[data-xmd-toast]")?.textContent.includes("已取消 GIF")');self.assertTrue(self.page.evaluate('aborted'));self.assertEqual(self.page.evaluate('calls.length'),0);self.assertEqual(self.page.locator('[data-xmd-gif-progress]').count(),0)
        self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled');self.click('mp4');self.wait_calls(1)
    def test_cancel_gif_during_encoding(self):
        self.load(tweet(photos=0,video=True));self.ingest([vid()]);self.install_mp4_fixture(fixture='gif_long_sample.mp4');self.page.evaluate('store["xmd.settings.v1"]={gifWarn:false}')
        self.page.evaluate("""()=>{const observer=new MutationObserver(()=>{const p=document.querySelector('[data-xmd-gif-progress]');if(p?.dataset.xmdGifStage==='encode'&&p.querySelector('progress').value>0){observer.disconnect();p.querySelector('[data-xmd-gif-cancel]').click()}});observer.observe(document.body,{subtree:true,childList:true,attributes:true})}""")
        self.click('gif');self.page.wait_for_function('document.querySelector("[data-xmd-toast]")?.textContent.includes("已取消 GIF")');self.assertEqual(self.page.evaluate('calls.length'),0);self.assertEqual(self.page.locator('[data-xmd-gif-progress]').count(),0);self.assertEqual(self.page.evaluate('Object.keys(store).filter(k=>k.startsWith("xmd.history")).length'),0)
    def test_gif_progress_actual_stages_and_modal(self):
        self.load(tweet(photos=0,video=True));self.ingest([vid()]);self.click();self.wait_calls(1);self.page.wait_for_function('Object.keys(store).some(k=>k.startsWith("xmd.history"))');self.install_mp4_fixture()
        self.page.evaluate("""()=>{window.stages=[];const old=GM_xmlhttpRequest;GM_xmlhttpRequest=o=>{if(!o.url.startsWith('https://video.twimg.com/'))return old(o);setTimeout(()=>o.onprogress({loaded:100,lengthComputable:false}),20);setTimeout(()=>o.onprogress({loaded:150,total:300,lengthComputable:true}),100);setTimeout(()=>old(o),300)};window.delay=500;new MutationObserver(()=>{const p=document.querySelector('[data-xmd-gif-progress]');if(p)stages.push([p.dataset.xmdGifStage,p.querySelector('progress').getAttribute('value'),p.querySelector('[data-xmd-gif-status]').textContent])}).observe(document.body,{subtree:true,childList:true,attributes:true,characterData:true});menus['X Media Downloader：下載歷史']()}""")
        self.page.locator('[data-xmd-convert-gif]').click();self.page.wait_for_function('document.querySelector("[data-xmd-gif-progress] progress")?.value===50')
        self.assertEqual(self.page.locator('[data-xmd-panel] [data-xmd-gif-progress]').count(),1);self.assertEqual(self.page.locator('[data-xmd-gif-progress]').evaluate('(e)=>getComputedStyle(e).position'),'fixed')
        self.page.mouse.click(1,1);self.page.wait_for_function('document.querySelector("[data-xmd-gif-progress]")?.parentNode===document.body');self.wait_calls(2);self.verify_gif();self.page.wait_for_function('!document.querySelector("[data-xmd-gif-progress]")');stages=self.page.evaluate('stages')
        self.assertTrue(any(a=='source' and b is None and 'MiB' in c for a,b,c in stages));self.assertTrue(any(a=='source' and b=='50' for a,b,c in stages));self.assertTrue(any(a=='encode' and b=='100' and '25 / 25' in c for a,b,c in stages));self.assertTrue(any(a=='save' and b is None for a,b,c in stages))
    def test_gif_progress_cleanup_on_failure(self):
        self.load(tweet(photos=0,video=True));g=vid();g['type']='animated_gif';self.ingest([g]);self.page.evaluate('store["xmd.settings.v1"]={gifFormat:"gif"}');self.click();self.page.wait_for_selector('[data-xmd-gif-progress]');self.page.wait_for_function('document.querySelector("[data-xmd-toast]")?.textContent.includes("無法取得 GIF")');self.assertEqual(self.page.locator('[data-xmd-gif-progress]').count(),0);self.assertEqual(self.page.evaluate('calls.length'),0)
    def test_gif_cross_realm_blob(self):
        self.load(tweet(photos=0,video=True));self.ingest([vid()]);self.install_mp4_fixture()
        self.page.evaluate("""()=>{const frame=document.createElement('iframe');document.body.append(frame);const other=frame.contentWindow;const old=GM_xmlhttpRequest;GM_xmlhttpRequest=o=>old({...o,onload:r=>{const b=new other.Blob([r.response],{type:'video/mp4'});window.crossRealm=!(b instanceof Blob);o.onload({...r,response:b})}})}""")
        self.click('gif');self.wait_calls(1);self.verify_gif();self.assertTrue(self.page.evaluate('crossRealm'))
    def test_gif_arraybuffer_compatibility(self):
        self.load(tweet(photos=0,video=True));self.ingest([vid()]);self.install_mp4_fixture()
        self.page.evaluate("""()=>{window.types=[];const old=GM_xmlhttpRequest;GM_xmlhttpRequest=o=>{types.push(o.responseType);if(o.responseType==='blob')return setTimeout(()=>o.onload({status:200,response:null}),0);return old({...o,onload:async r=>o.onload({...r,response:await r.response.arrayBuffer()})})}}""")
        self.click('gif');self.wait_calls(1);self.verify_gif();self.assertEqual(self.page.evaluate('types'),['blob','arraybuffer'])
    def test_gif_history_refresh_exact_source(self):
        self.load(tweet(photos=0,video=True));self.ingest([vid()]);self.click();self.wait_calls(1);self.page.wait_for_function('Object.keys(store).some(k=>k.startsWith("xmd.history"))');self.install_mp4_fixture()
        self.page.evaluate("""()=>{const old=GM_xmlhttpRequest;GM_xmlhttpRequest=o=>{if(o.url.includes('/777/')&&o.url.endsWith('/b.mp4'))return setTimeout(()=>o.onload({status:403}),0);return old(o)};window.payload={id_str:'123',mediaDetails:[{type:'video',id_str:'888',video_info:{variants:[{url:'https://video.twimg.com/ext_tw_video/888/pu/vid/c.mp4'}]}},{type:'video',id_str:'777',video_info:{variants:[{url:'https://video.twimg.com/ext_tw_video/777/pu/vid/fresh.mp4'}]}}]};menus['X Media Downloader：下載歷史']()}""")
        self.page.locator('[data-xmd-convert-gif]').click();self.wait_calls(2);self.verify_gif();self.page.wait_for_function('Object.keys(store).some(k=>k.endsWith(".gif"))');self.assertTrue(self.page.evaluate('Object.entries(store).find(([k])=>k.endsWith(".gif"))[1].url.endsWith("fresh.mp4")'));self.assertFalse(self.page.evaluate('requests.some(r=>r.url.includes("/888/"))'))
    def test_gif_http_error_visible(self):
        self.load(tweet(photos=0,video=True));self.ingest([vid()]);self.page.evaluate("""()=>{const old=GM_xmlhttpRequest;GM_xmlhttpRequest=o=>o.url.startsWith('https://video.twimg.com/')?setTimeout(()=>o.onload({status:403}),0):old(o)}""")
        self.click('gif');self.page.wait_for_function('document.querySelector("[data-xmd-toast]")?.textContent.includes("HTTP 403")');self.assertEqual(self.page.evaluate('calls.length'),0);self.assertEqual(self.page.locator('[data-xmd-gif-progress]').count(),0)
    def test_gif_timeout_retries_fetch_mode(self):
        self.load(tweet(photos=0,video=True));self.ingest([vid()]);self.install_mp4_fixture()
        self.page.evaluate("""()=>{window.attempts=[];const old=GM_xmlhttpRequest;GM_xmlhttpRequest=o=>{attempts.push([o.responseType,!!o.fetch]);if(!o.fetch)return setTimeout(()=>o.ontimeout(),0);return old(o)}}""")
        self.click('gif');self.wait_calls(1);self.verify_gif();self.assertEqual(self.page.evaluate('attempts'),[['blob',False],['arraybuffer',True]])
    def test_gif_browser_fetch_fallback(self):
        import base64
        self.load(tweet(photos=0,video=True));self.ingest([vid()]);self.install_mp4_fixture()
        raw=base64.b64encode((SCRIPT.parent/'tests/gif_sample.mp4').read_bytes()).decode()
        self.page.evaluate("""raw=>{GM_xmlhttpRequest=o=>setTimeout(()=>o.ontimeout(),0);window.fetch=async(url,opts)=>{window.fetchOptions={url,credentials:opts.credentials};const bytes=Uint8Array.from(atob(raw),c=>c.charCodeAt(0));return new Response(bytes,{headers:{'content-length':String(bytes.length)}})}}""",raw)
        self.click('gif');self.wait_calls(1);self.verify_gif();self.assertEqual(self.page.evaluate('fetchOptions.credentials'),'omit')
    def test_menu_management_photo_and_video(self):
        self.load(tweet());b=self.page.locator('[data-xmd-button]');b.click()
        menu=self.page.locator('[data-xmd-download-menu]');self.assertEqual(menu.locator('button').all_text_contents(),['下載圖片','設定','下載歷史']);menu.locator('[data-xmd-menu-action=settings]').click()
        self.assertTrue(self.page.locator('[data-xmd-field=file]').is_visible());self.page.get_by_role('button',name='關閉').click();b.click();menu.locator('[data-xmd-menu-action=history]').click();self.assertTrue(self.page.locator('[data-xmd-search]').is_visible());self.page.get_by_role('button',name='關閉').click();self.assertEqual(self.page.evaluate('calls.length'),0)
        self.load(tweet(photos=0,video=True));self.ingest([vid()]);b.click();menu.locator('[data-xmd-menu-action=settings]').click();self.assertTrue(self.page.locator('[data-xmd-field=file]').is_visible())
    def test_gif_adaptive_quality_and_timing(self):
        import base64,io
        from PIL import Image,ImageSequence
        self.load(tweet(photos=0,video=True));self.ingest([vid()]);self.install_mp4_fixture(fixture='gif_quality_sample.mp4')
        self.click('gif');self.page.wait_for_function('calls.length===1',timeout=30000)
        raw=self.page.evaluate("async()=>{const a=new Uint8Array(await gifBlob.arrayBuffer());let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s)}")
        im=Image.open(io.BytesIO(base64.b64decode(raw)));self.assertEqual(im.size,(720,360));self.assertEqual(im.n_frames,13)
        first=im.convert('RGB');palette_blue={b for r,g,b in first.getdata()};self.assertGreater(len(palette_blue),20)
        # 合成圖中央顏色約為 (127,117,120)；舊固定色盤會出現明顯色差。
        self.assertTrue(all(abs(a-b)<20 for a,b in zip(first.getpixel((360,180)),(127,117,120))))
        total=sum(f.info['duration'] for f in ImageSequence.Iterator(im));self.assertEqual(total,500)
        self.assertEqual(im.info['loop'],0)
    def test_gif_profile_persist_and_reset(self):
        self.load(tweet(photos=0,video=True));self.ingest([vid()]);self.install_mp4_fixture()
        self.page.evaluate('menus["X Media Downloader：設定"]()');side=self.page.locator('[data-xmd-field=gifSide]');fps=self.page.locator('[data-xmd-field=gifFPS]')
        self.assertEqual(side.input_value(),'720');self.assertEqual(fps.input_value(),'25');side.select_option('original');fps.select_option('30');self.page.locator('[data-xmd-save]').click()
        self.page.evaluate('menus["X Media Downloader：設定"]()');self.assertEqual(side.input_value(),'original');self.assertEqual(fps.input_value(),'30');self.page.get_by_role('button',name='恢復預設').click();self.assertEqual(side.input_value(),'720');self.assertEqual(fps.input_value(),'25');self.page.get_by_role('button',name='關閉').click()
        self.click('gif');self.wait_calls(1)
        import base64,io
        from PIL import Image,ImageSequence
        raw=self.page.evaluate("async()=>{const a=new Uint8Array(await gifBlob.arrayBuffer());let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s)}")
        im=Image.open(io.BytesIO(base64.b64decode(raw)));self.assertEqual(im.n_frames,30);self.assertEqual(sum(f.info['duration'] for f in ImageSequence.Iterator(im)),1000)
    def test_panel_click_outside(self):
        self.load(tweet());self.page.evaluate('menus["X Media Downloader：設定"]()')
        panel=self.page.locator('[data-xmd-panel]');r=panel.bounding_box()
        self.page.mouse.click(r['x']+5,r['y']+5);self.assertTrue(panel.is_visible())
        self.page.mouse.click(1,1);panel.wait_for(state='detached')
        self.page.evaluate('menus["X Media Downloader：下載歷史"]()');self.assertTrue(panel.is_visible())
        self.page.mouse.click(1,1);panel.wait_for(state='detached')
        self.page.evaluate('menus["X Media Downloader：設定"]()');self.page.get_by_role('button',name='關閉').click();panel.wait_for(state='detached')
    def verify_webp(self, frames=25, size=(64,48), duration=1000):
        import base64,io
        from PIL import Image
        raw=self.page.evaluate("async()=>{const a=new Uint8Array(await gifBlob.arrayBuffer());let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s)}")
        im=Image.open(io.BytesIO(base64.b64decode(raw)))
        self.assertEqual(im.format,'WEBP');self.assertEqual(im.n_frames,frames);self.assertEqual(im.size,size);self.assertEqual(im.info['loop'],0)
        times=[];pixels=[]
        for i in range(im.n_frames):
            im.seek(i);im.load();times.append(im.info['duration']);pixels.append(im.convert('RGB').tobytes())
        self.assertEqual(sum(times),duration);self.assertGreater(len(set(pixels)),1)
        return im
    def test_webp_menu_history_and_redownload(self):
        self.load(tweet(photos=0,video=True));self.ingest([vid()]);self.install_mp4_fixture()
        self.click();self.wait_calls(1);self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled')
        self.click('gif');self.wait_calls(2);self.verify_gif();self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled')
        self.click('webp');self.wait_calls(3);self.verify_webp();self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled')
        self.assertTrue(self.page.evaluate('calls[2].name.endsWith(".webp")'));self.click('webp');self.wait_calls(4);self.verify_webp();self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled')
        self.page.evaluate('menus["X Media Downloader：下載歷史"]()');self.assertEqual(self.page.locator('[data-xmd-record]').count(),3)
        self.page.locator('[data-xmd-record]').filter(has_text='.webp').locator('[data-xmd-redownload]').click();self.wait_calls(5);self.verify_webp()
    def test_webp_history_conversion_quality(self):
        self.load(tweet(photos=0,video=True));self.ingest([vid()]);self.install_mp4_fixture(fixture='gif_quality_sample.mp4')
        self.click();self.wait_calls(1);self.page.wait_for_function('Object.keys(store).some(k=>k.startsWith("xmd.history"))')
        self.page.evaluate('menus["X Media Downloader：下載歷史"]()');self.page.locator('[data-xmd-convert-webp]').click();self.page.wait_for_function('calls.length===2',timeout=30000)
        im=self.verify_webp(13,(720,360),500);im.seek(0);first=im.convert('RGB');self.assertGreater(len(set(first.getdata())),256)
        self.page.wait_for_function('document.querySelector("[data-xmd-history-status]").textContent.includes("WebP 轉存完成")')
    def test_history_repeat_both_formats_and_legacy_setting(self):
        self.load(tweet(photos=0,video=True));self.ingest([vid()]);self.install_mp4_fixture()
        self.page.evaluate('store["xmd.settings.v1"]={skip:true}')
        self.click('mp4');self.wait_calls(1);self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled')
        self.page.evaluate('menus["X Media Downloader：下載歷史"]()')
        n=1
        for fmt,verify in [('gif',self.verify_gif),('webp',self.verify_webp)]:
            for _ in range(2):
                self.page.locator('[data-xmd-convert-'+fmt+']').click();n+=1;self.wait_calls(n);verify()
                self.page.wait_for_function('document.querySelector("[data-xmd-history-status]").textContent.includes("轉存完成")')
        self.assertEqual(self.page.locator('[data-xmd-record]').count(),3)
        self.page.get_by_role('button',name='關閉').click()
        self.click('mp4');self.wait_calls(6);self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled')
        self.page.evaluate('menus["X Media Downloader：設定"]()');self.assertEqual(self.page.locator('[data-xmd-field=skip]').count(),0)
        self.page.locator('[data-xmd-save]').click();self.assertFalse(self.page.evaluate('Object.hasOwn(store["xmd.settings.v1"],"skip")'))
    def test_webp_preference(self):
        self.load(tweet(photos=0,video=True));self.ingest([vid()]);self.page.evaluate('menus["X Media Downloader：設定"]()');self.page.locator('[data-xmd-field=gifFormat]').select_option('webp');self.page.locator('[data-xmd-save]').click();self.page.locator('[data-xmd-button]').click()
        self.assertEqual(self.page.locator('[data-xmd-download-menu] button').first.inner_text(),'轉存 WebP')
    def test_menu_conversion_reuses_exact_history(self):
        self.load(tweet(photos=0,video=True));self.ingest([vid('777',False)]);self.install_mp4_fixture()
        self.page.evaluate("""()=>{for(const [id,tid] of [['777','123'],['888','123'],['999','456']])store['xmd.history.v1.video%3A'+id]={user:'alice',tweetId:tid,type:'video',name:'old.mp4',savedAt:'2026-01-01T00:00:00.000Z',mediaId:'video:'+id,url:'https://video.twimg.com/ext_tw_video/'+id+'/pu/vid/640x360/a.mp4'}}""")
        self.click('gif');self.wait_calls(1);self.verify_gif();self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled')
        self.click('webp');self.wait_calls(2);self.verify_webp();self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled')
        self.assertTrue(self.page.evaluate('requests.length===2&&requests.every(r=>r.url.includes("/777/"))'))
        self.assertTrue(self.page.evaluate('Object.keys(store).some(k=>k.endsWith("777.gif"))&&Object.keys(store).some(k=>k.endsWith("777.webp"))'))
    def test_menu_missing_api_duplicate_and_dom(self):
        self.load(tweet(photos=0,video=True,direct=True));self.ingest([vid('777',False)]);self.install_mp4_fixture()
        self.click('gif');self.wait_calls(1);self.verify_gif();self.page.wait_for_function('document.querySelector("[data-xmd-button]").dataset.xmdState==="done"')
        self.assertEqual(self.page.evaluate('requests.length'),1)
    def test_menu_no_wrong_history(self):
        self.load(tweet(photos=0,video=True));self.ingest([vid('777',False)]);self.install_mp4_fixture()
        self.page.evaluate("""()=>{store['xmd.history.v1.video%3A888']={user:'alice',tweetId:'123',type:'video',name:'old.mp4',savedAt:'2026-01-01T00:00:00.000Z',mediaId:'video:888',url:'https://video.twimg.com/ext_tw_video/888/pu/vid/640x360/a.mp4'}}""")
        self.click('gif');self.page.wait_for_function('document.querySelector("[data-xmd-button]").dataset.xmdState==="error"');self.assertEqual(self.page.evaluate('calls.length'),0);self.assertTrue(self.page.evaluate('requests.every(r=>!r.url.includes("video.twimg.com"))'))
    def test_60fps_gif_webp(self):
        import base64,io
        from PIL import Image,ImageSequence
        self.load(tweet(photos=0,video=True));self.ingest([vid()]);self.install_mp4_fixture()
        self.page.evaluate('menus["X Media Downloader：設定"]()');self.page.locator('[data-xmd-field=gifFPS]').select_option('60');self.page.locator('[data-xmd-save]').click()
        self.click('gif');self.wait_calls(1)
        raw=self.page.evaluate("async()=>{const a=new Uint8Array(await gifBlob.arrayBuffer());let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s)}")
        im=Image.open(io.BytesIO(base64.b64decode(raw)));self.assertEqual(im.n_frames,60);delays=[f.info['duration'] for f in ImageSequence.Iterator(im)];self.assertEqual(sum(delays),1000);self.assertEqual(set(delays),{10,20})
        self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled');self.click('webp');self.wait_calls(2);self.verify_webp(60)
    def test_english_auto_menu_settings_history(self):
        self.page.close();self.open_locale('en-US')
        self.load(tweet()); self.assertEqual(self.page.locator('[data-xmd-button]').get_attribute('aria-label'),'Download media')
        self.page.locator('[data-xmd-button]').click(); menu=self.page.locator('[data-xmd-download-menu]')
        self.assertEqual(menu.locator('button').all_text_contents(),['Download images','Settings','Download history'])
        menu.locator('[data-xmd-menu-action=settings]').click()
        self.assertIn('Filename template',self.page.locator('[data-xmd-panel]').inner_text())
        self.assertEqual(self.page.locator('[data-xmd-field=language]').input_value(),'auto')
        self.page.locator('[data-xmd-field=folder]').fill('../outside'); self.page.locator('[data-xmd-save]').click(); self.assertIn('relative path',self.page.locator('[data-xmd-preview]').inner_text())
        self.page.locator('[data-xmd-field=folder]').fill('X/{user}');self.page.locator('[data-xmd-save]').click();self.click();self.wait_calls(1)
        self.page.wait_for_function('Object.keys(store).some(k=>k.startsWith("xmd.history"))');self.page.evaluate('menus["X Media Downloader: Download history"]()')
        panel=self.page.locator('[data-xmd-panel]');self.assertIn('Download again',panel.inner_text());self.assertIn('1 total; 1 matches',panel.inner_text())
        self.page.get_by_role('button',name='Close').click()
    def test_language_override_persistence(self):
        self.load(tweet());self.page.evaluate('menus["X Media Downloader：設定"]()');self.page.locator('[data-xmd-field=language]').select_option('en');self.page.locator('[data-xmd-field=file]').fill('{tweet_id}-{index}');self.page.locator('[data-xmd-save]').click()
        saved=self.page.evaluate('store');self.assertEqual(saved['xmd.settings.v1']['language'],'en')
        self.page.close();self.open_locale('zh-TW',saved);self.load(tweet());self.page.evaluate('menus["X Media Downloader: Settings"]()')
        self.assertEqual(self.page.locator('[data-xmd-field=file]').input_value(),'{tweet_id}-{index}')
        self.page.locator('[data-xmd-field=language]').select_option('zh-TW');self.page.locator('[data-xmd-save]').click();saved=self.page.evaluate('store')
        self.page.close();self.open_locale('en-US',saved);self.load(tweet());self.assertEqual(self.page.locator('[data-xmd-button]').get_attribute('aria-label'),'下載媒體')
    def test_english_conversion_warning_progress_and_history(self):
        self.page.close();self.open_locale('en-US');self.load(tweet(photos=0,video=True));self.ingest([vid()]);self.install_mp4_fixture(10*1024*1024)
        messages=[];self.page.on('dialog',lambda d:(messages.append(d.message),d.accept()))
        self.page.evaluate("""()=>{window.stageText=[];new MutationObserver(()=>{const p=document.querySelector('[data-xmd-gif-status]');if(p)stageText.push(p.textContent)}).observe(document.body,{subtree:true,childList:true,attributes:true,characterData:true})}""")
        self.click('webp');self.wait_calls(1);self.verify_webp();self.assertIn('WEBP conversion warning',messages[0]);self.assertTrue(any('Encoding WebP:' in x for x in self.page.evaluate('stageText')))
        self.page.wait_for_function('Object.keys(store).some(k=>k.startsWith("xmd.history"))');self.page.evaluate('menus["X Media Downloader: Download history"]()');self.assertIn('Animated WebP',self.page.locator('[data-xmd-panel]').inner_text())
if __name__=='__main__':unittest.main(verbosity=2)
