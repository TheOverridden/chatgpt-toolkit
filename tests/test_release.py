import hashlib,re,subprocess,sys,tempfile,zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
source=(ROOT/'chatgpt-toolkit.user.js').read_bytes()
v=re.search(rb'^// @version\s+(\S+)',source,re.M).group(1).decode()
repo=re.search(rb'^// @homepageURL\s+https://github.com/(\S+)',source,re.M).group(1).decode()
assert b'\r\n' not in source, 'Userscript must use LF line endings'
assert f'ChatGPT Toolkit {v}'.encode() in source and f'Toolkit {v}'.encode() in source
with tempfile.TemporaryDirectory() as tmp:
    out=Path(tmp); cmd=[sys.executable,str(ROOT/'scripts/build_release.py'),'--repo',repo,'--output',tmp,'--tag']
    subprocess.run(cmd+['v'+v],check=True)
    assert (out/'chatgpt-toolkit.user.js').read_bytes()==source
    meta=(out/'chatgpt-toolkit.meta.js').read_bytes();assert source.startswith(meta) and meta.endswith(b'// ==/UserScript==\n') and b'(() =>' not in meta
    for line in (out/'SHA256SUMS.txt').read_text().splitlines():
        digest,name=line.split('  ');assert hashlib.sha256((out/name).read_bytes()).hexdigest()==digest
    with zipfile.ZipFile(out/f'chatgpt-toolkit-v{v}.zip') as z:
        assert z.read('.gitattributes') == (ROOT/'.gitattributes').read_bytes()
        assert z.testzip() is None and z.read('chatgpt-toolkit.user.js')==source and '.github/workflows/release.yml' in z.namelist()
    assert subprocess.run(cmd+['v0.0.0'],capture_output=True).returncode!=0
    wrong=cmd.copy();wrong[wrong.index(repo)]='other/wrong';assert subprocess.run(wrong+['v'+v],capture_output=True).returncode!=0
print('PASS metadata, ZIP, checksums, tag and repository validation')
