"""Build and validate release assets offline."""
import argparse, hashlib, re, zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
NAME='chatgpt-toolkit'
def build(tag,repo,out):
    raw=(ROOT/f'{NAME}.user.js').read_bytes()
    header=re.match(r'// ==UserScript==\n.*?^// ==/UserScript==\n',raw.decode(),re.M|re.S)
    if not header: raise ValueError('Missing metadata')
    fields=dict(re.findall(r'^// @(\w+)\s+(.+)$',header.group(),re.M))
    v=fields.get('version','')
    if not re.fullmatch(r'\d+\.\d+\.\d+',v) or tag!='v'+v: raise ValueError('Tag/version mismatch')
    if not re.fullmatch(r'[A-Za-z0-9-]+/[A-Za-z0-9_.-]+',repo): raise ValueError('Invalid repository')
    base=f'https://github.com/{repo}/releases/latest/download/'
    for k,s in [('updateURL','.meta.js'),('downloadURL','.user.js')]:
        if fields.get(k)!=base+NAME+s: raise ValueError(f'{k} repository mismatch')
    if fields.get('name')!='ChatGPT Toolkit' or fields.get('namespace')!='local.override.chatgpt-toolkit': raise ValueError('Script identity changed')
    out.mkdir(parents=True,exist_ok=True)
    script=out/f'{NAME}.user.js'; meta=out/f'{NAME}.meta.js'; archive=out/f'{NAME}-{tag}.zip'
    script.write_bytes(raw); meta.write_bytes(header.group().encode())
    files=[ROOT/n for n in ['chatgpt-toolkit.user.js','README.md','CHANGELOG.md','TESTING.md','LICENSE','RELEASING.md','CONTRIBUTING.md','SECURITY.md','.gitignore','.gitattributes']]
    for folder in ['scripts','tests','.github','docs']:
        files.extend(p for p in (ROOT/folder).rglob('*') if p.is_file() and '__pycache__' not in p.parts and p.suffix!='.pyc')
    with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED) as z:
        for p in sorted(files): z.write(p,p.relative_to(ROOT))
    (out/'SHA256SUMS.txt').write_text(''.join(f'{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.name}\n' for p in [script,meta,archive]))
    print('Built',tag)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--tag',required=True);p.add_argument('--repo',required=True);p.add_argument('--output',type=Path,default=ROOT/'dist');a=p.parse_args();build(a.tag,a.repo,a.output)
