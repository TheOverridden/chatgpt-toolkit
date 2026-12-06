"""Offline advanced navigation and note privacy regression fixture."""
from pathlib import Path
import json, os, tempfile
from playwright.sync_api import sync_playwright
SRC=(Path(__file__).resolve().parents[1]/'chatgpt-toolkit.user.js').read_text()
HTML='''<style>body{margin:0}main{width:700px;margin:auto}#sc{height:560px;overflow:auto;position:relative}article{min-height:310px}.msg{min-height:240px}.markdown{width:620px}#prompt-textarea{width:650px;height:50px}</style><main><div id="sc" data-scroll-root>'''+''.join(f'<article data-testid="conversation-turn-{i+1}"><div class="msg" data-message-role="{("assistant" if i%2 else "user")}" data-message-id="m{i}"><div class="markdown"><p>Message {i+1}</p></div></div></article>' for i in range(12))+'''</div><textarea id="prompt-textarea"></textarea></main>'''
NOTE_KEY='override-chat-toolkit:annotations:v1'
SECRET='private fixture annotation <not HTML>'
with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
    exe=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium')
    browser=p.chromium.launch(executable_path=exe if Path(exe).exists() else None,args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':1440,'height':900},accept_downloads=True)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('dialog',lambda d:d.accept())
    def load(state):
        page.set_content(HTML)
        page.evaluate("state=>{window.__testStore=new Map(state);window.__testPath='/c/nav'}",state)
        page.add_script_tag(content=SRC.replace('location.pathname','window.__testPath').replace('localStorage.getItem','window.__testStore.get').replace('localStorage.setItem','window.__testStore.set'))
        page.wait_for_timeout(600)
    def click(id):page.locator('#'+id).click()
    def center(i):
        page.locator(f'[data-message-id="m{i}"]').evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})")
        page.wait_for_timeout(350)
    def near_center(i):
        return page.locator(f'[data-message-id="m{i}"]').evaluate("e=>{const a=e.getBoundingClientRect(),b=document.querySelector('#sc').getBoundingClientRect();return Math.abs((a.top+a.bottom-b.top-b.bottom)/2)<100}")
    load([])
    center(4);click('nextPrompt');page.wait_for_timeout(450);assert near_center(6),'next prompt did not land'
    click('previousPrompt');page.wait_for_timeout(450);assert near_center(4),'previous prompt did not land'
    for action,target in [('previousPrompt',2),('previousPrompt',0),('nextPrompt',2),('nextPrompt',4),('previousPrompt',2)]:
        click(action);page.wait_for_timeout(650)
        if target==0:assert page.locator('#sc').evaluate('e=>e.scrollTop')<100
        else:assert near_center(target),(action,target)
    click('navigator');click('navmap')
    assert page.locator('.map-marker').count()==12
    assert 'partial index' in page.locator('#navnote').inner_text()
    assert page.locator('.map-marker[data-visible=true]').count()>0
    page.locator('.map-marker[data-message-id="assistant:m9"]').click();page.wait_for_timeout(350);assert near_center(9)
    print('PASS prompt stepping and minimap jump/viewport',flush=True)
    # Open using the documented keyboard shortcut and run a filtered command.
    page.keyboard.press('Control+Alt+P');assert page.locator('#paletteDialog').is_visible()
    page.locator('#commandQuery').fill('conversation minimap');assert page.locator('#commandResults button').count()==1
    page.keyboard.press('Enter');assert page.locator('#nav').is_visible() and page.locator('#navmap').get_attribute('aria-pressed')=='true'
    page.keyboard.press('Escape');assert not page.locator('#nav').is_visible()
    click('palette');page.locator('#commandQuery').fill('zzzzzz');assert 'No matching' in page.locator('#commandResults').inner_text();page.keyboard.press('Escape');assert not page.locator('#paletteDialog').is_visible()
    page.evaluate("document.addEventListener('keydown',e=>{if(e.key==='Enter')window.__hostEnter=(window.__hostEnter||0)+1},true)")
    click('palette');page.locator('#commandQuery').fill('go to bottom');page.keyboard.press('Enter')
    assert not page.locator('#paletteDialog').is_visible() and page.evaluate('window.__hostEnter||0')==0
    page.wait_for_timeout(1400)
    click('palette');page.locator('#commandQuery').fill('settings');click('commandRun')
    assert page.locator('#settingsDialog').is_visible();click('settingsClose')
    click('palette');page.locator('#commandQuery').fill('minimap');page.locator('#commandResults button').first.click()
    assert page.locator('#nav').is_visible();click('navclose')
    print('PASS command search, keyboard execution and dismissal, Run button and click',flush=True)
    # Store one note; it must not enter message text or exports/backups.
    click('navigator');click('navoutline')
    page.locator('#navresults .nav-item').nth(4).get_by_role('button',name='Note',exact=True).click()
    page.locator('#noteText').fill(SECRET);click('noteSave')
    click('navnotes');assert page.locator('#navresults .nav-item').count()==1
    assert SECRET in page.locator('#navresults').inner_text()
    click('navsearch');page.locator('#query').fill('fixture annotation');assert page.locator('#navresults .nav-item').count()==1
    click('navmap');assert 'N' in page.locator('.map-marker[data-message-id="user:m4"] .map-flags').inner_text()
    click('navclose');click('settings')
    with page.expect_download() as info:click('backup')
    assert SECRET not in Path(info.value.path()).read_text()
    click('settingsClose');page.locator('#format').select_option('json')
    with page.expect_download(timeout=45000) as info:click('export')
    data=json.loads(Path(info.value.path()).read_text())
    assert data['messageCount']==12 and SECRET not in json.dumps(data)
    assert json.loads(page.evaluate("k=>window.__testStore.get(k)",NOTE_KEY))['/c/nav']['user:m4']==SECRET
    page.wait_for_timeout(700)
    print('PASS local notes, search, map flag, export and backup exclusion',flush=True)
    # A fresh browser document with the same simulated storage restores notes.
    state=page.evaluate('[...window.__testStore]')
    page.close()
    page=browser.new_page(viewport={'width':1440,'height':900},accept_downloads=True)
    page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
    load(state);click('navigator');click('navnotes');assert SECRET in page.locator('#navresults').inner_text()
    page.evaluate("window.__testPath='/c/other'");page.wait_for_timeout(1400)
    click('navigator');click('navnotes');assert 'No matching' in page.locator('#navresults').inner_text()
    page.evaluate("window.__testPath='/c/nav'");page.wait_for_timeout(1400)
    click('navigator');click('navnotes')
    page.locator('#navresults .nav-item').first.get_by_role('button',name='Note',exact=True).click();click('noteDelete')
    assert 'No matching' in page.locator('#navresults').inner_text()
    assert json.loads(page.evaluate("k=>window.__testStore.get(k)",NOTE_KEY))=={}
    # Rich content and multiline composer may occupy more of the right gutter.
    click('navclose')
    center(0)
    page.evaluate("""()=>{const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.id='wide-diagram';svg.setAttribute('width','950');svg.setAttribute('height','80');document.querySelector('[data-message-id=m0]').append(svg)}""")
    page.wait_for_timeout(1000)
    assert page.locator('#ov-chat-toolkit .panel').evaluate("""p=>{const a=p.getBoundingClientRect(),b=document.querySelector('#wide-diagram').getBoundingClientRect();return getComputedStyle(p.getRootNode().host).visibility==='hidden'||a.left>=b.right}""")
    page.evaluate("""()=>{document.querySelector('#wide-diagram').remove();const e=document.querySelector('#prompt-textarea'),wrap=document.createElement('div');wrap.id='tall-composer';wrap.style.cssText='width:850px;height:460px;position:relative;left:120px';e.before(wrap);wrap.append(e)}""")
    page.wait_for_timeout(1000)
    assert page.locator('#ov-chat-toolkit .panel').evaluate("""p=>{const a=p.getBoundingClientRect(),b=document.querySelector('#tall-composer').getBoundingClientRect();return getComputedStyle(p.getRootNode().host).visibility==='hidden'||a.left>=b.right}""")
    print('PASS wide diagram and tall composer gutter bounds',flush=True)
    page.evaluate("window.__testPath='/';document.querySelector('#sc').replaceChildren()");page.wait_for_timeout(1400)
    assert not page.locator('#ov-chat-toolkit').is_visible()
    assert not errors,errors
    print('PASS simulated note reload, route isolation, deletion and empty-chat visibility',flush=True)
    browser.close()
