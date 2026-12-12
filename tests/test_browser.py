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
        self.page=self.browser.new_page();self.errors=[];self.page.on('pageerror',lambda e:self.errors.append(str(e)));self.page.set_default_timeout(5000)
        self.page.route('**/*',lambda r:r.fulfill(status=200,content_type='text/html',body='<html><body></body></html>') if r.request.is_navigation_request() else r.abort())
        self.page.evaluate(STUB);self.page.add_script_tag(path=str(SCRIPT))
    def tearDown(self):self.assertEqual(self.errors,[]);self.page.close()
    def load(self,html):self.page.evaluate('(html)=>document.body.innerHTML=html',html);self.page.wait_for_selector('[data-xmd-button]')
    def ingest(self,items):self.page.evaluate('(data)=>JSON.parse(JSON.stringify(data))',{'rest_id':'123','media_entities2':items})
    def click(self):self.page.locator('[data-xmd-button]').first.click()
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
        self.load(tweet('123',3)+tweet('456',3));self.page.wait_for_function('document.querySelectorAll("[data-xmd-button]").length===2');self.page.evaluate('window.delay=800');self.page.locator('[data-xmd-button]').first.click();self.page.locator('[data-xmd-button]').last.click();self.wait_calls(6);self.assertEqual(self.page.evaluate('peak'),3)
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
    def test_duplicate_then_remove_record(self):
        self.load(tweet());self.click();self.wait_calls(1);self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled');self.click()
        self.page.wait_for_function('document.querySelector("[data-xmd-toast]").textContent.includes("跳過 1")');self.assertEqual(self.page.evaluate('calls.length'),1)
        self.page.evaluate('menus["X Media Downloader：下載歷史"]()');self.page.get_by_text('移除紀錄',exact=True).click();self.page.get_by_text('關閉',exact=True).click();self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled');self.click();self.wait_calls(2)
    def test_failure_not_recorded(self):
        self.load(tweet());self.page.evaluate('window.failDownload=true');self.click();self.wait_calls(1);self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled');self.assertEqual(self.page.evaluate('Object.keys(store).length'),0);self.page.evaluate('window.failDownload=false');self.click();self.wait_calls(2);self.page.wait_for_function('Object.keys(store).length===1')
    def test_invalid_folder(self):
        self.load(tweet());self.page.evaluate('menus["X Media Downloader：設定"]()');self.page.locator('[data-xmd-field=folder]').fill('../outside');self.page.locator('[data-xmd-save]').click();self.assertIn('相對路徑',self.page.locator('[data-xmd-preview]').inner_text());self.assertEqual(self.page.evaluate('Object.keys(store).length'),0)
    def test_same_media_across_posts_inflight(self):
        self.load(tweet('123')+tweet('456').replace('P456_0','P123_0'));self.page.wait_for_function('document.querySelectorAll("[data-xmd-button]").length===2');self.page.evaluate('window.delay=800');self.page.locator('[data-xmd-button]').first.click();self.page.locator('[data-xmd-button]').last.click();self.page.wait_for_function('!Array.from(document.querySelectorAll("[data-xmd-button]")).some(b=>b.disabled)');self.assertEqual(self.page.evaluate('calls.length'),1)
    def test_skip_disabled(self):
        self.load(tweet());self.page.evaluate('store["xmd.settings.v1"]={skip:false}');self.click();self.wait_calls(1);self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled');self.click();self.wait_calls(2)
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
        self.page.evaluate('delete store[Object.keys(store).filter(k=>k.startsWith("xmd.history"))[0]]');self.click();self.wait_calls(3)
        self.page.wait_for_function('document.querySelector("[data-xmd-toast]").textContent.includes("下載 1 · 跳過 1")');self.assertEqual(geometry(),before)
        self.assertEqual(self.page.locator('[data-xmd-toast]').evaluate('(e)=>getComputedStyle(e).position'),'fixed');self.assertEqual(b.inner_text(),'')
        self.page.wait_for_function('!document.querySelector("[data-xmd-button]").disabled');self.click();self.page.wait_for_function('document.querySelector("[data-xmd-button]").dataset.xmdState === "skipped"');self.assertEqual(self.page.evaluate('calls.length'),3);self.assertEqual(geometry(),before)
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
if __name__=='__main__':unittest.main(verbosity=2)
