"""Optional parity probe; requires tiktoken and official o200k vocabulary/cache.
Run with O200K_VOCAB=/path/o200k_base.tiktoken python tests/test_tokenizer_reference.py.
Fails explicitly on mismatch; does not assert that all Unicode inputs are equivalent.
"""
from pathlib import Path
import os, json
import tiktoken
from playwright.sync_api import sync_playwright
path=Path(os.environ['O200K_VOCAB']);vocab=path.read_text();enc=tiktoken.get_encoding('o200k_base')
src=(Path(__file__).resolve().parents[1]/'chatgpt-toolkit.user.js').read_text();src=src.rsplit('})();',1)[0]+"window.__probe=(v,ss)=>{vocab=parseVocab(v);prefs.tokenizer='bpe';return ss.map(estimate);};})();"
texts=['',' ','\n\n','Hello, world!','antidisestablishmentarianism','2 + 2 = 4','お誕生日おめでとう','你好，世界！','مرحبا بالعالم','é e\u0301','👩🏽‍💻','a\t b\r\n','def f(x):\n    return x**2\n','1234567890','<|endoftext|>',"I'm I'LL we've",'\u0085','\u00a0','const x = {a: 42};']
with sync_playwright() as p:
    exe=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium');b=p.chromium.launch(executable_path=exe if Path(exe).exists() else None,args=['--no-sandbox']);page=b.new_page();page.set_content('<main></main>');page.evaluate('window.__testStore=new Map()');page.add_script_tag(content=src.replace('localStorage.getItem','window.__testStore.get').replace('localStorage.setItem','window.__testStore.set'));actual=page.evaluate('([v,s])=>window.__probe(v,s)',[vocab,texts]);expected=[len(enc.encode_ordinary(t)) for t in texts];mismatches=[{'text':t,'browser':a,'reference':e} for t,a,e in zip(texts,actual,expected) if a!=e];print(json.dumps({'samples':len(texts),'matches':len(texts)-len(mismatches),'mismatches':mismatches},ensure_ascii=False,indent=2));b.close();assert not mismatches,'Reference tokenizer parity mismatch on sample corpus'
