"""Test simulated IndexedDB/localStorage across fresh browser documents."""
from pathlib import Path
import base64, json, os, tempfile
from playwright.sync_api import sync_playwright
src=(Path(__file__).resolve().parents[1]/'chatgpt-toolkit.user.js').read_text()
html='''<!doctype html><style>main{width:650px;height:500px;margin:auto;overflow:auto}#prompt-textarea{width:620px;height:50px}</style><main><div data-message-role="user" data-message-id="a">ab</div><div data-message-role="assistant" data-message-id="b">answer</div><textarea id="prompt-textarea"></textarea></main>'''
with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
    exe=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'); browser=p.chromium.launch(executable_path=exe if Path(exe).exists() else None,args=['--no-sandbox','--disable-dev-shm-usage']);page=browser.new_page(viewport={'width':1440,'height':900},accept_downloads=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    loaded=False
    def load():
        global page, loaded
        state=page.evaluate("({store:[...window.__testStore],vocab:window.__disk})") if loaded else {'store':[], 'vocab':None}
        if loaded:
            page.close();page=browser.new_page(viewport={'width':1440,'height':900},accept_downloads=True);page.on('pageerror',lambda e:errors.append(str(e)))
        page.set_content(html);page.evaluate("""state=>{window.__testStore=new Map(state.store);window.__disk=state.vocab;window.__testPath='/c/test';Object.defineProperty(window,'indexedDB',{value:{open(){const req={};setTimeout(()=>{req.result={close(){},transaction(){const tx={objectStore(){return {get(){const r={result:window.__disk};setTimeout(()=>tx.oncomplete?.(),0);return r},put(v){window.__disk=v;setTimeout(()=>tx.oncomplete?.(),0);return {}},delete(){window.__disk=null;setTimeout(()=>tx.oncomplete?.(),0);return {}}}}};return tx;}};req.onsuccess?.()},0);return req}}})}""",state);page.add_script_tag(content=src.replace('location.pathname','window.__testPath').replace('localStorage.getItem','window.__testStore.get').replace('localStorage.setItem','window.__testStore.set'));page.wait_for_timeout(600);loaded=True
    def click(id):page.locator('#'+id).click()
    load();click('settings');page.locator('#theme').select_option('light');assert page.locator('#ov-chat-toolkit').get_attribute('data-theme')=='light';page.locator('#show-draft').uncheck();assert not page.locator('#draft').is_visible()
    vocab=Path(tmp)/'o200k_base.tiktoken';vocab.write_text('\n'.join(f'{base64.b64encode(bytes([i])).decode()} {i}' for i in range(256))+'\nYWI= 256\n');page.locator('#vocabFile').set_input_files(str(vocab));page.wait_for_timeout(500);assert "Saved locally" in page.locator("#tokenNote").inner_text();assert '257 entries loaded' in page.locator('#tokenNote').inner_text()
    # Drag the header and resize the actual dialog using pointer input.
    d=page.locator('#settingsDialog'); before=d.bounding_box(); head=d.locator('.head').bounding_box();page.mouse.move(head['x']+50,head['y']+10);page.mouse.down();page.mouse.move(head['x']+100,head['y']+25,steps=5);page.mouse.up(); moved=d.bounding_box();assert moved['x']>before['x']+35,(before,moved)
    grip=d.locator('.dialog-grip').bounding_box();page.mouse.move(grip['x']+8,grip['y']+8);page.mouse.down();page.mouse.move(grip['x']+68,grip['y']+8,steps=5);page.mouse.up();sized=d.bounding_box();assert sized['width']>moved['width']+40,(moved,sized)
    page.wait_for_timeout(1100);assert page.evaluate("JSON.parse(window.__testStore.get('override-chat-toolkit:recovery:v1')).entries.length")>=1
    with page.expect_download() as info:click('latestBackup')
    data=json.loads(Path(info.value.path()).read_text());assert data['prefs']['theme']=='light' and 'draft' in data['prefs']['hiddenFeatures'] and 'settingsDialog' in data['geometry']
    load();click('settings');d=page.locator('#settingsDialog');assert page.locator('#theme').input_value()=='light';assert not page.locator('#show-draft').is_checked();assert 'Saved locally' in page.locator('#tokenNote').inner_text();assert abs(d.bounding_box()['width']-sized['width'])<2 and abs(d.bounding_box()['x']-sized['x'])<2
    page.locator('#show-draft').check();click('settingsClose');page.locator('#prompt-textarea').fill('ab');assert '~1 tokens' in page.locator('#draft').inner_text();click('settings');click('forgetVocab');page.wait_for_function("document.querySelector('#ov-chat-toolkit').shadowRoot.getElementById('tokenNote').textContent.includes('No saved vocabulary')");load();click('settings');d=page.locator('#settingsDialog');assert '257 entries loaded' not in page.locator('#tokenNote').inner_text();assert page.locator('#tokenizer').input_value()=='estimate';click('resetGeometry');assert d.bounding_box()['width']<=601;assert not errors,errors;print('PASS simulated IndexedDB reload/removal, persisted themes and control visibility, pointer move/resize, geometry reload/reset, recovery download, no JS errors',flush=True);browser.close()
