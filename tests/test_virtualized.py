"""Simulated lazy-rendered timeline, compact dock, and verification warning fixture."""
from pathlib import Path
import json,os,tempfile
from playwright.sync_api import sync_playwright
SRC=(Path(__file__).resolve().parents[1]/'chatgpt-toolkit.user.js').read_text()
HTML='''<style>body{margin:0}main{width:700px;margin:auto}#sc{height:70vh;overflow-y:auto;position:relative}#timeline{height:4400px;position:relative}article{position:absolute;left:0;right:0;height:220px}.markdown{width:620px}#prompt-textarea{width:650px;height:50px}</style><main><div id="sc" data-scroll-root><div id="timeline"></div></div><textarea id="prompt-textarea"></textarea></main><script>const s=document.getElementById('sc'),t=document.getElementById('timeline');let old='';function render(){let a=Math.max(0,Math.floor(s.scrollTop/220)-1),b=Math.min(20,Math.ceil((s.scrollTop+s.clientHeight)/220)+1),sig=a+':'+b;if(sig===old)return;old=sig;t.innerHTML=Array.from({length:b-a},(_,j)=>{let i=j+a,role=[0,12,18].includes(i)?'user':'assistant';return `<article data-testid="conversation-turn-${i+1}" style="top:${i*220}px"><div data-message-role="${role}" data-message-id="m${i}"><div class="markdown"><p>Message ${i+1} needle${i+1}</p></div></div></article>`;}).join('');}s.addEventListener('scroll',render);render();</script>'''
with sync_playwright() as p,tempfile.TemporaryDirectory() as tmp:
    exe=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium');b=p.chromium.launch(executable_path=exe if Path(exe).exists() else None,args=['--no-sandbox','--disable-dev-shm-usage']);page=b.new_page(viewport={'width':1440,'height':900},accept_downloads=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept());page.set_content(HTML);page.evaluate("window.__testPath='/c/virtual';window.__testStore=new Map();");page.add_script_tag(content=SRC.replace('location.pathname','window.__testPath').replace('localStorage.getItem','window.__testStore.get').replace('localStorage.setItem','window.__testStore.set'));page.wait_for_timeout(500)
    # No full index yet: next prompt is beyond the current virtualized window.
    assert page.locator('[data-message-id="m12"]').count()==0
    page.locator('#nextPrompt').click()
    page.locator('[data-message-id="m12"]').wait_for(timeout=18000)
    page.wait_for_timeout(1300)
    assert page.locator('#sc').evaluate('e=>e.scrollTop')>1900
    page.locator('#previousPrompt').click()
    page.locator('[data-message-id="m0"]').wait_for(timeout=18000)
    page.wait_for_timeout(1300)
    assert page.locator('#sc').evaluate('e=>e.scrollTop')<220
    page.locator('#nextPrompt').click();page.locator('[data-message-id="m12"]').wait_for(timeout=24000);page.wait_for_timeout(1600)
    page.locator('#nextPrompt').click();page.locator('[data-message-id="m18"]').wait_for(timeout=24000);page.wait_for_timeout(1600)
    assert page.locator('#sc').evaluate('e=>e.scrollTop')>3000
    page.locator('#previousPrompt').click();page.locator('[data-message-id="m12"]').wait_for(timeout=24000);page.wait_for_timeout(1600)
    assert 1900<page.locator('#sc').evaluate('e=>e.scrollTop')<2900
    print('PASS repeated bidirectional prompt stepping across unloaded turns without a scan',flush=True)
    page.locator('#format').select_option('json');
    with page.expect_download(timeout=45000) as info:page.locator('#export').click()
    path=Path(tmp)/'virtual.json';info.value.save_as(path);d=json.loads(path.read_text());assert d['messageCount']==20 and [r['turn'] for r in d['messages']]==list(range(1,21)),d;assert not d['warning'],d['warning'];page.wait_for_timeout(500)
    page.locator('#sc').evaluate('e=>e.scrollTop=2200');page.wait_for_timeout(500)
    page.evaluate("window.__jumpScroll=[];document.querySelector('#sc').addEventListener('scroll',e=>window.__jumpScroll.push(e.target.scrollTop))")
    page.locator('#navigator').click();page.locator('#navsearch').click();page.locator('#query').fill('needle20');page.locator('#navresults .nav-item button').first.click();page.wait_for_timeout(10000);assert page.locator('[data-message-id="m19"]').count()==1;assert all(x>=2100 for x in page.evaluate('window.__jumpScroll')), 'forward jump unexpectedly restarted near top'
    print('PASS 20/20 virtualized scan and jump to unloaded message',flush=True)
    page.set_viewport_size({'width':950,'height':900});page.wait_for_timeout(650);panel=page.locator('#ov-chat-toolkit .panel');assert panel.evaluate("e=>e.classList.contains('slim')&&!e.classList.contains('compact')"),panel.get_attribute('class');assert panel.bounding_box()['width']<150
    page.set_viewport_size({'width':1440,'height':900});page.wait_for_timeout(650);assert not panel.evaluate("e=>e.classList.contains('slim')")
    print('PASS adaptive slim and normal widths',flush=True)
    # Repeated message IDs are detected in an intentionally broken layout.
    page.evaluate("window.__testPath='/c/duplicate';document.querySelector('#sc').innerHTML='<article data-testid=conversation-turn-1><div data-message-role=user data-message-id=dup>A</div></article><article data-testid=conversation-turn-2><div data-message-role=user data-message-id=dup>B</div></article>';document.querySelector('#sc').style.height='300px';")
    page.wait_for_timeout(650);page.locator('#preview').click();page.locator('#exportDialog').wait_for(state='visible',timeout=30000);assert 'Duplicate message IDs' in page.locator('#verification').inner_text();assert not errors,errors;print('PASS duplicate-ID verification warning',flush=True);b.close()
