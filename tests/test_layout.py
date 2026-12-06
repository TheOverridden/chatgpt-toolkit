"""Dialog alignment and responsive overflow checks using offline Chromium."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright
src=(Path(__file__).resolve().parents[1]/'chatgpt-toolkit.user.js').read_text()
with sync_playwright() as p:
    exe=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium')
    b=p.chromium.launch(executable_path=exe if Path(exe).exists() else None,args=['--no-sandbox','--disable-dev-shm-usage'])
    page=b.new_page(viewport={'width':1440,'height':900})
    page.set_content('<style>body{margin:0}main{width:min(650px,65vw);margin:auto;height:65vh;overflow:auto}#prompt-textarea{width:95%;height:50px}</style><main><article><div data-message-role="assistant" data-message-id="a">A long sample message with some text.</div></article><textarea id="prompt-textarea"></textarea></main>')
    page.evaluate("window.__testPath='/c/test';window.__testStore=new Map()")
    page.add_script_tag(content=src.replace('location.pathname','window.__testPath').replace('localStorage.getItem','window.__testStore.get').replace('localStorage.setItem','window.__testStore.set'))
    page.wait_for_timeout(400)
    root=page.locator('#ov-chat-toolkit')
    def box(id):return page.locator('#'+id).bounding_box()
    def aligned(ids,axis):
        vals=[box(i)[axis] for i in ids];assert max(vals)-min(vals)<1.1, (ids,axis,vals)
    for w,h in [(1440,900),(1024,768),(768,600),(480,640),(360,640),(300,500)]:
        page.set_viewport_size({'width':w,'height':h});page.wait_for_timeout(200)
        root.evaluate("e=>e.shadowRoot.getElementById('settings').click()")
        aligned(['remember','alwaysPreview','shortcuts'],'x');aligned(['toggleKey','navKey','exportKey','collapseKey'],'x');aligned(['toggleKey','navKey','exportKey','collapseKey'],'width')
        if w>330:aligned(['backup','clearPositions'],'x');aligned(['restore','diagnose'],'x');aligned(['backup','restore'],'y');aligned(['clearPositions','diagnose'],'y')
        for id in ['settingsDialog','exportDialog','nav']:
            root.evaluate("(e,id)=>{for(const i of ['settingsDialog','exportDialog','nav'])e.shadowRoot.getElementById(i).hidden=i!==id;if(id==='nav')e.shadowRoot.getElementById('navigator').click()}",id)
            d=box(id); assert d['x']>=-1 and d['x']+d['width']<=w+1 and d['y']+d['height']<=h+1,(w,h,id,d)
            assert page.locator('#'+id).evaluate('(e)=>e.scrollWidth<=e.clientWidth+1'),(w,id)
            if id!='nav':assert page.locator('#'+id+' .formbody').evaluate('(e)=>e.scrollWidth<=e.clientWidth+1'),(w,id,'formbody')
        print(f'PASS {w}x{h}: checkbox/key alignment, action grid, all dialog bounds',flush=True)
    b.close()
