from pathlib import Path
import base64, os, unittest
from playwright.sync_api import sync_playwright
src=(Path(__file__).resolve().parents[1] / 'XMediaDownloader.user.js').read_text(encoding='utf-8')
# Expose only the actual closure functions for offline testing. Distributed script remains unchanged.
needle='    installHooks();\n    if (document.readyState'
assert src.count(needle)==1
src=src.replace(needle,'''    window.testXMD = { trackedDownload, download, downloadNative, settings, historyKey, filename, redownloadHistory, records, videoIdentity, animationFormat, showHistory, validateTemplates, panel, startMediaProgress, mediaPositions, handleDownload, domMedia, put, showSettings };
    return;
    installHooks();
    if (document.readyState''')
# 小型合成 MP4/PNG fixture，離線測試不依賴 FFmpeg 或第三方媒體。
fixtures={'mp4':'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','png':'iVBORw0KGgoAAAANSUhEUgAAAAwAAAAKCAIAAAAPTiitAAAAFElEQVR4nGP8z0AYMBGhZlQRkYoAf4QBE+Ceq6EAAAAASUVORK5CYII='}
mp4=base64.b64decode(fixtures['mp4']); png=base64.b64decode(fixtures['png'])

class TestDownloadFilenames(unittest.TestCase):
    def test_download_names(self):
        with sync_playwright() as p:
         executable=os.environ.get('XMD_CHROMIUM_EXECUTABLE')
         browser=p.chromium.launch(headless=True,**({'executable_path':executable} if executable else {}))
         page=browser.new_page(accept_downloads=True)
         page.set_content('<html><body>offline fixture</body></html>')
         page.evaluate('''fixtures=>{window.dataFixtures=fixtures;window.storage=new Map();window.calls=[];window.GM_info={downloadMode:'browser'};window.GM_getValue=(k,d)=>storage.get(k)??d;window.GM_setValue=(k,v)=>storage.set(k,v);window.GM_listValues=()=>[...storage.keys()];window.GM_deleteValue=k=>storage.delete(k);window.GM_xmlhttpRequest=o=>{calls.push({type:'xhr',url:o.url});const isVideo=o.url.includes('video.twimg.com');const bytes=Uint8Array.from(atob(fixtures[isVideo?'mp4':'png']),c=>c.charCodeAt(0));setTimeout(()=>{if(window.failSource)o.onload({status:403,finalUrl:o.url});else o.onload({status:200,finalUrl:o.url,response:new Blob([bytes],{type:isVideo?'video/mp4':'image/png'})});},0);return {abort(){}};};window.GM_download=o=>{calls.push({type:'gm',name:o.name,fileName:o.url.name,mime:o.url.type,size:o.url.size,isFile:o.url instanceof File});setTimeout(()=>{if(window.failSave)o.onerror({error:'fixture failure'});else o.onload();},0);};}''',fixtures)
         page.add_script_tag(content=src)
         page.evaluate('''()=>{window.info={user:'alice',id:'1234567890123456789'};window.videoItem={type:'video',key:'video:123',ext:'mp4',url:'https://video.twimg.com/ext_tw_video/123/pu/vid/64x48/example.mp4',quality:1};window.photoItem={type:'photo',key:'photo:ABC',ext:'png',url:'https://pbs.twimg.com/media/ABC?format=png&name=orig'};}''')
         def run_download(fmt,custom=False,history=False):
          with page.expect_download(timeout=30000) as d:
           result=page.evaluate('''async ({fmt,custom,history})=>{const x=testXMD,item=fmt==='png'?{...photoItem}:{...videoItem};const cfg={...x.settings(),gifWarn:false,gifFPS:'10',gifSide:'480',mediaOutput:fmt==='png'?null:fmt,...(custom?{file:'custom_{type}_{media_id}_{index}'}:{})};const key=x.historyKey(item,x.animationFormat(item,cfg));if(history){const r=x.records().find(r=>r.key===key);return await x.redownloadHistory(r);}return await x.trackedDownload(info,item,0,cfg,key);}''',{'fmt':fmt,'custom':custom,'history':history})
          dl=d.value
          actual=dl.suggested_filename
          expected=(f'custom_video_123_01.{fmt}' if custom else f'alice_1234567890123456789_{"photo" if fmt=="png" else "video"}_01.{fmt}')
          if history: expected=f'alice_1234567890123456789_video_01.{fmt}'
          assert actual==expected,(actual,expected)
          assert result=='submitted',result
          data=Path(dl.path()).read_bytes()
          if fmt=='mp4': assert data==mp4
          elif fmt=='png': assert data==png
          elif fmt=='gif':
           assert data[:6] in (b'GIF89a', b'GIF87a') and data.endswith(b'\x3b')
          else:
           assert data[:4]==b'RIFF' and data[8:12]==b'WEBP' and b'ANIM' in data and b'ANMF' in data
          print('PASS actual browser download:',actual,len(data),flush=True)
         for fmt in ['mp4','gif','webp','png']:run_download(fmt)
         run_download('mp4',history=True)
         run_download('mp4',custom=True)
         # History conversion uses original requested name even after template changes.
         with page.expect_download(timeout=30000) as d:
          result=page.evaluate('''async()=>{const x=testXMD,r=x.records().find(r=>r.ext==='mp4');const cfg={...x.settings(),gifWarn:false,gifFPS:'10',gifSide:'480'};return x.trackedDownload(info,{...videoItem},0,cfg,x.historyKey(videoItem,'gif'),r.name.replace(/\\.mp4$/,'.gif'));}''')
         assert d.value.suggested_filename=='custom_video_123_01.gif',d.value.suggested_filename
         assert result=='submitted';print('PASS history conversion filename',flush=True)
         # Folder API: preserve path, named File, error status. Real Tampermonkey integration is not available.
         result=page.evaluate('''async()=>{const x=testXMD;const cfg={...x.settings(),folder:'X/{user}',file:'{user}_{tweet_id}_{type}_{index}',mediaOutput:'mp4'};return x.trackedDownload(info,{...videoItem},0,cfg,x.historyKey(videoItem));}''')
         assert result=='saved'; last=page.evaluate('calls.at(-1)');assert last['name']=='X/alice/alice_1234567890123456789_video_01.mp4' and last['fileName']=='alice_1234567890123456789_video_01.mp4' and last['isFile'],last
         print('PASS folder full path and named File (mock GM_download)',flush=True)
         for fmt in ['gif','webp','png']:
          result=page.evaluate('''async fmt=>{const x=testXMD,item=fmt==='png'?{...photoItem}:{...videoItem};const cfg={...x.settings(),folder:'X/{user}',gifWarn:false,gifFPS:'10',gifSide:'480',mediaOutput:fmt==='png'?null:fmt};return x.trackedDownload(info,item,0,cfg,x.historyKey(item,x.animationFormat(item,cfg)));}''',fmt)
          last=page.evaluate('calls.at(-1)');assert result=='saved' and last['name'].endswith('.'+fmt) and last['name'].startswith('X/alice/') and last['isFile'],last
          print('PASS folder',fmt,'(mock GM_download)',flush=True)
         assert page.evaluate('''async()=>{GM_info.downloadMode='native';try{await testXMD.downloadNative(new Blob(['test']),'X/test.mp4');return false;}catch(e){return /Browser API/.test(e.message);}finally{GM_info.downloadMode='browser';}}''')
         print('PASS unsupported folder mode fails explicitly',flush=True)
         assert page.evaluate('''async()=>{window.failSave=true;try{await testXMD.downloadNative(new Blob(['test']),'X/test.mp4');return false;}catch(e){return e.message==='fixture failure';}finally{window.failSave=false;}}''')
         print('PASS manager failure propagates',flush=True)
         assert page.evaluate('''()=>testXMD.records().every(r=>r.status==='saved'||r.status==='submitted')''')
         assert page.evaluate('''()=>calls.filter(c=>c.type==='gm').length===5''')
         print('PASS history statuses / no GM_download on root downloads',flush=True)
         # Failed requests must not create a new history record.
         assert page.evaluate('''async()=>{const x=testXMD,item={...photoItem,key:'photo:XYZ',url:'https://pbs.twimg.com/media/XYZ?format=png'};const key=x.historyKey(item);window.failSource=true;try{await x.trackedDownload(info,item,0,x.settings(),key);return false;}catch(e){return !storage.has(key);}finally{window.failSource=false;}}''')
         print('PASS failed source leaves no history',flush=True)
         with page.expect_download(timeout=30000) as d:
          result=page.evaluate('''async()=>{const x=testXMD;const cfg={...x.settings(),file:'測試_{user}_{index}'};return x.trackedDownload(info,{...photoItem},1,cfg,x.historyKey(photoItem));}''')
         assert result=='submitted' and d.value.suggested_filename=='測試_alice_02.png'
         assert Path(d.value.path()).read_bytes()==png
         print('PASS Unicode filename and index',flush=True)
         # Exercise the actual post download handler, not just filename() with a supplied index.
         page.route('https://pbs.twimg.com/**',lambda route:route.abort())
         page.route('https://video.twimg.com/**',lambda route:route.abort())
         page.evaluate("""()=>{window.indexFixture=(id,media,api=true)=>{const x=testXMD;const root=document.createElement('article');root.dataset.testid='tweet';root.innerHTML='<a href="https://x.com/alice/status/'+id+'"><time>now</time></a><button><svg><path/></svg></button>';document.body.append(root);const info={user:'alice',id};if(api)x.put(id,media);else for(const m of media){const node=document.createElement(m.type==='photo'?'img':'video');node.src=m.url;root.append(node);}return {root,info,button:root.querySelector('button')};};window.indexPhoto=id=>({...photoItem,key:'photo:'+id,url:'https://pbs.twimg.com/media/'+id+'?format=png&name=orig',quality:0});window.indexVideo=id=>({...videoItem,key:'video:'+id,url:'https://video.twimg.com/ext_tw_video/'+id+'/pu/vid/64x48/example.mp4'});}""")
         def post_names(post_id,media,expected,api=True,mode="mp4"):
          downloads=[]
          callback=lambda d:downloads.append(d)
          page.on('download',callback)
          try:
           page.evaluate("""async ({id,media,api,mode})=>{const {root,info,button}=indexFixture(id,media,api);await testXMD.handleDownload(root,info,button,mode);root.remove();}""",{'id':post_id,'media':media,'api':api,'mode':mode})
           for _ in range(50):
            if len(downloads)>=len(expected):break
            page.wait_for_timeout(100)
           actual=sorted(d.suggested_filename for d in downloads)
           assert actual==sorted(expected),(actual,expected)
           saved=page.evaluate('id=>testXMD.records().filter(r=>r.tweetId===id).map(r=>r.name)',post_id)
           assert sorted(saved)==sorted(expected),(saved,expected)
           for d in downloads: assert Path(d.path()).stat().st_size>0
          finally:page.remove_listener('download',callback)
         photos=page.evaluate("()=>['P1','P2','P3','P4'].map(indexPhoto)")
         post_names('10001',photos,[f'alice_10001_photo_{i:02}.png' for i in range(1,5)])
         mixed=page.evaluate("()=>[indexVideo('901'),indexPhoto('M1'),indexVideo('902'),indexPhoto('M2')]")
         post_names('10002',mixed,['alice_10002_video_01.mp4','alice_10002_photo_02.png','alice_10002_video_03.mp4','alice_10002_photo_04.png'])
         dom=page.evaluate("()=>[indexVideo('903'),indexPhoto('D1'),indexPhoto('D2')]")
         post_names('10003',dom,['alice_10003_video_01.mp4','alice_10003_photo_02.png','alice_10003_photo_03.png'],False)
         post_names('10004',page.evaluate("()=>[indexPhoto('S1')]"),['alice_10004_photo_01.png'])
         # A missing first video reserves 01; a late fallback and duplicate bitrate keep their slots.
         assert page.evaluate("""()=>{const x=testXMD,v=indexVideo('904'),p=indexPhoto('L1'),v2=indexVideo('905');const missing={...v,url:''};const slots=x.mediaPositions([missing,p,v2],[],[p,v2]);return slots.index(p)===1&&slots.index(v2)===2&&slots.index(v)===0&&slots.index({...v,url:v.url.replace('64x48','128x96')})===0;}""")
         # Real late-source fallback through the post handler, including a second download after cache update.
         page.evaluate("""()=>{window.originalIndexRequest=GM_xmlhttpRequest;window.GM_xmlhttpRequest=o=>{if(!o.url.includes('cdn.syndication.twimg.com'))return originalIndexRequest(o);const mediaDetails=['906','907'].map(id=>({type:'video',id_str:id,video_info:{variants:[{url:indexVideo(id).url,bitrate:1}]}}));setTimeout(()=>o.onload({status:200,response:{id_str:'10005',mediaDetails}}),50);return {abort(){}};};}""")
         delayed=page.evaluate("()=>[{...indexVideo('906'),url:''},indexPhoto('L2'),indexVideo('907')]")
         post_names('10005',delayed,['alice_10005_video_01.mp4','alice_10005_photo_02.png','alice_10005_video_03.mp4'])
         # No new API data: use the cache enriched by the first fallback.
         post_names('10005',[],['alice_10005_video_01.mp4','alice_10005_photo_02.png','alice_10005_video_03.mp4'])
         page.evaluate('()=>{GM_xmlhttpRequest=originalIndexRequest;}')
         for j,fmt in enumerate(['gif','webp']):
          mid=str(910+j);pid=str(10006+j)
          media=page.evaluate('id=>[indexPhoto("F"+id),indexVideo(id)]',mid)
          post_names(pid,media,[f'alice_{pid}_photo_01.png',f'alice_{pid}_video_02.{fmt}'],mode=fmt)
         # History redownload retains the original 03 index.
         with page.expect_download(timeout=30000) as d:
          result=page.evaluate("""async()=>{const x=testXMD,r=x.records().find(r=>r.name==='alice_10002_video_03.mp4');return x.redownloadHistory(r);}""")
         assert result=='submitted' and d.value.suggested_filename=='alice_10002_video_03.mp4'
         print('PASS post media indices: four photos, API mixed order, DOM mixed order, reset per post, missing slot, delayed fallback/cache, GIF/WebP, repeat download',flush=True)
         # Controlled source callbacks exercise real UI and cancellation with independent jobs.
         page.evaluate("""()=>{window.pendingSources=[];window.progressResults={};window.GM_xmlhttpRequest=o=>{const entry={o,aborted:false};pendingSources.push(entry);return {abort(){entry.aborted=true;}};};window.launchMP4=id=>{const x=testXMD,item={...videoItem,key:'video:'+id,url:'https://video.twimg.com/ext_tw_video/'+id+'/pu/vid/64x48/example.mp4'};const key=x.historyKey(item);x.trackedDownload(info,item,0,{...x.settings(),mediaOutput:'mp4'},key).then(v=>progressResults[id]=v,e=>progressResults[id]=e.message);return key;};}""")
         keys=page.evaluate("()=>[launchMP4('124'),launchMP4('125'),launchMP4('126')]")
         cards=page.locator('[data-xmd-media-format="MP4"]')
         assert cards.count()==3
         page.evaluate("()=>{pendingSources[0].o.onprogress({lengthComputable:true,loaded:1048576,total:2097152});pendingSources[1].o.onprogress({lengthComputable:false,loaded:1048576,total:0});}")
         assert cards.nth(0).locator('progress').get_attribute('value')=='50'
         assert cards.nth(1).locator('progress').get_attribute('value') is None
         assert '1.0' in cards.nth(1).locator('[data-xmd-gif-status]').inner_text()
         page.evaluate("()=>{window.progressDialog=testXMD.panel('Progress fixture');}")
         assert page.locator('dialog[open] [data-xmd-progress-stack] [data-xmd-media-format="MP4"]').count()==3
         page.evaluate('()=>progressDialog.close()')
         page.wait_for_function("document.querySelector('[data-xmd-progress-stack]')?.parentNode===document.body")
         cards.nth(0).locator('button').click()
         page.wait_for_function("progressResults['124']!==undefined")
         assert page.evaluate('k=>pendingSources[0].aborted&&!storage.has(k)',keys[0]) and cards.count()==2
         page.evaluate('()=>pendingSources[1].o.onload({status:403,finalUrl:pendingSources[1].o.url})')
         page.wait_for_function("pendingSources.length>=4 || progressResults['125']!==undefined")
         page.evaluate("()=>{if(pendingSources.length>=4)pendingSources[3].o.onload({status:404,responseText:'{}'});}")
         page.wait_for_function("progressResults['125']!==undefined")
         assert page.evaluate('k=>!storage.has(k)',keys[1]) and cards.count()==1
         with page.expect_download(timeout=30000) as d:
          page.evaluate("""()=>{const o=pendingSources[2].o;const bytes=Uint8Array.from(atob(dataFixtures.mp4),c=>c.charCodeAt(0));o.onprogress({lengthComputable:true,loaded:bytes.length,total:bytes.length});o.onload({status:200,finalUrl:o.url,response:new Blob([bytes],{type:'video/mp4'})});}""")
         assert d.value.suggested_filename=='alice_1234567890123456789_video_01.mp4'
         assert Path(d.value.path()).read_bytes()==mp4
         page.wait_for_function("progressResults['126']==='submitted'")
         assert cards.count()==0 and page.locator('[data-xmd-progress-stack]').count()==0
         print('PASS MP4 progress: known/unknown size, concurrency, modal relocation, cancellation, failure, download and cleanup',flush=True)
         assert page.evaluate("""()=>{const a=testXMD.startMediaProgress('test.mp4','MP4'),b=testXMD.startMediaProgress('test.gif','GIF');const n=document.querySelectorAll('[data-xmd-gif-progress]').length;a.close();const remains=document.querySelector('[data-xmd-media-format=GIF]')!==null;b.close();return n===2&&remains&&!document.querySelector('[data-xmd-progress-stack]');}""")
         print('PASS simultaneous MP4 and animation progress cleanup',flush=True)
         browser.close()

if __name__ == "__main__":
    unittest.main()
