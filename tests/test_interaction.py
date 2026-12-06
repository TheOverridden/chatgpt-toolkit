"""Offline wheel, clipboard action and shortcut regression tests."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright
src=(Path(__file__).resolve().parents[1]/'chatgpt-toolkit.user.js').read_text()
with sync_playwright() as p:
    exe=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium');b=p.chromium.launch(executable_path=exe if Path(exe).exists() else None,args=['--no-sandbox','--disable-dev-shm-usage']);page=b.new_page(viewport={'width':1440,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content('<style>main{width:700px;margin:auto;height:600px;overflow:auto}#prompt-textarea{width:650px;height:50px}.msg{height:260px}</style><main>'+''.join(f'<article><div class="msg" data-message-role="assistant" data-message-id="a{i}"><p><strong>Message {i}</strong></p></div></article>' for i in range(10))+'<textarea id="prompt-textarea"></textarea></main>');page.evaluate("window.__testPath='/c/test';window.__testStore=new Map();window.__copied='';Object.defineProperty(navigator,'clipboard',{value:{writeText:async s=>{window.__copied=s}}});");page.add_script_tag(content=src.replace('location.pathname','window.__testPath').replace('localStorage.getItem','window.__testStore.get').replace('localStorage.setItem','window.__testStore.set'));page.wait_for_timeout(400)
    page.locator('[data-ov-copy]').first.click();page.wait_for_timeout(100);assert '**Message 0**' in page.evaluate('window.__copied')
    page.locator('#wheel').check();page.mouse.move(700,250);page.mouse.wheel(0,300);page.wait_for_timeout(500);assert page.locator('main').evaluate('(e)=>e.scrollTop')>100;page.mouse.wheel(0,-300);page.wait_for_timeout(500);assert page.locator('main').evaluate('(e)=>e.scrollTop')<20
    page.keyboard.press('Alt+Shift+N');assert page.locator('#nav').is_visible();page.keyboard.press('Escape');assert not page.locator('#nav').is_visible();assert not errors,errors;print('PASS Markdown clipboard action (stub), wheel easing and direction reversal, navigator shortcut and Escape');b.close()
