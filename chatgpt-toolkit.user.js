// ==UserScript==
// @name         ChatGPT Toolkit
// @namespace    local.override.chatgpt-toolkit
// @version      1.2.2
// @description  Local navigation, bookmarks, token estimates and best-effort text/image exports.
// @match        https://chatgpt.com/*
// @match        https://chat.openai.com/*
// @homepageURL  https://github.com/TheOverridden/chatgpt-toolkit
// @supportURL   https://github.com/TheOverridden/chatgpt-toolkit/issues
// @updateURL    https://github.com/TheOverridden/chatgpt-toolkit/releases/latest/download/chatgpt-toolkit.meta.js
// @downloadURL  https://github.com/TheOverridden/chatgpt-toolkit/releases/latest/download/chatgpt-toolkit.user.js
// @license      MIT
// @grant        none
// @run-at       document-idle
// @noframes
// ==/UserScript==

(() => {
  'use strict';
  const LEGACY = '[data-message-author-role="user"], [data-message-author-role="assistant"]';
  const UNITS = ['data-content-search-unit-key','data-chatgpt-search-unit-key'].flatMap(a => ['user','assistant'].map(r => `[${a}$=":${r}"]`)).join(',');
  const LIST = '[data-message-role="user"], [data-message-role="assistant"]';
  const SHELL = '[data-turn="user"], [data-turn="assistant"]';
  const ROLE = [UNITS, LIST, LEGACY, SHELL].join(',');
  const TURN = '[data-turn-id], [data-testid^="conversation-turn-"], [data-turn-key]';
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const prefsKey = 'override-chat-toolkit:v1';
  let prefs = { autoCollapse: false, wheel: false, format: 'md', scrollMemory: true, shortcuts: true, toggleKey: 'K', navKey: 'N', exportKey: 'E', collapseKey: 'C', preview: false, tokenizer: 'estimate', theme: 'dark', autoBackup: true, hiddenFeatures: [], dialogMemory: true };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem(prefsKey) || '{}')); } catch (_) {}
  function savePrefs() { try { localStorage.setItem(prefsKey, JSON.stringify(prefs)); queueBackup(); } catch (_) { say('Settings could not be saved. Check browser storage.'); } }
  let route = location.pathname, exporting = false, cancelled = false, pending = false;
  let collapsed = new Set(), expanded = new Set(), observed = new Map(), roles = new Map();
  let indexed = [], indexComplete = false, scanMode = 'export', indexWarning = '';
  const bookmarkKey = 'override-chat-toolkit:bookmarks:v1';
  let bookmarks = {};
  try { bookmarks = JSON.parse(localStorage.getItem(bookmarkKey) || '{}') || {}; } catch (_) {}
  const namesKey='override-chat-toolkit:bookmark-names:v1', positionsKey='override-chat-toolkit:positions:v1';
  function readObject(k){try{const x=JSON.parse(localStorage.getItem(k)||'{}');return x && typeof x==='object'&&!Array.isArray(x)?x:{};}catch(_){return {};}}
  function store(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true;}catch(_){return false;}}
  let names=readObject(namesKey),positions=readObject(positionsKey);
  const notesKey='override-chat-toolkit:annotations:v1';
  let annotations=readObject(notesKey),noteTarget=null,noteFromNav=false;
  const noteFor=id=>typeof annotations[route]?.[id]==='string'?annotations[route][id]:'';
  function closeAdvanced(){ $('paletteDialog').hidden=true;$('noteDialog').hidden=true;noteTarget=null; }
  function saveNote(id,value){
    if(!route.includes('/c/')||route!==location.pathname||! /^(user|assistant):/.test(id))return false;
    const entries={...(annotations[route]||{})};
    if(value.trim())entries[id]=value.trim().slice(0,2000);else delete entries[id];
    const next={...annotations};if(Object.keys(entries).length)next[route]=entries;else delete next[route];
    if(!store(notesKey,next))return false;annotations=next;return true;
  }
  const geometryKey='override-chat-toolkit:geometry:v1', recoveryKey='override-chat-toolkit:recovery:v1';
  let geometry=readObject(geometryKey), backupTimer=0;
  function snapshot(){return {version:1,prefs,bookmarks,names,positions,geometry};}
  function recoverySnapshot(force=false){if(!force&&!prefs.autoBackup)return false;try{const old=readObject(recoveryKey), data=JSON.parse(JSON.stringify(snapshot()));const entries=Array.isArray(old.entries)?old.entries:[];if(JSON.stringify(entries[0]?.data)===JSON.stringify(data))return true;const next=[{at:Date.now(),data},...entries].slice(0,3);return store(recoveryKey,{entries:next});}catch(_){return false;}}
  function queueBackup(){clearTimeout(backupTimer);if(prefs.autoBackup)backupTimer=setTimeout(()=>recoverySnapshot(),900);}

  const markName=id=>names[route]?.[id]||'';
  function renameMark(id){const value=prompt('Bookmark name (blank resets name):',markName(id));if(value===null)return;if(!marks().includes(id))toggleMark(id);names[route] ||= {};if(value.trim())names[route][id]=value.trim().slice(0,120);else delete names[route][id];store(namesKey,names);queueBackup();renderNavigator();}
  const marks = () => Array.isArray(bookmarks[route]) ? bookmarks[route] : [];
  function toggleMark(id) {
    const list = marks(); bookmarks[route] = list.includes(id) ? list.filter(x=>x!==id) : [...list,id];
    try { localStorage.setItem(bookmarkKey, JSON.stringify(bookmarks)); } catch (_) { say('Bookmark storage unavailable; session only.'); }
    if(list.includes(id) && names[route]){delete names[route][id];store(namesKey,names);} renderNavigator(); schedule();queueBackup();
  }
  const main = () => document.querySelector('[data-app-action-timeline-scroll][role="region"]') || document.querySelector('[data-conversation-transcript]') || document.querySelector('main') || document.body;
  let layout = 'none';
  function messages() {
    const root = main();
    for (const [name, selector] of [['current',UNITS],['transcript',LIST],['legacy',LEGACY],['turn',SHELL]]) {
      const nodes = [...root.querySelectorAll(selector)].filter(n => !n.parentElement?.closest(selector) && !n.closest('[inert],[hidden],[data-app-action-timeline-scroll][role="presentation"]') && (n.textContent.trim() || n.querySelector('img')));
      if (nodes.length) { layout = name; return nodes; }
    }
    layout = 'none'; return [];
  }
  function role(n) {
    return n.getAttribute('data-message-author-role') || n.getAttribute('data-message-role') || n.getAttribute('data-turn') || (n.getAttribute('data-content-search-unit-key') || n.getAttribute('data-chatgpt-search-unit-key') || '').split(':').pop();
  }
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
  function key(n) {
    const turn = n.closest(TURN);
    const ids = (n.getAttribute('data-chatgpt-search-message-ids') || '').match(/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/gi);
    const id = n.getAttribute('data-message-id') || n.querySelector('[data-message-id]')?.getAttribute('data-message-id') || ids?.[0] || n.id || turn?.getAttribute('data-turn-id') || turn?.getAttribute('data-turn-key') || turn?.getAttribute('data-testid');
    return `${role(n)}:${id || 'fallback-' + hash(n.textContent.trim())}`;
  }
  function turnIndex(n) { const match = n.closest('[data-testid^="conversation-turn-"]')?.getAttribute('data-testid')?.match(/(\d+)$/); return match ? Number(match[1]) : null; }

  let vocab=null, tokenCache=new Map(), tokenRevision=0;
  const encoder=new TextEncoder();
  let vocabState='No saved vocabulary', vocabGeneration=0;
  function vocabDB(){return new Promise((resolve,reject)=>{try{const r=indexedDB.open('override-chat-toolkit-tokenizer',1);r.onupgradeneeded=()=>r.result.createObjectStore('files');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error||Error('Storage unavailable'));r.onblocked=()=>reject(Error('Vocabulary storage blocked'));}catch(e){reject(e);}});}
  async function vocabStorage(action,value){const db=await vocabDB();try{return await new Promise((resolve,reject)=>{const tx=db.transaction('files',action==='get'?'readonly':'readwrite'), os=tx.objectStore('files');const r=action==='get'?os.get('o200k'):action==='put'?os.put(value,'o200k'):os.delete('o200k');tx.oncomplete=()=>resolve(r.result);tx.onerror=tx.onabort=()=>reject(tx.error||Error('Vocabulary storage failed'));});}finally{db.close();}}
  async function restoreVocab(){const gen=vocabGeneration;try{const text=await vocabStorage('get');if(gen!==vocabGeneration)return;if(typeof text==='string'){if(text.length>8*1024*1024)throw Error('Saved vocabulary too large');vocab=parseVocab(text);vocabState='Saved locally';resetTokenCounts();}}catch(e){if(gen===vocabGeneration)vocabState='Saved vocabulary unavailable: '+e.message;}if(gen===vocabGeneration)updateTokenNote();}
  function updateTokenNote(){ $('tokenNote').textContent=tokenMethod()+(vocab?` · ${vocab.size.toLocaleString()} entries loaded`:'')+' · '+vocabState; }

  // o200k_base pre-tokenization; JS Unicode regex approximates Python regex semantics.
  const tokenPattern= /[^\r\n\p{L}\p{N}]?[\p{Lu}\p{Lt}\p{Lm}\p{Lo}\p{M}]*[\p{Ll}\p{Lm}\p{Lo}\p{M}]+(?:'[sS]|'[tT]|'[rR][eE]|'[vV][eE]|'[mM]|'[lL][lL]|'[dD])?|[^\r\n\p{L}\p{N}]?[\p{Lu}\p{Lt}\p{Lm}\p{Lo}\p{M}]+[\p{Ll}\p{Lm}\p{Lo}\p{M}]*(?:'[sS]|'[tT]|'[rR][eE]|'[vV][eE]|'[mM]|'[lL][lL]|'[dD])?|\p{N}{1,3}| ?[^\s\p{L}\p{N}]+[\r\n/]*|\s*[\r\n]+|\s+(?!\S)|\s+/gu;
  function parseVocab(text){const map=new Map(),ranks=new Set();for(const line of text.trim().split(/\r?\n/)){const m=line.match(/^([A-Za-z0-9+/=]+) (\d+)$/);if(!m)throw Error('Invalid tiktoken rank line');const bytes=atob(m[1]),rank=Number(m[2]);if(!bytes.length||map.has(bytes)||ranks.has(rank)||!Number.isSafeInteger(rank)||rank<0)throw Error('Invalid duplicate/rank');map.set(bytes,rank);ranks.add(rank);}for(let i=0;i<256;i++)if(!map.has(String.fromCharCode(i)))throw Error('Vocabulary missing base bytes');return map;}
  function bpeCount(piece,map){const bytes=encoder.encode(piece);if(bytes.length>4096)return null;const parts=Array.from(bytes,x=>String.fromCharCode(x));const whole=parts.join('');if(map.has(whole))return 1;while(parts.length>1){let best=Infinity,index=-1;for(let i=0;i<parts.length-1;i++){const rank=map.get(parts[i]+parts[i+1]);if(rank!==undefined&&rank<best){best=rank;index=i;}}if(index<0)break;parts.splice(index,2,parts[index]+parts[index+1]);}return parts.length;}
  function approximate(s){let total=0;for(const x of s.match(/\p{L}+(?:['’]\p{L}+)?|\p{N}+|[^\s\p{L}\p{N}]|\s+/gu)||[]){if(/^\s+$/.test(x))total+=x.length>1?Math.ceil(x.length/4):0;else if(/^\d+$/.test(x))total+=Math.ceil(x.length/3);else if(/^[A-Za-z]+(?:'[A-Za-z]+)?$/.test(x))total+=Math.max(1,Math.ceil(x.length/5));else if(/^[\x00-\x7f]$/.test(x))total+=.7;else total+=Math.max(1,encoder.encode(x).length/3);}return s.trim()?Math.max(1,Math.round(total)):0;}
  function estimate(s){if(!s.length)return 0;if(!vocab||prefs.tokenizer!=='bpe')return approximate(s);let count=0,covered=0;for(const m of s.matchAll(tokenPattern)){if(m.index>covered)count+=approximate(s.slice(covered,m.index));covered=m.index+m[0].length;let n=tokenCache.get(m[0]);if(n===undefined){n=bpeCount(m[0],vocab)??approximate(m[0]);if(tokenCache.size>=10000)tokenCache.clear();tokenCache.set(m[0],n);}count+=n;}if(covered<s.length)count+=approximate(s.slice(covered));return count;}
  function tokenMethod(){return vocab&&prefs.tokenizer==='bpe'?'Local o200k-style BPE (approximate pre-tokenization)':'Heuristic estimate';}
  function resetTokenCounts(){tokenRevision++;tokenCache.clear();observed.clear();roles.clear();for(const r of indexed){r.estimatedTokens=estimate(r.text);observed.set(r.id,r.estimatedTokens);roles.set(r.id,r.role);}schedule();renderNavigator();}
  function clean(n) {
    const body = role(n) === 'user' ? n.querySelector('[data-user-message-bubble], [data-testid="collapsible-user-message-content"]') : n.querySelector('[data-response-body]');
    const original = body || n, clone = original.cloneNode(true);
    const clonedImages=clone.querySelectorAll('img');
    [...original.querySelectorAll('img')].forEach((im,i)=>{const target=clonedImages[i]; if(target && im.currentSrc) target.setAttribute('src',im.currentSrc);});
    // Extract accessible TeX before stripping aria-hidden presentation trees.
    clone.querySelectorAll('.katex, math').forEach(e=>{
      if (!e.isConnected && !clone.contains(e)) return;
      const tex=e.querySelector('annotation[encoding="application/x-tex"]')?.textContent;
      if(tex){const span=document.createElement('span');const display=!!e.closest('.katex-display,math[display="block"]');span.textContent=display?'\n\n$$\n'+tex+'\n$$\n\n':'$'+tex+'$';e.replaceWith(span);}
    });
    clone.querySelectorAll('[data-ov-control], script, style, svg, noscript, input, textarea, [aria-hidden="true"], .sr-only, [data-message-attribution], [data-conversation-role], [data-message-actions], [data-message-content-controls], [data-testid*="copy-button"]').forEach(e => e.remove());
    clone.querySelectorAll('button, [role="button"]').forEach(e => {
      if (e.matches('[data-user-message-bubble]') || e.querySelector('img, p, pre, [data-markdown-text-style]')) e.replaceWith(...e.childNodes);
      else e.remove();
    });
    return clone;
  }
  function fence(s) { const longest = Math.max(0, ...((s.match(/`+/g) || []).map(x => x.length))); return '`'.repeat(Math.max(3, longest + 1)); }
  function safeLink(raw) { if (!raw) return ''; try { const u = new URL(raw, location.origin); return ['http:', 'https:'].includes(u.protocol) ? u.href : ''; } catch (_) { return ''; } }
  function md(n, depth = 0) {
    if (n.nodeType === 3) return n.nodeValue;
    if (n.nodeType !== 1) return '';
    const tag = n.tagName.toLowerCase();
    const children = () => [...n.childNodes].map(c => md(c, depth + 1)).join('');
    if (tag === 'pre') {
      const c = n.querySelector('code') || n;
      const lang = (c.className?.match?.(/(?:language|lang)-([\w+#.-]+)/) || [])[1] || '';
      const code = c.textContent.replace(/\n$/, ''); const f = fence(code);
      return `\n\n${f}${lang}\n${code}\n${f}\n\n`;
    }
    if (tag === 'code') { const t = n.textContent; const f = '`'.repeat(Math.max(1, ...((t.match(/`+/g) || []).map(x => x.length + 1)))); return f + (t.includes('`') ? ` ${t} ` : t) + f; }
    if (tag === 'br') return '\n';
    if (tag === 'hr') return '\n\n---\n\n';
    if (tag === 'img') { const alt = (n.getAttribute('alt') || 'image').replace(/[\[\]]/g, ''); return n.hasAttribute('data-ov-image-index') ? `[Image: ${alt}]{OVIMG:${n.getAttribute('data-ov-image-index')}}` : `[Image: ${alt}]`; }
    if (tag === 'a') { const t = children().trim(); const href = safeLink(n.getAttribute('href')); return href ? `[${t || href}](<${href}>)` : t; }
    if (tag === 'table') {
      const rows = [...n.querySelectorAll('tr')].map(r => [...r.cells].map(c => md(c).trim().replace(/\|/g, '\\|').replace(/\n+/g, ' ')));
      if (!rows.length) return '';
      const width = Math.max(...rows.map(r => r.length));
      const row = r => '| ' + Array.from({ length: width }, (_, i) => r[i] || '').join(' | ') + ' |';
      return '\n\n' + [row(rows[0]), row(Array(width).fill('---')), ...rows.slice(1).map(row)].join('\n') + '\n\n';
    }
    if (tag === 'ul' || tag === 'ol') {
      const start = Number(n.getAttribute('start') || 1);
      return '\n' + [...n.children].filter(c => c.tagName === 'LI').map((c,i) => {
        const nested = [...c.childNodes].map(x => md(x, depth + 1)).join('').trim();
        const prefix = tag === 'ol' ? `${start + i}. ` : '- ';
        return prefix + nested.replace(/\n/g, '\n' + ' '.repeat(prefix.length));
      }).join('\n') + '\n\n';
    }
    if (/^h[1-6]$/.test(tag)) return '\n\n' + '#'.repeat(Number(tag[1])) + ' ' + children().trim() + '\n\n';
    if (tag === 'blockquote') return '\n\n' + children().trim().split('\n').map(l => '> ' + l).join('\n') + '\n\n';
    if (tag === 'strong' || tag === 'b') return '**' + children() + '**';
    if (tag === 'em' || tag === 'i') return '*' + children() + '*';
    if (tag === 'del' || tag === 's') return '~~' + children() + '~~';
    if (tag === 'math') return n.querySelector('annotation[encoding="application/x-tex"]')?.textContent || n.textContent;
    const t = children();
    return ['p', 'div', 'section', 'article', 'figure', 'figcaption'].includes(tag) && t.trim() ? t + '\n\n' : t;
  }
  function tidyMarkdown(text) {
    let fenceChar='', fenceLen=0, blanks=0; const out=[];
    for(const line of text.split('\n')) {
      const m=line.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
      if(fenceChar){out.push(line);if(m&&m[1][0]===fenceChar&&m[1].length>=fenceLen&&!m[2].trim()){fenceChar='';fenceLen=0;}continue;}
      if(m){fenceChar=m[1][0];fenceLen=m[1].length;out.push(line);blanks=0;continue;}
      if(!line.trim()){if(!blanks++)out.push('');}else{blanks=0;out.push(line);}
    }
    return out.join('\n').trim();
  }
  function record(n, withImages=false) {
    const c = clean(n);
    // Preserve all visible message content, including attachment labels when exposed.
    const body = c;
    const text = body.textContent.trim() || [...body.querySelectorAll('img')].map(i => `[Image: ${i.alt || 'image'}]`).join('\n');
    const images = withImages ? [...body.querySelectorAll('img')].map((im,i)=>{im.setAttribute('data-ov-image-index',String(i));return {src:im.getAttribute('src')||'',alt:im.alt||'image'};}) : [];
    const markdown = tidyMarkdown(md(body));
    const result = { id: key(n), role: role(n), turn: turnIndex(n), text, markdown, estimatedTokens: estimate(text) };
    if(withImages)result.images=images;
    return result;
  }
  function scroller() {
    const n = messages()[0];
    for (let p = n?.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p).overflowY;
      if (/(auto|scroll|overlay)/.test(o) && p.clientHeight > 100) return p;
    }
    const explicit = document.querySelector('[data-app-action-timeline-scroll][role="region"], [data-scroll-root], .thread-scroll-container');
    return explicit || document.scrollingElement || document.documentElement;
  }
  const style = document.createElement('style');
  style.textContent = `
    [data-ov-control]{display:flex;align-items:center;gap:8px;margin:6px 0 5px;color:var(--text-secondary,#888);font:12px system-ui;}
    [data-ov-control] button{border:1px solid #8885;border-radius:6px;padding:3px 8px;cursor:pointer;background:transparent;color:inherit;}
    .ov-collapsed{max-height:110px!important;overflow:hidden!important;mask-image:linear-gradient(#000 55%,transparent);}
    body.ov-exporting .ov-collapsed{max-height:none!important;overflow:visible!important;mask-image:none!important;}
  `;
  document.head.append(style);
  const host = document.createElement('div'); host.id = 'ov-chat-toolkit';
  host.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:2147483000;visibility:hidden;display:none;';
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `<style>
    :host{font:13px system-ui;color-scheme:dark;--surface:#171b24;--fg:#e7edf7;--border:#46536b;--rule:#46536b66;--heading:#c9dfff;--control:#252e3d;--hover:#33435a;--accent:#28518c;--muted:#b3c1d8;--editor:#10151f} :host([data-theme=light]){color-scheme:light;--surface:#fff;--fg:#1b2433;--border:#a5b3c6;--rule:#d7dee8;--heading:#24436e;--control:#eef2f8;--hover:#dbe6f5;--accent:#c8dcf9;--muted:#4d5e75;--editor:#f6f8fb} *{box-sizing:border-box}
    .panel{min-width:0;overflow-wrap:anywhere;width:var(--ov-width,255px);max-height:calc(100vh - 24px);overflow:auto;background:var(--surface);color:var(--fg);border:1px solid var(--border);border-radius:12px;padding:12px;box-shadow:0 8px 28px #0005;}
    .head,.row{display:flex;align-items:center;justify-content:space-between;gap:6px}.row{flex-wrap:wrap}.row button{flex:1 0 auto}.row select{min-width:0;max-width:100%;flex:1 1 85px}.name{min-width:0;overflow-wrap:anywhere}.head{margin-bottom:8px;font-weight:650;color:var(--heading)}
    button,select{font:inherit;border:1px solid var(--border);background:var(--control);color:var(--fg);border-radius:7px;padding:6px 8px;cursor:pointer;}
    button:hover{background:var(--hover)} button:disabled{opacity:.5;cursor:default}.primary{background:var(--accent);flex:1}.row{margin:7px 0}.status{font-size:11px;color:var(--muted);overflow-wrap:anywhere;line-height:1.4;min-height:17px}
    label{display:flex;gap:6px;align-items:center;margin:8px 0;font-size:12px} .mini{display:none} .closed .body{display:none}.closed{width:auto}.closed .head,.compact .head{margin:0}.closed .name,.compact .name,.compact .body{display:none}.compact{width:auto;padding:4px}.compact .head button{padding:4px 6px}.closed{width:auto;padding:5px}.head button{flex-shrink:0}
    
    .navigator{visibility:visible;position:fixed;inset:8vh auto auto 50%;transform:translateX(-50%);width:min(680px,94vw);max-height:84vh;background:var(--surface);color:var(--fg);border:1px solid var(--border);border-radius:12px;padding:14px;box-shadow:0 12px 60px #0009;display:flex;flex-direction:column;gap:8px;overflow:hidden}.navigator[hidden]{display:none}.navigator input{width:100%;background:var(--control);color:inherit;border:1px solid var(--border);border-radius:6px;padding:9px;font:inherit}.nav-results{overflow:auto;min-height:0;max-height:55vh}.nav-item{display:flex;gap:6px;align-items:flex-start;padding:7px 0;border-bottom:1px solid var(--rule)}.nav-item button:first-child{flex:1;text-align:left;min-width:0;overflow-wrap:anywhere;white-space:normal}.nav-item button:last-child{flex:none}.nav-item small{display:block;color:var(--muted);margin-top:4px}.nav-tabs{display:flex;gap:6px;flex-wrap:wrap}.nav-tabs button[aria-pressed="true"]{background:var(--accent)}.nav-note{color:var(--muted);font-size:12px}.ov-breakdown{font-size:11px;color:var(--muted);overflow-wrap:anywhere}
    .slim{padding:7px;box-shadow:none;overflow-x:hidden}.slim .row{display:grid;grid-template-columns:minmax(0,1fr);gap:4px}.slim .row>*{width:100%;min-width:0;white-space:normal;overflow-wrap:anywhere;padding:5px 3px}.slim .head{gap:3px;font-size:11px;align-items:flex-start}.slim .head button{padding:2px 4px}.slim label{font-size:11px;align-items:flex-start;gap:3px;overflow-wrap:anywhere}.slim input{flex:none;margin:2px 1px 0}.slim .status{font-size:10px}.ultraslim{padding:5px}.ultraslim .name{font-size:10px}.ultraslim .row>*{font-size:11px}.ultraslim label{font-size:10px}.slim.closed{width:auto}
  
    .tools-dialog textarea{width:100%;min-height:180px;max-height:40vh;resize:vertical;background:var(--editor);color:inherit;border:1px solid var(--border);padding:8px;font:12px monospace}.tools-dialog select,.tools-dialog input{max-width:100%}.tools-dialog .row>*{min-width:0}.tools-dialog .formbody{overflow:auto;min-height:0;max-height:68vh}.tools-dialog label{justify-content:space-between}.tools-dialog .nav-note{white-space:pre-wrap;overflow-wrap:anywhere}.nav-item button[data-copy],.nav-item button[data-rename]{flex:none;padding:5px}.nav-item{flex-wrap:wrap}.nav-item button:first-child{flex-basis:65%}.tools-dialog[hidden]{display:none}

    /* Dialog layout is independent of the narrow floating dock. */
    .navigator{max-height:84vh;max-height:84dvh}.navigator .head{flex:none;min-width:0}.navigator .head span{min-width:0;overflow-wrap:anywhere}.navigator .nav-results{flex:1 1 auto}.navigator [hidden]{display:none!important}
    .tools-dialog .formbody{flex:1 1 auto;max-height:none;overflow-y:auto;overflow-x:hidden;scrollbar-gutter:stable;min-width:0;padding:0 4px 2px 0}
    #settingsDialog{width:min(600px,94vw)}
    .settings-group{display:grid;gap:10px;min-width:0;padding:12px 0;border-top:1px solid var(--rule)}.settings-group:first-child{border-top:0;padding-top:2px}.settings-group h3{font:600 12px system-ui;letter-spacing:.035em;color:var(--muted);margin:0 0 2px}
    .tools-dialog .field{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:center;gap:12px;margin:0;font-size:13px;min-width:0}.field>span{min-width:0;overflow-wrap:anywhere;line-height:1.4}.tools-dialog .field>input,.tools-dialog .field>select{width:100%;min-width:0;max-width:100%;margin:0}.tools-dialog .field>input:not([type=checkbox]){padding:8px}.tools-dialog .field>select{padding:8px}
    .tools-dialog .check-field{grid-template-columns:minmax(0,1fr) auto}.tools-dialog .check-field>input[type=checkbox]{appearance:auto;width:16px;height:16px;padding:0;margin:0;justify-self:end;accent-color:#4285df}
    .tools-dialog .key-field>input{text-align:center;justify-self:start;width:64px;max-width:100%;font-weight:600}.settings-group #saveKeys{justify-self:end}.settings-group .nav-note:empty{display:none}.settings-group .nav-note{line-height:1.5}
    .tools-dialog .action-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:0}.action-grid>button{width:100%;min-width:0;white-space:normal;overflow-wrap:anywhere;min-height:34px}
    #exportDialog .formbody{display:grid;gap:10px;align-content:start}#exportDialog .range-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}#exportDialog .range-grid .field{grid-template-columns:auto minmax(0,1fr)}#exportDialog textarea{display:block;margin:0;min-width:0;border-radius:7px}
    .nav-item{display:grid;grid-template-columns:minmax(0,1fr) 34px 40px 55px;align-items:start;gap:6px}.nav-item button{width:100%;min-width:0}.nav-item button:not(:first-child){padding:6px 3px;white-space:nowrap}.nav-tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}.nav-tabs button{min-width:0;white-space:normal;overflow-wrap:anywhere}
    @media(max-width:480px){.navigator{padding:10px;inset:5vh auto auto 50%;max-height:90vh;max-height:90dvh}.tools-dialog .field{gap:8px}.settings-group{gap:8px}.tools-dialog .file-field{grid-template-columns:minmax(0,1fr)}.nav-tabs{grid-template-columns:repeat(2,minmax(0,1fr))}.nav-item{grid-template-columns:repeat(3,minmax(0,1fr))}.nav-item button:first-child{grid-column:1/-1}.nav-item button:not(:first-child){width:100%}}
    @media(max-width:330px){.tools-dialog .action-grid,#exportDialog .range-grid{grid-template-columns:minmax(0,1fr)}.tools-dialog .field:not(.check-field):not(.key-field){grid-template-columns:minmax(0,1fr)}}
  
    #navExtra{grid-template-columns:repeat(2,minmax(0,1fr))}.nav-item{grid-template-columns:minmax(0,1fr) 34px 40px 55px 48px}.nav-item .note-excerpt{grid-column:1/-1;margin:0;padding:0 4px;color:var(--muted);font-size:12px;white-space:pre-wrap;overflow-wrap:anywhere}.note-marked{background:var(--accent)!important}
    .map-list{display:grid;gap:2px;padding:3px;min-width:0}.map-marker{display:flex;align-items:center;gap:7px;width:100%;min-width:0;text-align:left;padding:4px 7px;background:var(--editor);border-color:transparent;border-radius:4px}.map-marker[data-visible=true]{border-color:#6698d9;background:var(--control)}.map-number{flex:0 0 36px;font-size:10px;color:var(--muted)}.map-track{flex:1;min-width:0;display:flex;align-items:center;gap:6px;min-height:14px}.map-marker[data-role=user] .map-track{justify-content:flex-start}.map-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px}.map-marker[data-role=user] .map-label{font-weight:650;color:var(--heading)}.map-bar{display:block;flex:none;min-width:4px;background:#8090a5;border-radius:2px;opacity:.9}.map-marker[data-role=user] .map-bar{background:#6698d9}.map-flags{flex:0 0 36px;text-align:right;font-size:11px;color:var(--muted)}.map-bookmark{color:#d3a64c}.map-legend{font-size:11px;color:var(--muted);line-height:1.4}.map-legend:empty{display:none}.palette-results{overflow:auto;min-height:0;display:grid;gap:5px}.palette-results button{text-align:left;min-width:0;overflow-wrap:anywhere}.palette-results button[aria-selected=true]{background:var(--accent);outline:1px solid var(--border)}#noteDialog textarea{min-height:120px;max-height:45vh}#noteDialog .formbody{display:grid;gap:8px;align-content:start}.advanced-note-control{white-space:nowrap}
    @media(max-width:480px){.nav-item{grid-template-columns:repeat(4,minmax(0,1fr))}.map-number{flex-basis:28px}.map-flags{flex-basis:28px}}
    .dialog-grip{position:absolute;bottom:2px;right:3px;width:19px;height:19px;padding:0;border:0;background:transparent;cursor:nwse-resize;touch-action:none;color:var(--muted);font-size:15px}.navigator .head{cursor:move;touch-action:none}.navigator .head button{cursor:pointer}.navigator{min-height:0}.navigator[data-custom] .nav-results{max-height:none}.navigator[data-custom] .formbody{min-height:0}.navigator .dialog-grip:focus-visible{outline:2px solid var(--border)}.panel [hidden]{display:none!important}.help-text{font-size:12px;line-height:1.55;color:var(--muted)}.help-text p{margin:4px 0 8px}.settings-group .field input[type=checkbox]{cursor:pointer}
</style><div class="panel"><div class="head"><span class="name">ChatGPT Toolkit 1.2.2</span><button id="min" title="Toggle toolkit">−</button></div><div class="body">
  <div id="totals" class="status">Waiting for messages…</div><div id="draft" class="status">Draft: ~0 tokens</div><div id="breakdown" class="ov-breakdown"></div>
  <div class="row" id="navigationRow"><button id="top" title="Go to oldest loaded message">↑ Top</button><button id="bottom">↓ Bottom</button><button id="collapse">Collapse</button></div>
  <div class="row" id="advancedRow"><button id="previousPrompt" title="Previous user prompt">↑ Prompt</button><button id="nextPrompt" title="Next user prompt">↓ Prompt</button><button id="palette" title="Command palette (Ctrl+Alt+P)">Commands</button></div>
  <label id="autoLabel" title="Automatically collapse long replies"><input id="auto" type="checkbox"><span>Auto-collapse long replies</span></label><label id="wheelLabel" title="Ease mouse-wheel scrolling"><input id="wheel" type="checkbox"><span>Smooth scrolling</span></label>
  <div class="row"><button id="navigator">Navigator</button><button id="settings">Settings</button></div><div class="row"><select id="format" aria-label="Export format"><option value="md">Markdown</option><option value="json">JSON</option><option value="txt">Text</option><option value="zip">Markdown + images ZIP</option><option value="code">Code ZIP</option></select><button id="export" class="primary">Export chat</button><button id="preview">Preview / select</button></div>
  <div class="status" id="status" aria-live="polite">Local only · active chat branch</div></div></div><section id="nav" class="navigator" role="dialog" aria-label="Conversation navigator" hidden><div class="head"><span>Conversation Navigator</span><button id="navclose">Close</button></div><div class="nav-tabs"><button id="navoutline" aria-pressed="true">Outline</button><button id="navsearch" aria-pressed="false">Search</button><button id="navmarks" aria-pressed="false">Bookmarks</button><button id="navscan">Scan entire chat</button></div><div id="navExtra" class="nav-tabs"><button id="navmap" aria-pressed="false">Minimap</button><button id="navnotes" aria-pressed="false">Notes</button></div><div id="mapLegend" class="map-legend"></div><input id="query" type="search" placeholder="Search message text…" aria-label="Search message text"><div id="navnote" class="nav-note" aria-live="polite"></div><div id="navresults" class="nav-results"></div></section><section id="settingsDialog" class="navigator tools-dialog" role="dialog" aria-label="Toolkit settings" hidden><div class="head"><span>Toolkit settings</span><button id="settingsClose">Close</button></div><div class="formbody">
  <section class="settings-group" aria-label="General"><h3>General</h3>
    <label class="field check-field"><span>Remember scroll position</span><input id="remember" type="checkbox"></label>
    <label class="field check-field"><span>Preview before export</span><input id="alwaysPreview" type="checkbox"></label>
    <label class="field check-field"><span>Enable shortcuts (Alt+Shift+letter)</span><input id="shortcuts" type="checkbox"></label>
    <label class="field check-field"><span>Remember dialog size and position</span><input id="dialogMemory" type="checkbox"></label>
    <label class="field"><span>Theme</span><select id="theme"><option value="dark">Dark</option><option value="light">Light</option><option value="system">System</option></select></label>
    <button id="resetGeometry">Reset dialog layouts</button>
  </section><section class="settings-group" aria-label="Panel customization"><h3>Panel customization</h3><div class="nav-note">Hide unused controls. Settings and Export chat always remain accessible.</div><div id="visibilityFields" class="settings-group"></div>
  </section><section class="settings-group" aria-label="Keyboard shortcuts"><h3>Keyboard shortcuts</h3>
    <label class="field key-field"><span>Toggle panel</span><input id="toggleKey" maxlength="1"></label>
    <label class="field key-field"><span>Navigator</span><input id="navKey" maxlength="1"></label>
    <label class="field key-field"><span>Export</span><input id="exportKey" maxlength="1"></label>
    <label class="field key-field"><span>Collapse/expand</span><input id="collapseKey" maxlength="1"></label>
    <button id="saveKeys">Save shortcuts</button>
  </section><section class="settings-group" aria-label="Token counting"><h3>Token counting</h3>
    <label class="field"><span>Counting method</span><select id="tokenizer"><option value="estimate">Improved estimate</option><option value="bpe">Local BPE</option></select></label>
    <div class="nav-note" id="tokenNote"></div>
    <label class="field file-field"><span>Import o200k_base.tiktoken</span><input id="vocabFile" type="file" accept=".tiktoken,.txt"></label>
    <div class="nav-note">Vocabulary is saved locally in IndexedDB when storage is available. Text counts are not actual model context or billing usage.</div>
    <button id="forgetVocab">Remove saved vocabulary</button>
  </section><section class="settings-group" aria-label="Backup and maintenance"><h3>Backup and maintenance</h3>
    <div class="action-grid"><button id="backup">Back up settings</button><button id="restore">Import backup</button><button id="clearPositions">Clear scroll history</button><button id="diagnose">Compatibility diagnostics</button><input id="backupFile" type="file" accept=".json" hidden></div>
    <label class="field check-field"><span>Automatic local recovery snapshots</span><input id="autoBackup" type="checkbox"></label><div class="action-grid"><button id="latestBackup">Download latest recovery backup</button><button id="clearRecovery">Clear recovery backups</button></div><button id="clearAnnotations">Clear all local message notes</button><div class="nav-note">Message notes are stored separately on this browser origin. They are not included in exports, settings backups or recovery snapshots.</div><div id="diagnostic" class="nav-note"></div>
  </section><section class="settings-group" aria-label="Help"><h3>Help</h3><div id="helpText" class="help-text"></div>
  </section></div></section>
  <section id="exportDialog" class="navigator tools-dialog" role="dialog" aria-label="Export preview" hidden><div class="head"><span>Export preview / selection</span><button id="previewClose">Close</button></div><div class="formbody"><div id="verification" class="nav-note"></div><label class="field"><span>Selection</span><select id="scope"><option value="all">All messages</option><option value="range">Message range</option><option value="marks">Bookmarks</option></select></label><div class="range-grid"><label class="field"><span>From</span><input id="rangeFrom" type="number" min="1" value="1"></label><label class="field"><span>To</span><input id="rangeTo" type="number" min="1" value="1"></label></div><label class="field"><span>Format</span><select id="previewFormat"><option value="md">Markdown</option><option value="json">JSON</option><option value="txt">Text</option><option value="zip">Markdown + images ZIP</option><option value="code">Code ZIP</option></select></label><div id="selectionCount" class="nav-note"></div><textarea id="previewText" readonly aria-label="Export preview"></textarea><div class="action-grid"><button id="previewSave" class="primary">Download selection</button><button id="previewCopy">Copy Markdown</button></div></div></section>
  <section id="paletteDialog" class="navigator" role="dialog" aria-label="Command palette" hidden><div class="head"><span>Command palette</span><button id="paletteClose">Close</button></div><input id="commandQuery" type="search" placeholder="Search toolkit commands…" aria-label="Search commands"><div class="nav-note">Arrow keys to select · Enter to run · Esc to close</div><div id="commandResults" class="palette-results" role="listbox" aria-label="Commands"></div><div class="row"><button id="commandRun" class="primary" disabled>Run selected command</button></div><div id="commandStatus" class="nav-note" aria-live="polite"></div></section>
  <section id="noteDialog" class="navigator tools-dialog" role="dialog" aria-label="Private message note" hidden><div class="head"><span>Private message note</span><button id="noteClose">Close</button></div><div class="formbody"><div id="noteContext" class="nav-note"></div><textarea id="noteText" maxlength="2000" aria-label="Message note" placeholder="Your private note…"></textarea><div class="nav-note">Local to this browser · 2,000 characters maximum · not included in exports or backups.</div><div id="noteStatus" class="nav-note" aria-live="polite"></div><div class="action-grid"><button id="noteSave" class="primary">Save note</button><button id="noteDelete">Delete note</button></div></div></section>`;
  document.body.append(host);
  const $ = id => shadow.getElementById(id);
  const featureLabels={navigationRow:'Top / bottom / collapse buttons',autoLabel:'Auto-collapse switch',wheelLabel:'Smooth scrolling switch',navigator:'Navigator button',preview:'Preview / select button',draft:'Draft token count',breakdown:'User / assistant breakdown',advancedRow:'Prompt navigation and command palette'};
  for(const [id,label] of Object.entries(featureLabels)){const row=document.createElement('label');row.className='field check-field';const span=document.createElement('span');span.textContent=label;const input=document.createElement('input');input.type='checkbox';input.id='show-'+id;input.onchange=()=>{const hidden=new Set(Array.isArray(prefs.hiddenFeatures)?prefs.hiddenFeatures:[]);if(input.checked)hidden.delete(id);else hidden.add(id);prefs.hiddenFeatures=[...hidden];savePrefs();applyAppearance();};row.append(span,input);$('visibilityFields').append(row);}
  const systemTheme=matchMedia('(prefers-color-scheme: dark)');
  function applyAppearance(){host.dataset.theme=prefs.theme==='system'?(systemTheme.matches?'dark':'light'):prefs.theme==='light'?'light':'dark';for(const id of Object.keys(featureLabels)){const show=!(Array.isArray(prefs.hiddenFeatures)&&prefs.hiddenFeatures.includes(id));$(id).hidden=!show;$('show-'+id).checked=show;}}
  systemTheme.addEventListener('change',applyAppearance);applyAppearance();
  const dialogs=['nav','settingsDialog','exportDialog','paletteDialog','noteDialog'];
  function clampGeometry(g){const w=document.documentElement.clientWidth,h=document.documentElement.clientHeight;const width=Math.min(Math.max(Math.min(280,w-16),g.w),w-16),height=Math.min(Math.max(Math.min(200,h-16),g.h),h-16);return {x:Math.max(8,Math.min(w-width-8,g.x)),y:Math.max(8,Math.min(h-height-8,g.y)),w:width,h:height};}
  function applyGeometry(d,g){if(!g||!prefs.dialogMemory){delete d.dataset.custom;for(const k of ['inset','left','top','width','height','maxHeight','transform'])d.style[k]='';return;}g=clampGeometry(g);d.dataset.custom='';d.style.inset='auto';d.style.left=g.x+'px';d.style.top=g.y+'px';d.style.width=g.w+'px';d.style.height=g.h+'px';d.style.maxHeight='none';d.style.transform='none';}
  function rectGeometry(d){const r=d.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};}
  for(const id of dialogs){const d=$(id),head=d.querySelector('.head'),grip=document.createElement('button');grip.type='button';grip.className='dialog-grip';grip.textContent='◢';grip.title='Drag to resize; arrow keys resize';grip.setAttribute('aria-label','Resize dialog');d.append(grip);
    const begin=(e,resize)=>{if(e.button!==0||(!resize&&e.target.closest('button'))||!prefs.dialogMemory)return;e.preventDefault();const target=e.currentTarget,g=rectGeometry(d),x=e.clientX,y=e.clientY;target.setPointerCapture(e.pointerId);const move=ev=>applyGeometry(d,resize?{...g,w:g.w+ev.clientX-x,h:g.h+ev.clientY-y}:{...g,x:g.x+ev.clientX-x,y:g.y+ev.clientY-y});const finish=()=>{target.removeEventListener('pointermove',move);target.removeEventListener('lostpointercapture',finish);geometry[id]=rectGeometry(d);store(geometryKey,geometry);queueBackup();};target.addEventListener('pointermove',move);target.addEventListener('lostpointercapture',finish);};head.addEventListener('pointerdown',e=>begin(e,false));grip.addEventListener('pointerdown',e=>begin(e,true));grip.addEventListener('keydown',e=>{const dx=e.key==='ArrowRight'?24:e.key==='ArrowLeft'?-24:0,dy=e.key==='ArrowDown'?24:e.key==='ArrowUp'?-24:0;if(!prefs.dialogMemory||(!dx&&!dy))return;e.preventDefault();const g=rectGeometry(d);applyGeometry(d,{...g,w:g.w+dx,h:g.h+dy});geometry[id]=rectGeometry(d);store(geometryKey,geometry);queueBackup();});new MutationObserver(()=>{if(!d.hidden)applyGeometry(d,geometry[id]);}).observe(d,{attributes:true,attributeFilter:['hidden']});}
  window.addEventListener('resize',()=>{for(const id of dialogs)if(!$(id).hidden)applyGeometry($(id),geometry[id]);});

  $('auto').checked = !!prefs.autoCollapse; $('wheel').checked = !!prefs.wheel; $('format').value = prefs.format;
  const say = s => { $('status').textContent = s; };
  // Dock only inside the free right gutter. A deliberately opened overlay is
  // available through the shortcut when the viewport is too narrow.
  const panel = shadow.querySelector('.panel');
  const MIN_DOCK = 84;
  let manuallyClosed = false, overlay = false, available = 0;
  function promptBounds() {
    const editor = document.querySelector('#prompt-textarea, textarea[data-testid="prompt-textarea"], [data-testid="composer"] [contenteditable="true"], [contenteditable="true"][role="textbox"]');
    if (!editor) return null;
    const r = editor.getBoundingClientRect();
    if (r.width < 20 || !editor.getClientRects().length) return null;
    let right = r.right, bottom = r.bottom;
    // The editor is often inset within a larger composer card. Include nearby
    // enclosing boxes without mistaking a full-width footer for the card.
    for (let p = editor.parentElement, i = 0; p && i < 9 && p !== document.body; p = p.parentElement, i++) {
      const b = p.getBoundingClientRect();
      if (b.width > r.width + 220 || p.matches('main,[data-conversation-transcript],[data-app-action-timeline-scroll]') || p.querySelector(ROLE)) break;
      if (b.width >= r.width && b.left <= r.left + 1 && b.right >= r.right - 1) {
        right = Math.max(right, b.right); bottom = Math.max(bottom, b.bottom);
      }
    }
    return {right: Math.max(right, r.right + 24), bottom};
  }
  let navGeneration = 0, navigating = false, promptAnchor=null;
  let visibleChatRoute = null, lastUnsupportedRoute = ''; 
  function dock() {
    const nodes = messages(), path = location.pathname;
    // Keep the empty composer and landing pages completely free of toolkit UI.
    // A running scan may briefly encounter an empty virtualized transcript.
    const hasChat = nodes.length > 0 || ((exporting||navigating) && route === path && visibleChatRoute === path);
    if (!hasChat) {
      if(path.includes('/c/')&&lastUnsupportedRoute!==path){lastUnsupportedRoute=path;console.info('[ChatGPT Toolkit] No messages detected yet. If a loaded chat remains unsupported, refresh and check the layout.');}
      visibleChatRoute = null;
      host.style.display = 'none';
      host.style.visibility = 'hidden';
      $('nav').hidden = true; $('settingsDialog').hidden=true; $('exportDialog').hidden=true;closeAdvanced();
      overlay = false;
      return;
    }
    visibleChatRoute = path;
    host.style.display = '';
    const w = document.documentElement.clientWidth;
    const h = document.documentElement.clientHeight;
    const bounds = promptBounds();
    let rightEdge = bounds?.right ?? w;
    // Respect actual message content, including wider rendered artifacts.
    // Do not use full-width conversation wrapper elements as content bounds.
    for (const n of nodes) {
      const parts = n.querySelectorAll('[data-response-body], [data-user-message-bubble], .markdown, pre, table, canvas, svg, iframe, img, video, [data-testid*="artifact"], [data-testid*="canvas"], [data-testid*="diagram"], [data-testid*="widget"], [role="figure"], figure');
      for (const part of parts) {
        const r = part.getBoundingClientRect();
        if (r.width > 0 && r.height>0 && r.bottom > 0 && r.top < h) rightEdge = Math.max(rightEdge, r.right);
      }
    }
    available = Math.max(0,Math.floor(w - rightEdge - 24));
    if (available >= MIN_DOCK) overlay = false;
    const compact = !overlay && available < MIN_DOCK;
    const hidden = !overlay && available < 46;
    const width = overlay ? Math.min(255, w - 24) : Math.min(255, Math.max(0, available));
    host.style.setProperty('--ov-width', `${width}px`);
    host.style.right = '12px';
    host.style.bottom = `${Math.max(12, Math.min(90, h - (bounds?.bottom ?? h)))}px`;
    host.style.visibility = hidden ? 'hidden' : 'visible';
    panel.style.maxWidth=overlay?'':Math.max(0,available)+'px';
    panel.classList.toggle('compact', compact);
    panel.classList.toggle('slim', !compact && width < 210);
    panel.classList.toggle('ultraslim', !compact && width < 125);
    panel.style.maxHeight = `${Math.max(40, h - parseFloat(host.style.bottom) - 12)}px`;
    panel.classList.toggle('closed', manuallyClosed && !compact);
    $('min').textContent = compact || manuallyClosed ? '⋯' : '−';
    $('min').title = compact ? 'Open toolkit temporarily over page (Alt+Shift+K)' : manuallyClosed ? 'Expand toolkit' : 'Minimize toolkit';
  }
  $('min').onclick = () => {
    if (overlay) { overlay = false; manuallyClosed = false; }
    else if (available < MIN_DOCK) { overlay = true; manuallyClosed = false; }
    else { manuallyClosed = !manuallyClosed; }
    dock();
  };
  document.addEventListener('keydown', e => {
    if (prefs.shortcuts && e.altKey && e.shiftKey && e.code === 'Key'+prefs.toggleKey && !e.repeat) {
      if (host.style.display === 'none') return;
      e.preventDefault();
      if (available < MIN_DOCK) { overlay = !overlay; manuallyClosed = false; }
      else { manuallyClosed = !manuallyClosed; overlay = false; }
      dock();
    }
    if(e.altKey&&e.shiftKey&&prefs.shortcuts&&!e.repeat&&host.style.display!=='none'&&!exporting&&!e.target?.closest?.('input:not([type=checkbox]):not([type=radio]),textarea,select,[contenteditable=true]')&&!shadow.activeElement?.matches('input:not([type=checkbox]):not([type=radio]),textarea,select')){const k=e.code.replace('Key',''),action={[prefs.navKey]:'navigator',[prefs.exportKey]:'export',[prefs.collapseKey]:'collapse'}[k];if(action){e.preventDefault();$(action).click();}}
    if(prefs.shortcuts&&e.ctrlKey&&e.altKey&&!e.shiftKey&&!e.metaKey&&e.code==='KeyP'&&!e.repeat&&!e.defaultPrevented&&host.style.display!=='none'&&!exporting&&!e.target?.closest?.('input,textarea,select,[contenteditable=true]')&&!shadow.activeElement?.matches('input,textarea,select')){e.preventDefault();$('palette').click();}
    if(e.key==='Escape'){$('settingsDialog').hidden=true;$('exportDialog').hidden=true;previewData=null;closeAdvanced();}
    if (e.key === 'Escape' && !$('nav').hidden) { $('nav').hidden=true; }
    if (e.key === 'Escape' && overlay) { overlay = false; dock(); }
  });
  window.addEventListener('resize', dock);
  document.addEventListener('scroll', () => { if (!dockQueued) { dockQueued = true; requestAnimationFrame(() => { dockQueued = false; if(!wheelFrame&&performance.now()-lastDockAt>150){lastDockAt=performance.now();dock();} }); } }, true);
  let dockQueued = false, lastDockAt=0;
  // Covers sidebar changes and expanding composer height as well as resizing.
  setInterval(()=>{if(!wheelFrame)dock();}, 750);
  dock();
  $('auto').onchange = () => { prefs.autoCollapse = $('auto').checked; savePrefs(); if (!prefs.autoCollapse) { for (const n of messages()) if (role(n) === 'assistant') { collapsed.delete(key(n)); expanded.add(key(n)); } } schedule(); };
  $('wheel').onchange = () => { prefs.wheel = $('wheel').checked; savePrefs(); stopWheel(); };
  $('format').onchange = () => { prefs.format = $('format').value; savePrefs(); };
  // Navigation state declared before the first dock measurement.
  function stopNavigation() { navGeneration++; navigating = false; }
  function cancelRestore(){clearTimeout(restoreTimer);clearTimeout(positionTimer);restoring=false;}
  function scrollInstant(s, top) { s.scrollTo({top, behavior:'instant'}); }
  async function navigateEdge(bottom) {
    if (!messages().length) return say('No messages detected.');
    promptAnchor=null;stopWheel();cancelRestore(); const generation = ++navGeneration, path = location.pathname;
    navigating = true; let stable = 0, previous = '';
    say(bottom ? 'Finding end…' : 'Finding beginning…');
    try {
      for (let i = 0; i < 45 && generation === navGeneration && path === location.pathname && !exporting; i++) {
        const s = scroller(), max = Math.max(0, s.scrollHeight - s.clientHeight);
        const target = bottom ? max : 0;
        // Avoid a single native smooth animation being interrupted by lazy rendering.
        // On huge threads, advance in chunks so intermediate virtual content can load.
        const distance = target - s.scrollTop;
        scrollInstant(s, Math.abs(distance) > s.clientHeight * 12 ? s.scrollTop + Math.sign(distance) * s.clientHeight * 12 : target);
        await sleep(230);
        if (generation !== navGeneration || exporting || path !== location.pathname) return;
        const next = scroller(), edge = bottom ? Math.max(0,next.scrollHeight-next.clientHeight) : 0;
        const nodes = messages(), last = bottom ? nodes[nodes.length-1] : nodes[0];
        const signature = `${next.scrollHeight}:${last ? key(last) : ''}`;
        stable = Math.abs(next.scrollTop-edge) <= 4 && signature === previous ? stable + 1 : 0;
        previous = signature;
        if (stable >= 3) { say(bottom ? 'At end of loaded chat.' : 'At beginning of loaded chat.'); return; }
      }
      if (generation === navGeneration && !exporting && path === location.pathname) say(bottom ? 'End not confirmed; press Bottom again.' : 'Beginning not confirmed; press Top again.');
    } finally { if (generation === navGeneration) navigating = false; }
  }
  $('top').onclick = () => navigateEdge(false);
  $('bottom').onclick = () => navigateEdge(true);
  let allCollapsed = false;
  $('collapse').onclick = () => { if (!messages().length) return say('No messages detected.'); allCollapsed = !allCollapsed; for (const n of messages()) if (role(n) === 'assistant') { const id = key(n); if (allCollapsed) { collapsed.add(id); expanded.delete(id); } else { collapsed.delete(id); expanded.add(id); } } $('collapse').textContent = allCollapsed ? 'Expand' : 'Collapse'; schedule(); };
  function updateDraft() { const e = document.querySelector('#prompt-textarea, textarea[data-testid="prompt-textarea"], [contenteditable="true"][role="textbox"], [data-testid="composer"] [contenteditable="true"]'); $('draft').textContent = `Draft: ~${estimate(e?.value ?? e?.textContent ?? '').toLocaleString()} tokens`; }
  const countCache=new WeakMap();
  function update() {
    pending = false;
    if (route !== location.pathname) { stopNavigation();promptAnchor=null;route = location.pathname; closeAdvanced();previewData=null; $('settingsDialog').hidden=true;$('exportDialog').hidden=true;requestRestore(route); observed.clear(); roles.clear(); indexed=[]; indexComplete=false; indexWarning=""; $('nav').hidden=true; collapsed.clear(); expanded.clear(); allCollapsed = false; $('collapse').textContent = 'Collapse'; if (exporting) cancelled = true; }
    if (!exporting) {
      for (const n of messages()) {
        const id = key(n), raw=n.textContent, old=countCache.get(n); const t=old?.raw===raw&&old.rev===tokenRevision?old.text:clean(n).textContent.trim();const count=old?.raw===raw&&old.rev===tokenRevision?old.count:estimate(t);countCache.set(n,{raw,text:t,count,rev:tokenRevision});
        observed.set(id, count); roles.set(id,role(n));
        if (role(n) === 'assistant' && !expanded.has(id) && (allCollapsed || (prefs.autoCollapse && t.length > 1400))) collapsed.add(id);
        const folded = role(n) === 'assistant' && collapsed.has(id);
        n.classList.toggle('ov-collapsed', folded);
        let control = n.previousElementSibling;
        if (!control?.hasAttribute('data-ov-control')) {
          control = document.createElement('div'); control.setAttribute('data-ov-control','');
          const label = document.createElement('span'); control.append(label);
          if (role(n) === 'assistant') { const b = document.createElement('button'); b.type = 'button'; control.append(b); }
          n.before(control);
        }
        const label = control.firstElementChild;
        const labelText = `~${count.toLocaleString()} tokens`;
        if (label.textContent !== labelText) label.textContent = labelText;
        let star=control.querySelector('[data-ov-bookmark]');
        if(!star){star=document.createElement('button');star.type='button';star.setAttribute('data-ov-bookmark','');control.append(star);}
        const marked=marks().includes(id);const starText=marked?'★':'☆';if(star.textContent!==starText)star.textContent=starText;
        star.title=marked?'Remove bookmark':'Bookmark message';star.setAttribute('aria-pressed',String(marked));star.onclick=()=>toggleMark(id);
        let copy=control.querySelector('[data-ov-copy]');if(!copy){copy=document.createElement('button');copy.type='button';copy.setAttribute('data-ov-copy','');copy.textContent='Copy MD';control.append(copy);}copy.onclick=()=>copyText(record(n).markdown);
        let note=control.querySelector('[data-ov-note]');if(!note){note=document.createElement('button');note.type='button';note.setAttribute('data-ov-note','');control.append(note);}const hasNote=!!noteFor(id);const noteLabel=hasNote?'Edit note':'Note';if(note.textContent!==noteLabel)note.textContent=noteLabel;note.title=hasNote?'Edit private message note':'Add private message note';note.disabled=!route.includes('/c/');note.onclick=()=>openNote(id,false);
        const b = role(n)==='assistant' ? control.querySelector('button:not([data-ov-bookmark]):not([data-ov-copy]):not([data-ov-note])') : null;
        if (b) { const txt = folded ? 'Expand reply' : 'Collapse reply'; if (b.textContent !== txt) b.textContent = txt; b.setAttribute('aria-expanded', String(!folded)); b.onclick = () => { if (collapsed.has(id)) { collapsed.delete(id); expanded.add(id); } else { expanded.delete(id); collapsed.add(id); } schedule(); }; }
      }
      for (const c of main().querySelectorAll('[data-ov-control]')) if (!c.nextElementSibling?.matches(ROLE)) c.remove();
    }
    let sum = 0; for (const x of observed.values()) sum += x;
    $('totals').textContent = `Detected: ${messages().length} (${layout}) · Seen: ${observed.size} · ~${sum.toLocaleString()} tokens`;
    let user=0, assistant=0, users=0, assistants=0;
    for(const [id,count] of observed){if(roles.get(id)==='user'){user+=count;users++;}else if(roles.get(id)==='assistant'){assistant+=count;assistants++;}}
    $('breakdown').textContent=`You: ${users} · ~${user.toLocaleString()} tokens | AI: ${assistants} · ~${assistant.toLocaleString()} tokens`;
    updateDraft();
    if(!wheelFrame)dock();
    if(!$('nav').hidden&&tab==='map'&&!exporting)refreshMapIfNeeded();
  }
  function schedule() { if (!pending) { pending = true; const start=performance.now();const run=()=>{if(wheelFrame&&!exporting&&route===location.pathname&&performance.now()-start<900){setTimeout(run,150);return;}update();};setTimeout(run,250); } }
  new MutationObserver(records => { if (records.some(r => {const target=r.target.nodeType===1?r.target:r.target.parentElement;return !target?.closest('[data-ov-control],#ov-chat-toolkit') && !(r.type==='childList'&&[...r.addedNodes,...r.removedNodes].length&&[...r.addedNodes,...r.removedNodes].every(n=>n.nodeType===1&&n.hasAttribute('data-ov-control')));})) schedule(); }).observe(document.body, { childList:true, subtree:true, characterData:true });
  document.addEventListener('input', updateDraft, true);
  document.addEventListener('input',()=>{if(!wheelFrame)requestAnimationFrame(dock);},true);
  setInterval(() => { if (route !== location.pathname) schedule(); }, 750);
  schedule();
  // Frame-rate-independent wheel easing; fractional position prevents rounding stalls.
  let wheelFrame = 0, wheelTarget = 0, wheelPosition = 0, wheelTime = 0, wheelScroller = null;
  function stopWheel() { const active=!!wheelFrame;if (wheelFrame) cancelAnimationFrame(wheelFrame); wheelFrame = 0; wheelScroller = null; wheelTime = 0;if(active)schedule(); }
  function animateWheel(now) {
    const s = wheelScroller; if (!s || !s.isConnected || exporting || navigating) return stopWheel();
    const dt = wheelTime ? Math.min(50, now - wheelTime) : 16.7; wheelTime = now;
    const max = Math.max(0, s.scrollHeight - s.clientHeight);
    wheelTarget = Math.max(0, Math.min(max, wheelTarget));
    wheelPosition = Math.max(0, Math.min(max, wheelPosition));
    const delta = wheelTarget - wheelPosition;
    if (Math.abs(delta) < 0.75) { scrollInstant(s, wheelTarget); return stopWheel(); }
    wheelPosition += delta * (1 - Math.exp(-dt / 65));
    scrollInstant(s, wheelPosition); wheelFrame = requestAnimationFrame(animateWheel);
  }
  document.addEventListener('wheel', e => {
    if (navigating) stopNavigation();
    if(!e.composedPath().includes(host))promptAnchor=null;
    if (host.style.display === 'none' || !prefs.wheel || exporting || e.ctrlKey || e.shiftKey || e.metaKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || !e.deltaY || e.deltaMode === 2) return;
    const s = scroller(); const target = e.target instanceof Element ? e.target : null;
    if (!target || !main().contains(target) || !s || !s.contains(target) || target.closest('textarea,input,[contenteditable="true"]')) return;
    for (let p = target; p && p !== s; p = p.parentElement) if (/(auto|scroll)/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight + 4) return;
    if (!e.cancelable) return;
    const max = Math.max(0,s.scrollHeight-s.clientHeight); if (!max) return;
    e.preventDefault();
    if (wheelScroller !== s || Math.abs(s.scrollTop-wheelPosition)>8) { stopWheel(); wheelScroller = s; wheelTarget = wheelPosition = s.scrollTop; }
    const delta = e.deltaY * (e.deltaMode === 1 ? 22 : 1);
    if (Math.sign(delta) !== Math.sign(wheelTarget-wheelPosition)) wheelTarget = wheelPosition;
    const backlog = Math.max(120, s.clientHeight * .85);
    wheelTarget = Math.max(0, Math.min(max, wheelPosition+backlog, Math.max(wheelPosition-backlog,wheelTarget+delta)));
    if (!wheelFrame) wheelFrame = requestAnimationFrame(animateWheel);
  }, { passive: false });
  document.addEventListener('pointerdown', e => { stopWheel(); stopNavigation();if(!e.composedPath().includes(host))promptAnchor=null; }, true);
  document.addEventListener('keydown', e => { if (!e.composedPath().includes(host)&&['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(e.key)&&!e.target?.closest?.('input,textarea,select,[contenteditable=true]')) { promptAnchor=null;stopWheel(); stopNavigation(); } }, true);

  let positionTimer=0, restoreTimer=0, restoring=false;
  function rememberPosition(){if(!prefs.scrollMemory||restoring||exporting||navigating||route!==location.pathname||!route.includes('/c/')||!messages().length)return;const s=scroller(),sr=s.getBoundingClientRect(),n=messages().find(x=>x.getBoundingClientRect().bottom>Math.max(0,sr.top));positions[route]={top:s.scrollTop,anchor:n?key(n):null,offset:n?n.getBoundingClientRect().top-sr.top:0,at:Date.now()};const keys=Object.keys(positions).sort((a,b)=>positions[b].at-positions[a].at);for(const k of keys.slice(200))delete positions[k];store(positionsKey,positions);}
  function requestRestore(path){clearTimeout(restoreTimer);restoring=false;if(!prefs.scrollMemory||!positions[path]||!path.includes('/c/'))return;restoring=true;let attempts=0;const pos=positions[path];const tick=()=>{if(location.pathname!==path||exporting||navigating||!prefs.scrollMemory){restoring=false;return;}const n=messages().find(x=>key(x)===pos.anchor),s=scroller();if(n){scrollInstant(s,s.scrollTop+n.getBoundingClientRect().top-s.getBoundingClientRect().top-pos.offset);restoring=false;}else if(++attempts<12){if(messages().length)scrollInstant(s,Math.min(pos.top,Math.max(0,s.scrollHeight-s.clientHeight)));restoreTimer=setTimeout(tick,250);}else{restoring=false;}};restoreTimer=setTimeout(tick,350);}
  document.addEventListener('scroll',e=>{if(e.target===host||!prefs.scrollMemory||restoring||exporting||navigating||route!==location.pathname)return;clearTimeout(positionTimer);const path=route;positionTimer=setTimeout(()=>{if(path===route)rememberPosition();},350);},true);
  document.addEventListener('pointerdown',()=>{if(restoring){clearTimeout(restoreTimer);restoring=false;}},true);
  window.addEventListener('pagehide',rememberPosition);requestRestore(route);
  async function copyText(value){try{await navigator.clipboard.writeText(value);say('Copied Markdown.');}catch(_){const t=document.createElement('textarea');t.value=value;t.style.cssText='position:fixed;opacity:0';document.body.append(t);t.select();let ok=false;try{ok=document.execCommand('copy');}catch(_){}t.remove();say(ok?'Copied Markdown.':'Clipboard unavailable; use export preview.');}}
  function mergeOrder(order, ids) {
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i]; if (order.includes(id)) continue;
      const next = ids.slice(i + 1).find(x => order.includes(x));
      const prev = ids.slice(0, i).reverse().find(x => order.includes(x));
      if (next) order.splice(order.indexOf(next), 0, id);
      else if (prev) order.splice(order.indexOf(prev) + 1, 0, id);
      else order.push(id);
    }
  }
  let tab='outline';
  function refreshVisibleIndex(){
    const map=new Map(indexed.map(r=>[r.id,r])), order=indexed.map(r=>r.id), visible=messages().map(n=>record(n));
    if(visible.some(r=>!map.has(r.id)))indexComplete=false;
    for(const r of visible)map.set(r.id,r);
    mergeOrder(order,visible.map(r=>r.id));indexed=order.map(id=>map.get(id));
  }
  function renderNavigator(){
    if($('nav').hidden)return;
    const q=$('query').value.trim().toLowerCase();
    for(const t of ['outline','search','marks','map','notes'])$('nav'+t).setAttribute('aria-pressed',String(tab===t));
    $('query').hidden=tab!=='search';
    const result=$('navresults');result.replaceChildren();$('mapLegend').textContent='';if(tab==='map'){renderMinimap(result);return;}
    let list=indexed.map((r,i)=>({r,i}));
    if(tab==='search')list=list.filter(({r})=>!q||r.text.toLowerCase().includes(q)||r.markdown.toLowerCase().includes(q)||markName(r.id).toLowerCase().includes(q)||noteFor(r.id).toLowerCase().includes(q));
    if(tab==='marks')list=list.filter(({r})=>marks().includes(r.id));if(tab==='notes')list=list.filter(({r})=>!!noteFor(r.id));
    $('navnote').textContent=`${list.length} results · ${indexed.length} indexed · ${indexComplete?'scan reached both ends':'partial index; scan for full chat'}${indexWarning?' · '+indexWarning:''}${tab==='marks'&&marks().some(id=>!indexed.some(r=>r.id===id))?' · scan to recover unloaded bookmarks':''}`;
    for(const {r,i} of list){
      const row=document.createElement('div');row.className='nav-item';const jump=document.createElement('button');
      const heading=r.markdown.match(/^#{1,6}\s+(.+)$/m)?.[1];
      let excerpt=(tab==='outline'&&r.role==='assistant'&&heading?heading:r.text).replace(/\s+/g,' ').trim();
      if(tab==='search'&&q){const at=excerpt.toLowerCase().indexOf(q);if(at>60)excerpt='…'+excerpt.slice(at-60);}
      jump.textContent=`${i+1}. ${r.role==='user'?'You':'AI'} — ${markName(r.id)?markName(r.id)+' — ':''}${excerpt.slice(0,180)||'[image]'}`;
      const sub=document.createElement('small');sub.textContent=`~${r.estimatedTokens.toLocaleString()} tokens`;jump.append(sub);jump.onclick=()=>jumpTo(r.id);
      const star=document.createElement('button');star.textContent=marks().includes(r.id)?'★':'☆';star.title='Toggle bookmark';star.onclick=()=>toggleMark(r.id);const copy=document.createElement('button');copy.dataset.copy='';copy.textContent='MD';copy.title='Copy Markdown';copy.onclick=()=>copyText(r.markdown);const rename=document.createElement('button');rename.dataset.rename='';rename.textContent='Name';rename.title='Name bookmark';rename.onclick=()=>renameMark(r.id);const note=document.createElement('button');note.textContent='Note';note.title=noteFor(r.id)?'Edit private note':'Add private note';note.disabled=!route.includes('/c/');note.classList.toggle('note-marked',!!noteFor(r.id));note.onclick=()=>openNote(r.id,true);row.append(jump,star,copy,rename,note);if(noteFor(r.id)){const excerpt=document.createElement('p');excerpt.className='note-excerpt';excerpt.textContent='Note: '+noteFor(r.id);row.append(excerpt);}result.append(row);
    }
    if(!list.length){const empty=document.createElement('div');empty.textContent='No matching indexed messages.';result.append(empty);}
  }
  $('navigator').onclick=()=>{closeAdvanced();$('settingsDialog').hidden=true;$('exportDialog').hidden=true;previewData=null;refreshVisibleIndex();$('nav').hidden=false;renderNavigator();};
  $('navclose').onclick=()=>{$('nav').hidden=true;};
  for(const t of ['outline','search','marks','map','notes'])$('nav'+t).onclick=()=>{tab=t;renderNavigator();if(t==='search')$('query').focus();};
  $('query').oninput=renderNavigator;
  $('navscan').onclick=()=>{if(exporting){cancelled=true;return;}scanMode='index';$('nav').hidden=true;$('export').click();};
  // Directional navigation, bounded so an unknown/stale target cannot trigger a full-chat crawl.
  function navContext(){
    stopWheel();cancelRestore();stopNavigation();navigating=true;
    const generation=++navGeneration,path=location.pathname;
    return {generation,path,valid:()=>generation===navGeneration&&path===location.pathname&&!exporting};
  }
  function finishNavigation(ctx){if(ctx.generation===navGeneration){navigating=false;rememberPosition();}}
  function scrollBounds(sc){
    if(sc===document.scrollingElement||sc===document.documentElement||sc===document.body)return {top:0,bottom:innerHeight};
    const rect=sc.getBoundingClientRect();return {top:Math.max(0,rect.top),bottom:Math.min(innerHeight,rect.bottom)};
  }
  async function settleMessage(id,ctx){
    // Align the actual chat scroller, not every scrollable ancestor via scrollIntoView.
    let stable=0;
    for(let i=0;i<9&&ctx.valid();i++){
      const n=messages().find(x=>key(x)===id);if(!n){await sleep(170);continue;}
      collapsed.delete(id);expanded.add(id);n.classList.remove('ov-collapsed');
      const sc=scroller(),v=scrollBounds(sc),b=n.getBoundingClientRect(),height=Math.max(1,v.bottom-v.top);
      const target=b.height>height*.82?v.top+Math.min(80,height*.13):(v.top+v.bottom-b.height)/2;
      const delta=b.top-target,max=Math.max(0,sc.scrollHeight-sc.clientHeight);
      const next=Math.max(0,Math.min(max,sc.scrollTop+delta));
      if(Math.abs(next-sc.scrollTop)>4){scrollInstant(sc,next);stable=0;}else if(++stable>=2&&b.bottom>v.top&&b.top<v.bottom){schedule();say('Jumped to message.');return true;}
      await sleep(150);
    }
    if(ctx.valid()){const n=messages().find(x=>key(x)===id);if(n){const v=scrollBounds(scroller()),b=n.getBoundingClientRect();if(b.bottom>v.top&&b.top<v.bottom){schedule();say('Message visible; layout may still be settling.');return true;}}}
    return false;
  }
  function targetDirection(id){
    const target=indexed.findIndex(r=>r.id===id);if(target<0)return 0;
    const lookup=new Map(indexed.map((r,i)=>[r.id,i]));
    const loaded=messages().map(n=>lookup.get(key(n))).filter(i=>i!==undefined);
    if(loaded.length){const lo=Math.min(...loaded),hi=Math.max(...loaded);if(target<lo)return -1;if(target>hi)return 1;}
    const record=indexed[target],turns=messages().map(turnIndex).filter(x=>x!==null);
    if(record.turn!==null&&turns.length){if(record.turn<Math.min(...turns))return -1;if(record.turn>Math.max(...turns))return 1;}
    return 0;
  }
  async function jumpTo(id){
    if(exporting||route!==location.pathname)return;$('nav').hidden=true;promptAnchor=null;
    const ctx=navContext();const originalScroller=scroller(),originalTop=originalScroller.scrollTop;
    try{
      if(messages().some(n=>key(n)===id)&&await settleMessage(id,ctx))return;
      if(!ctx.valid())return;
      const direction=targetDirection(id);
      if(!direction){say('Target is not loaded or its direction is unknown. Rescan the active branch.');return;}
      say('Finding indexed message '+(direction>0?'below…':'above…'));
      let stable=0,last='';
      for(let i=0;i<160&&ctx.valid();i++){
        if(messages().some(n=>key(n)===id)&&await settleMessage(id,ctx))return;
        if(!ctx.valid())return;
        const d=targetDirection(id);if(d&&d!==direction)break;
        const sc=scroller(),max=Math.max(0,sc.scrollHeight-sc.clientHeight),top=sc.scrollTop;
        const sig=top+':'+max+':'+messages().map(key).join('|');
        stable=sig===last?stable+1:0;last=sig;if(stable>=5)break;
        scrollInstant(sc,Math.max(0,Math.min(max,top+direction*Math.max(80,sc.clientHeight*.65))));
        await sleep(220);
      }
      if(ctx.valid()){if(scroller()===originalScroller)scrollInstant(originalScroller,originalTop);say('Message not found nearby; rescan the active branch.');}
    }finally{finishNavigation(ctx);}
  }
  function download(filename, data, type) {
    const url = URL.createObjectURL(new Blob([data], { type }));
    const a = document.createElement('a'); a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  // Minimal ZIP32 writer (stored entries, UTF-8 filenames, CRC32). No third-party libraries.
  const crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
  function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
  function zipFiles(files){const enc=new TextEncoder(),chunks=[],central=[];let offset=0,centralSize=0;
    for(const f of files){const name=enc.encode(f.name),data=f.data,crc=crc32(data);const h=new Uint8Array(30+name.length),v=new DataView(h.buffer);
      v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(12,33,true);v.setUint32(14,crc,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,name.length,true);h.set(name,30);chunks.push(h,data);
      const c=new Uint8Array(46+name.length),cv=new DataView(c.buffer);cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x800,true);cv.setUint16(14,33,true);cv.setUint32(16,crc,true);cv.setUint32(20,data.length,true);cv.setUint32(24,data.length,true);cv.setUint16(28,name.length,true);cv.setUint32(42,offset,true);c.set(name,46);central.push(c);centralSize+=c.length;offset+=h.length+data.length;
    }const end=new Uint8Array(22),ev=new DataView(end.buffer);ev.setUint32(0,0x06054b50,true);ev.setUint16(8,files.length,true);ev.setUint16(10,files.length,true);ev.setUint32(12,centralSize,true);ev.setUint32(16,offset,true);return new Blob([...chunks,...central,end],{type:'application/zip'});}
  async function imageArchive(records,title,warning,source,check){
    const files=[],manifest=[],cache=new Map(),enc=new TextEncoder();let total=0,number=0;
    const maxFile=20*1024*1024,maxTotal=100*1024*1024,maxImages=500;
    const extensions={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif','image/avif':'avif','image/bmp':'bmp','image/x-icon':'ico'};
    for(const [i,r] of records.entries()){
      const paths=[];
      for(const im of r.images||[]){let path='',reason='';const raw=im.src;const cached=cache.get(raw);
        if(cached){({path,reason}=cached);}else if(!check()){reason='Cancelled or conversation changed';}else if(!raw){reason='No image source';}else if(number>=maxImages||total>=maxTotal){reason='Archive safety limit';}else{
          number++;say(`Archiving images · ${number} attempted`);
          try{const u=new URL(raw,location.href);if(!['https:','blob:','data:'].includes(u.protocol))throw Error('Unsupported image URL');
            const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),12000);
            try{const response=await fetch(u.href,{credentials:u.origin===location.origin?'same-origin':'omit',referrerPolicy:'no-referrer',signal:controller.signal});if(!response.ok)throw Error('HTTP '+response.status);
              const mime=(response.headers.get('content-type')||'').split(';')[0].toLowerCase();if(!extensions[mime])throw Error('Unsupported image type');
              const reader=response.body?.getReader();if(!reader)throw Error('Image body unavailable');const chunks=[];let len=0;try{while(true){const {done,value}=await reader.read();if(done)break;len+=value.length;if(len>maxFile||total+len>maxTotal||!check())throw Error('Size limit or cancelled');chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
              const data=new Uint8Array(len);let off=0;for(const c of chunks){data.set(c,off);off+=c.length;}if(!len)throw Error('Empty image');path=`images/image-${String(number).padStart(4,'0')}.${extensions[mime]}`;files.push({name:path,data});total+=len;
            }finally{clearTimeout(timer);}
          }catch(e){reason=e.name==='AbortError'?'Image request timed out':(e.message||'Image unavailable');}cache.set(raw,{path,reason});
        }
        paths.push(path);manifest.push({message:i+1,alt:im.alt,file:path||null,reason:reason||null});
      }
      r.markdown=r.markdown.replace(/\[Image: ([^\]]*)\]\{OVIMG:(\d+)\}/g,(_,alt,j)=>paths[j]?`![${alt}](${paths[j]})`:`[Image unavailable: ${alt}]`);delete r.images;
    }
    const missing=manifest.filter(x=>!x.file).length;const note=[warning,missing?`${missing} image occurrence(s) unavailable; see images.json.`:''].filter(Boolean).join(' ');
    files.unshift({name:'conversation.md',data:enc.encode(serialize(records,title,note,'md',source))},{name:'images.json',data:enc.encode(JSON.stringify({imageOccurrences:manifest.length,uniqueFiles:files.length,missing,images:manifest},null,2))});
    return {blob:zipFiles(files),missing,saved:files.length-2};
  }
  function serialize(records, title, warning, format, source) {
    const info = { title, exportedAt: new Date().toISOString(), source, scope: 'Active rendered conversation branch; best effort', warning: warning || null, tokenMethod:tokenMethod(), messageCount: records.length, estimatedTokens: records.reduce((a,b) => a + b.estimatedTokens, 0), messages: records };
    info.tokenBreakdown=Object.fromEntries(['user','assistant'].map(role=>[role,{messages:records.filter(r=>r.role===role).length,estimatedTokens:records.filter(r=>r.role===role).reduce((sum,r)=>sum+r.estimatedTokens,0)}]));
    if (format === 'json') return JSON.stringify(info, null, 2);
    const markdown = format === 'md';
    const head = `${markdown ? '# ' : ''}${title}\n\nExported: ${info.exportedAt}\nMessages: ${info.messageCount}\nApproximate tokens: ${info.estimatedTokens}\nUser tokens: ${info.tokenBreakdown.user.estimatedTokens} · Assistant tokens: ${info.tokenBreakdown.assistant.estimatedTokens}\nScope: ${info.scope}\nToken method: ${info.tokenMethod}\n${warning ? 'WARNING: ' + warning + '\n' : ''}`;
    return head.trimEnd() + records.map((r,i) => `\n\n${markdown ? '## ' : ''}${i+1}. ${r.role === 'user' ? 'You' : 'ChatGPT'} (~${r.estimatedTokens} tokens)\n\n${markdown ? r.markdown : r.text}`).join(markdown ? '\n\n---' : '\n\n' ) + '\n';
  }
  let previewData=null,previewSaving=false;
  const plainRecords=rs=>rs.map(({images,...r})=>({...r,markdown:r.markdown.replace(/\{OVIMG:\d+\}/g,'')}));
  function codeArchive(records,title,warning,source){const files=[],manifest=[],enc=new TextEncoder();const exts={javascript:'js',js:'js',typescript:'ts',ts:'ts',python:'py',py:'py',bash:'sh',sh:'sh',powershell:'ps1',json:'json',html:'html',css:'css',sql:'sql',rust:'rs',go:'go',java:'java',cpp:'cpp','c++':'cpp',c:'c',csharp:'cs',yaml:'yaml',yml:'yml',markdown:'md',xml:'xml',ruby:'rb',php:'php',swift:'swift',kotlin:'kt'};for(const [i,r] of records.entries()){let active=null,lines=[];for(const line of r.markdown.split('\n')){const m=line.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);if(!active&&m){active={f:m[1],lang:m[2].trim().split(/\s+/)[0].toLowerCase()};lines=[];}else if(active&&m&&m[1][0]===active.f[0]&&m[1].length>=active.f.length&&!m[2].trim()){const name=`code/message-${String(i+1).padStart(4,'0')}-block-${String(manifest.length+1).padStart(4,'0')}.${exts[active.lang]||'txt'}`;files.push({name,data:enc.encode(lines.join('\n')+'\n')});manifest.push({message:i+1,id:r.id,language:active.lang||null,file:name});active=null;}else if(active)lines.push(line);}}files.unshift({name:'code-manifest.json',data:enc.encode(JSON.stringify({count:manifest.length,warning,blocks:manifest},null,2))},{name:'conversation.md',data:enc.encode(serialize(plainRecords(records),title,warning,'md',source))});return {blob:zipFiles(files),count:manifest.length};}
  function selection(){if(!previewData)return [];const rs=previewData.records;const scope=$('scope').value;if(scope==='marks')return rs.filter(r=>marks().includes(r.id));if(scope==='range'){const a=Number($('rangeFrom').value),b=Number($('rangeTo').value);return Number.isInteger(a)&&Number.isInteger(b)&&a>=1&&b>=a&&b<=rs.length?rs.slice(a-1,b):[];}return rs;}
  function selectionWarning(){return [previewData?.warning,$('scope').value!=='all'?'Intentional selection from scanned conversation (renumbered in export).':''].filter(Boolean).join(' ');}
  function renderPreview(){if(!previewData)return;const rs=selection(),d=previewData;const text=serialize(plainRecords(rs),d.title,selectionWarning(),'md',d.source);$('selectionCount').textContent=`Selected ${rs.length} of ${d.records.length} messages · ~${rs.reduce((a,r)=>a+r.estimatedTokens,0).toLocaleString()} tokens${text.length>250000?' · preview truncated at 250,000 characters (download is complete)':''}`;$('previewText').value=text.slice(0,250000);$('previewSave').disabled=previewSaving||!rs.length;$('previewCopy').disabled=!rs.length;}
  function openPreview(d,format){closeAdvanced();$('nav').hidden=true;$('settingsDialog').hidden=true;previewData=d;$('scope').value='all';$('rangeFrom').value=1;$('rangeTo').value=d.records.length;$('rangeFrom').max=$('rangeTo').max=d.records.length;$('previewFormat').value=format;const v=d.verification;$('verification').textContent=`Verification (best effort): beginning ${v.reachedTop?'reached':'not confirmed'} · end ${v.reachedBottom?'reached':'not confirmed'} · ${v.unique} unique records · ${v.knownTurns} visible numbered turn shells.\n${d.warning||'No scan warnings. This does not prove the server transcript is complete.'}`;$('exportDialog').hidden=false;renderPreview();}
  $('preview').onclick=()=>{if(exporting)return;scanMode='preview';$('export').click();};$('previewClose').onclick=()=>{$('exportDialog').hidden=true;previewData=null;};for(const id of ['scope','rangeFrom','rangeTo','previewFormat'])$(id).oninput=renderPreview;
  $('previewCopy').onclick=()=>{if(previewData)copyText(serialize(plainRecords(selection()),previewData.title,selectionWarning(),'md',previewData.source));};
  $('previewSave').onclick=async()=>{const d=previewData;if(!d||d.route!==location.pathname||exporting||previewSaving)return;const rs=selection().map(r=>({...r,images:r.images?.map(x=>({...x}))}));if(!rs.length)return;const warning=selectionWarning();if(d.warning&&!confirm('Scan warnings exist. Save the selected best-effort export?'))return;const f=$('previewFormat').value,base=d.title.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,100)||'chatgpt-chat',filename=`${base}-${$('scope').value}-${new Date().toISOString().slice(0,10)}.${['zip','code'].includes(f)?'zip':f}`;previewSaving=true;$('previewSave').disabled=true;try{if(f==='zip'){const a=await imageArchive(rs,d.title,warning,d.source,()=>d.route===location.pathname&&previewData===d);if(d.route!==location.pathname||previewData!==d)return;download(filename,a.blob,'application/zip');say(`Exported ${rs.length} messages · ${a.saved} images · ${a.missing} unavailable.`);}else if(f==='code'){const a=codeArchive(rs,d.title,warning,d.source);download(filename,a.blob,'application/zip');say(`Exported ${a.count} code blocks.`);}else{download(filename,serialize(plainRecords(rs),d.title,warning,f,d.source),f==='json'?'application/json':'text/plain;charset=utf-8');say(`Exported ${rs.length} selected messages.`);}}catch(e){say('Export failed: '+e.message);}finally{previewSaving=false;if(previewData)renderPreview();}};
  function syncSettings(){for(const [id,key] of [['remember','scrollMemory'],['alwaysPreview','preview'],['shortcuts','shortcuts']])$(id).checked=!!prefs[key];for(const k of ['toggleKey','navKey','exportKey','collapseKey'])$(k).value=prefs[k];$('tokenizer').value=prefs.tokenizer;updateTokenNote();$('theme').value=prefs.theme;$('autoBackup').checked=!!prefs.autoBackup;$('dialogMemory').checked=!!prefs.dialogMemory;applyAppearance();$('helpText').textContent=`Alt+Shift+${prefs.toggleKey}: toggle panel · Alt+Shift+${prefs.navKey}: Navigator · Alt+Shift+${prefs.exportKey}: export · Alt+Shift+${prefs.collapseKey}: collapse/expand · Esc: close dialogs. Drag a dialog header to move it or its bottom-right handle to resize. Scan before searching unloaded messages. Use ↑/↓ Prompt to move between user prompts; Navigator → Minimap shows indexed messages. Commands: Ctrl+Alt+P (outside editable fields). Notes are private local text and excluded from exports and backups. Export warnings mean completeness is not verified. If message detection fails, refresh an existing chat or run Compatibility diagnostics.`;$('auto').checked=!!prefs.autoCollapse;$('wheel').checked=!!prefs.wheel;$('format').value=prefs.format;}
  $('settings').onclick=()=>{closeAdvanced();$('nav').hidden=true;$('exportDialog').hidden=true;previewData=null;syncSettings();$('settingsDialog').hidden=false;};$('settingsClose').onclick=()=>{$('settingsDialog').hidden=true;};
  for(const [id,k] of [['remember','scrollMemory'],['alwaysPreview','preview'],['shortcuts','shortcuts']])$(id).onchange=()=>{prefs[k]=$(id).checked;savePrefs();};
  $('saveKeys').onclick=()=>{const ks=['toggleKey','navKey','exportKey','collapseKey'],values=ks.map(k=>$(k).value.toUpperCase());if(values.some(x=>!(/^[A-Z]$/).test(x))||new Set(values).size!==4){$('diagnostic').textContent='Choose four distinct A–Z letters.';return;}ks.forEach((k,i)=>prefs[k]=values[i]);savePrefs();$('diagnostic').textContent='Shortcuts saved.';};
  $('tokenizer').onchange=()=>{prefs.tokenizer=$('tokenizer').value;savePrefs();resetTokenCounts();updateTokenNote();};
  $('vocabFile').onchange=async()=>{const f=$('vocabFile').files[0];if(!f)return;const gen=++vocabGeneration;try{if(f.size>8*1024*1024)throw Error('Vocabulary too large');const text=await f.text(),map=parseVocab(text);if(gen!==vocabGeneration)return;vocab=map;prefs.tokenizer='bpe';savePrefs();resetTokenCounts();vocabState='Saving locally…';syncSettings();try{await vocabStorage('put',text);if(gen===vocabGeneration)vocabState='Saved locally';}catch(e){if(gen===vocabGeneration)vocabState='Session only: '+e.message;}if(gen===vocabGeneration)updateTokenNote();}catch(e){if(gen===vocabGeneration)$('tokenNote').textContent='Import failed: '+e.message;}finally{$('vocabFile').value='';}};
  $('forgetVocab').onclick=async()=>{++vocabGeneration;vocab=null;prefs.tokenizer='estimate';savePrefs();resetTokenCounts();try{await vocabStorage('delete');vocabState='No saved vocabulary';}catch(e){vocabState='Could not delete saved file: '+e.message;}syncSettings();};
  $('theme').onchange=()=>{prefs.theme=$('theme').value;savePrefs();applyAppearance();};$('autoBackup').onchange=()=>{prefs.autoBackup=$('autoBackup').checked;savePrefs();};$('dialogMemory').onchange=()=>{prefs.dialogMemory=$('dialogMemory').checked;savePrefs();for(const id of dialogs)applyGeometry($(id),geometry[id]);};
  $('resetGeometry').onclick=()=>{geometry={};store(geometryKey,geometry);for(const id of dialogs)applyGeometry($(id),null);queueBackup();$('diagnostic').textContent='Dialog layouts reset.';};
  $('latestBackup').onclick=()=>{const last=readObject(recoveryKey).entries?.[0];if(!last)return $('diagnostic').textContent='No local recovery backup yet.';download('chatgpt-toolkit-recovery.json',JSON.stringify(last.data,null,2),'application/json');$('diagnostic').textContent='Recovery backup from '+new Date(last.at).toLocaleString();};
  $('clearRecovery').onclick=()=>{clearTimeout(backupTimer);store(recoveryKey,{entries:[]});$('diagnostic').textContent='Recovery backups cleared.';};
  window.addEventListener('pagehide',()=>{clearTimeout(backupTimer);recoverySnapshot();});
  restoreVocab();
  $('backup').onclick=()=>download('chatgpt-toolkit-settings.json',JSON.stringify(snapshot(),null,2),'application/json');$('restore').onclick=()=>$('backupFile').click();
  $('backupFile').onchange=async()=>{try{const f=$('backupFile').files[0];if(!f)return;if(f.size>2*1024*1024)throw Error('Backup too large');const d=JSON.parse(await f.text());if(d.version!==1||!d.prefs||!d.bookmarks||typeof d.bookmarks!=='object')throw Error('Invalid backup');if(!confirm('Replace toolkit preferences, bookmarks and scroll history with this backup?'))return;recoverySnapshot(true);const next={...prefs};for(const k of ['autoCollapse','wheel','scrollMemory','preview','shortcuts','autoBackup','dialogMemory'])if(typeof d.prefs[k]==='boolean')next[k]=d.prefs[k];if(['md','txt','json','zip','code'].includes(d.prefs.format))next.format=d.prefs.format;if(['estimate','bpe'].includes(d.prefs.tokenizer))next.tokenizer=d.prefs.tokenizer;const keys=['toggleKey','navKey','exportKey','collapseKey'],values=keys.map(k=>d.prefs[k]);if(values.every(x=>typeof x==='string'&&/^[A-Z]$/.test(x))&&new Set(values).size===4)keys.forEach((k,i)=>next[k]=values[i]);const validRoute=k=>k.startsWith('/')&&!['__proto__','constructor','prototype'].includes(k);const bm=Object.fromEntries(Object.entries(d.bookmarks).filter(([k,v])=>validRoute(k)&&Array.isArray(v)).map(([k,v])=>[k,v.filter(x=>typeof x==='string').slice(0,10000)]));const nm=Object.fromEntries(Object.entries(d.names||{}).filter(([k,v])=>validRoute(k)&&v&&typeof v==='object').map(([k,v])=>[k,Object.fromEntries(Object.entries(v).filter(([id,t])=>bm[k]?.includes(id)&&typeof t==='string').map(([id,t])=>[id,t.slice(0,120)]))]));const ps=Object.fromEntries(Object.entries(d.positions||{}).filter(([k,v])=>validRoute(k)&&v&&Number.isFinite(v.top)&&Number.isFinite(v.offset)&&Number.isFinite(v.at)&&(v.anchor===null||typeof v.anchor==='string')).slice(0,200));if(['dark','light','system'].includes(d.prefs.theme))next.theme=d.prefs.theme;if(Array.isArray(d.prefs.hiddenFeatures))next.hiddenFeatures=d.prefs.hiddenFeatures.filter(k=>Object.hasOwn(featureLabels,k));geometry=Object.fromEntries(Object.entries(d.geometry||{}).filter(([k,g])=>dialogs.includes(k)&&g&&['x','y','w','h'].every(a=>Number.isFinite(g[a]))&&g.w>0&&g.h>0));store(geometryKey,geometry);prefs=next;bookmarks=bm;names=nm;positions=ps;savePrefs();store(bookmarkKey,bookmarks);store(namesKey,names);store(positionsKey,positions);syncSettings();for(const id of dialogs)applyGeometry($(id),geometry[id]);resetTokenCounts();$('diagnostic').textContent='Backup imported.';}catch(e){$('diagnostic').textContent='Import failed: '+e.message;}finally{$('backupFile').value='';}};
  $('clearPositions').onclick=()=>{positions={};store(positionsKey,positions);queueBackup();$('diagnostic').textContent='Scroll history cleared.';};
  $('diagnose').onclick=()=>{const ns=messages(),sc=scroller();$('diagnostic').textContent=`Toolkit 1.2.2\nLayout: ${layout}\nDetected: ${ns.length}; unique IDs: ${new Set(ns.map(key)).size}; fallback IDs: ${ns.filter(n=>key(n).includes('fallback-')).length}\nScroller: ${sc.tagName} (${sc.clientHeight}/${sc.scrollHeight}px)\nRight gutter: ${available}px\nIndex: ${indexed.length}; ${indexComplete?'both ends reached':'partial/unverified'}\nToken method: ${tokenMethod()}\nVocabulary: ${vocabState}\nTheme: ${prefs.theme}\nRecovery snapshots: ${readObject(recoveryKey).entries?.length||0}\n${ns.length?'Supported message layout detected.':'No supported message layout found. Try refreshing an existing chat.'}`;};

  // Advanced navigation: uses the existing in-memory transcript index, never an API.
  function viewportMessages(){
    const sc=scroller(), bounds=sc.getBoundingClientRect();
    const top=sc===document.scrollingElement?0:Math.max(0,bounds.top);
    const bottom=sc===document.scrollingElement?innerHeight:Math.min(innerHeight,bounds.bottom);
    return {top,bottom,nodes:messages().map(n=>({n,id:key(n),box:n.getBoundingClientRect()})).filter(x=>x.box.bottom>top&&x.box.top<bottom)};
  }
  function updateMapViewport(){
    if($('nav').hidden||tab!=='map'||exporting)return;
    const visible=new Set(viewportMessages().nodes.map(x=>x.id));let first=-1,last=-1;
    for(const [i,marker] of [...$('navresults').querySelectorAll('.map-marker')].entries()){
      const yes=visible.has(marker.dataset.messageId);marker.dataset.visible=String(yes);
      if(yes){if(first<0)first=i;last=i;}
    }
    $('mapLegend').textContent='Blue: user · Gray: assistant · outlined: viewport · ★ bookmark · N note'+(first>=0?' · visible '+(first+1)+'–'+(last+1):' · viewport not indexed');
  }
  let mapFrame=0;
  function renderMinimap(result){
    const max=indexed.reduce((m,r)=>Math.max(m,r.estimatedTokens||0),1),list=document.createElement('div');list.className='map-list';
    $('navnote').textContent=indexed.length+' indexed messages · '+(indexComplete?'scan reached both ends':'partial index; scan for full chat')+(indexWarning?' · '+indexWarning:'');
    for(const [i,r] of indexed.entries()){
      const marker=document.createElement('button');marker.className='map-marker';marker.type='button';marker.dataset.messageId=r.id;marker.dataset.role=r.role;
      const name=(i+1)+'. '+(r.role==='user'?'You':'AI')+' — '+r.text.replace(/\s+/g,' ').slice(0,100);
      marker.title=name;marker.setAttribute('aria-label',name);
      const number=document.createElement('span');number.className='map-number';number.textContent=String(i+1);
      const track=document.createElement('span');track.className='map-track';const bar=document.createElement('span');bar.className='map-bar';bar.style.width=Math.max(4,Math.round(20*Math.sqrt((r.estimatedTokens||0)/max)))+'%';bar.style.height='8px';const label=document.createElement('span');label.className='map-label';label.textContent=(r.role==='user'?'You: ':'AI: ')+(r.text.replace(/\s+/g,' ').trim().slice(0,100)||'[image]');track.append(bar,label);
      const flags=document.createElement('span');flags.className='map-flags';if(marks().includes(r.id)){const star=document.createElement('span');star.className='map-bookmark';star.textContent='★ ';flags.append(star);}if(noteFor(r.id))flags.append('N');
      marker.append(number,track,flags);marker.onclick=()=>jumpTo(r.id);list.append(marker);
    }
    if(!indexed.length){const empty=document.createElement('p');empty.textContent='No indexed messages. Scan the conversation.';list.append(empty);}
    result.append(list);updateMapViewport();
  }
  function refreshMapIfNeeded(){
    if($('nav').hidden||tab!=='map'||exporting)return;
    const ids=new Set(indexed.map(r=>r.id));if(messages().some(n=>!ids.has(key(n)))){refreshVisibleIndex();renderNavigator();}
    else updateMapViewport();
  }
  document.addEventListener('scroll',()=>{if($('nav').hidden||tab!=='map'||exporting||mapFrame)return;mapFrame=requestAnimationFrame(()=>{mapFrame=0;updateMapViewport();});},true);
  // Keep prompt identity separate from pixel position.
  function promptSample(){
    return messages().map(n=>({id:key(n),role:role(n),turn:turnIndex(n),box:n.getBoundingClientRect()}));
  }
  function visibleIn(box,v){return box.bottom>v.top&&box.top<v.bottom;}
  function promptAnchorIndex(sample,sc,v){
    if(promptAnchor?.route===route&&promptAnchor.sc===sc&&Math.abs(sc.scrollTop-promptAnchor.top)<90){
      const i=sample.findIndex(x=>x.id===promptAnchor.id);
      if(i>=0&&visibleIn(sample[i].box,v))return i;
    }
    const line=(v.top+v.bottom)/2;
    const i=sample.findIndex(x=>x.box.top<=line&&x.box.bottom>=line);
    return i>=0?i:null;
  }
  async function landPrompt(item,ctx){
    if(!ctx.valid())return false;
    const sc=scroller();
    promptAnchor={id:item.id,route,sc,top:sc.scrollTop};
    const pending=settleMessage(item.id,ctx);promptAnchor.top=sc.scrollTop;
    const ok=await pending;
    if(ctx.valid()&&ok){promptAnchor={id:item.id,route,sc:scroller(),top:scroller().scrollTop};return true;}
    if(ctx.valid())promptAnchor=null;return false;
  }
  async function stepPrompt(direction){
    if(exporting||route!==location.pathname||!messages().length)return;
    const ctx=navContext(),originalScroller=scroller(),originalTop=originalScroller.scrollTop;
    const initial=promptSample(),v=scrollBounds(originalScroller),line=(v.top+v.bottom)/2;
    const anchor=promptAnchorIndex(initial,originalScroller,v),origin=anchor===null?null:initial[anchor];
    const ordered=direction>0?initial:[...initial].reverse();
    const nearest=ordered.find(x=>x.role==='user'&&(anchor!==null?direction*(initial.indexOf(x)-anchor)>0:direction>0?x.box.top>line:x.box.bottom<line));
    const seen=new Set(initial.map(x=>x.id));
    let previous=initial,stable=0,last='';
    try{
      if(nearest&&await landPrompt(nearest,ctx))return;
      if(!ctx.valid())return;
      say(direction>0?'Looking for the next prompt…':'Looking for the previous prompt…');
      for(let i=0;i<240&&ctx.valid();i++){
        const sc=messages().length?scroller():originalScroller;
        if(!sc.isConnected)break;
        const max=Math.max(0,sc.scrollHeight-sc.clientHeight),top=sc.scrollTop;
        const sig=top+':'+max+':'+previous.map(x=>x.id).join('|');
        stable=sig===last?stable+1:0;last=sig;if(stable>=8)break;
        scrollInstant(sc,Math.max(0,Math.min(max,top+direction*Math.max(60,sc.clientHeight*.42))));
        await sleep(280);if(!ctx.valid())return;
        const sample=promptSample();if(!sample.length)continue;
        const currentView=scrollBounds(sc),oldIds=new Set(previous.map(x=>x.id));
        const overlap=sample.map((x,j)=>oldIds.has(x.id)?j:-1).filter(j=>j>=0);
        const frontier=overlap.length?(direction>0?Math.max(...overlap):Math.min(...overlap)):null;
        const knownTurns=previous.map(x=>x.turn).filter(t=>t!==null);
        const turnBoundary=knownTurns.length?(direction>0?Math.max(...knownTurns):Math.min(...knownTurns)):null;
        const candidates=sample.filter((x,j)=>{
          if(x.role!=='user'||seen.has(x.id)||x.id===origin?.id)return false;
          if(origin?.turn!=null&&x.turn!=null&&direction*(x.turn-origin.turn)<=0)return false;
          if(frontier!==null)return direction*(j-frontier)>0;
          if(turnBoundary!==null&&x.turn!==null)return direction*(x.turn-turnBoundary)>0;
          return visibleIn(x.box,currentView)&&direction*(sc.scrollTop-top)>0;
        });
        for(const x of sample)seen.add(x.id);previous=sample;
        if(direction<0)candidates.reverse();
        if(candidates.length&&await landPrompt(candidates[0],ctx))return;
      }
      if(ctx.valid()){if(originalScroller.isConnected)scrollInstant(originalScroller,originalTop);say('No '+(direction>0?'later':'earlier')+' prompt found within navigation limit.');}
    }finally{finishNavigation(ctx);}
  }
  $('previousPrompt').onclick=()=>stepPrompt(-1);$('nextPrompt').onclick=()=>stepPrompt(1);
  function openNote(id,fromNav){
    if(exporting||route!==location.pathname||!route.includes('/c/'))return say('Notes require a saved conversation.');
    closeAdvanced();noteTarget={path:route,id};noteFromNav=fromNav;$('nav').hidden=true;$('settingsDialog').hidden=true;$('exportDialog').hidden=true;previewData=null;
    $('noteContext').textContent='Message: '+(indexed.find(r=>r.id===id)?.text||messages().find(n=>key(n)===id)?.textContent||id).replace(/\s+/g,' ').slice(0,180);
    $('noteText').value=noteFor(id);$('noteStatus').textContent='';$('noteDelete').disabled=!noteFor(id);$('noteDialog').hidden=false;$('noteText').focus();
  }
  function finishNote(){
    const back=noteFromNav;closeAdvanced();schedule();if(back){$('nav').hidden=false;renderNavigator();}
  }
  function commitNote(value){
    if(!noteTarget||noteTarget.path!==route||route!==location.pathname||exporting)return;
    if(!saveNote(noteTarget.id,value)){$('noteStatus').textContent='Could not save note. Check browser storage availability.';return;}
    finishNote();say(value.trim()?'Private note saved.':'Private note deleted.');
  }
  $('noteClose').onclick=finishNote;$('noteSave').onclick=()=>commitNote($('noteText').value);$('noteDelete').onclick=()=>{if(confirm('Delete this private message note?'))commitNote('');};
  $('clearAnnotations').onclick=()=>{if(!confirm('Delete all private message notes on this browser origin? This cannot be undone.'))return;if(store(notesKey,{})){annotations={};schedule();$('diagnostic').textContent='All local message notes cleared.';}else $('diagnostic').textContent='Could not clear message notes.';};
  function openNavTab(name){$('navigator').click();tab=name;renderNavigator();if(name==='search')$('query').focus();}
  const commandActions=[
    ['Previous prompt','jump user message up',()=>stepPrompt(-1)],['Next prompt','jump user message down',()=>stepPrompt(1)],
    ['Go to top','oldest beginning',()=>$('top').click()],['Go to bottom','latest end',()=>$('bottom').click()],
    ['Collapse / expand replies','fold responses',()=>$('collapse').click()],['Conversation outline','navigator headings',()=>openNavTab('outline')],
    ['Search conversation','find messages',()=>openNavTab('search')],['Conversation minimap','overview viewport',()=>openNavTab('map')],
    ['Bookmarks','saved milestones',()=>openNavTab('marks')],['Private message notes','annotations',()=>openNavTab('notes')],
    ['Scan entire chat','index full conversation',()=>{$('navigator').click();$('navscan').click();}],
    ['Export chat','download transcript',()=>$('export').click()],['Preview / select export','range bookmarks',()=>$('preview').click()],
    ['Toolkit settings','preferences customization',()=>$('settings').click()]
  ];
  let commandMatches=[],commandIndex=0,commandRunning=false;
  function highlightCommand(scroll=false){
    const buttons=[...$('commandResults').querySelectorAll('button')];buttons.forEach((b,i)=>b.setAttribute('aria-selected',String(i===commandIndex)));
    $('commandRun').disabled=!commandMatches[commandIndex];
    if(scroll&&buttons[commandIndex]){
      const box=buttons[commandIndex].getBoundingClientRect(),list=$('commandResults'),area=list.getBoundingClientRect();
      if(box.top<area.top)list.scrollTop-=area.top-box.top;else if(box.bottom>area.bottom)list.scrollTop+=box.bottom-area.bottom;
    }
  }
  function runCommand(i){
    const item=commandMatches[i];
    if(commandRunning||!item||exporting||route!==location.pathname||$('paletteDialog').hidden)return;
    commandRunning=true;
    try{closeAdvanced();say('Running: '+item[0]);item[2]();}
    catch(err){$('paletteDialog').hidden=false;$('commandStatus').textContent='Command failed: '+(err?.message||'unknown error');}
    finally{commandRunning=false;}
  }
  const normalizeCommand=value=>value.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  function renderCommands(){
    const query=normalizeCommand($('commandQuery').value),words=query.split(/\s+/).filter(Boolean);
    commandMatches=commandActions.map((c,i)=>({c,i,title:normalizeCommand(c[0]),all:normalizeCommand(c[0]+' '+c[1])})).filter(x=>words.every(w=>x.all.includes(w))).sort((a,b)=>(b.title===query)-(a.title===query)||(b.title.startsWith(query))-(a.title.startsWith(query))||a.i-b.i).map(x=>x.c);commandIndex=0;
    const result=$('commandResults');result.replaceChildren();
    for(const [i,c] of commandMatches.entries()){const b=document.createElement('button');b.type='button';b.textContent=c[0];b.setAttribute('role','option');b.onclick=e=>{e.preventDefault();e.stopPropagation();commandIndex=i;runCommand(i);};result.append(b);}
    if(!commandMatches.length){const e=document.createElement('div');e.textContent='No matching commands.';result.append(e);}
    $('commandStatus').textContent=commandMatches.length+' matching command'+(commandMatches.length===1?'':'s');highlightCommand();
  }
  $('palette').onclick=()=>{if(exporting||route!==location.pathname||!messages().length)return;closeAdvanced();$('nav').hidden=true;$('settingsDialog').hidden=true;$('exportDialog').hidden=true;previewData=null;$('commandQuery').value='';$('paletteDialog').hidden=false;renderCommands();$('commandQuery').focus({preventScroll:true});};
  $('paletteClose').onclick=closeAdvanced;
  $('commandQuery').addEventListener('input',e=>{e.stopPropagation();renderCommands();});
  $('commandRun').onclick=()=>runCommand(commandIndex);
  window.addEventListener('keydown',e=>{
    if($('paletteDialog').hidden||!e.composedPath().includes($('paletteDialog'))||e.isComposing)return;
    const key=e.key;if(!['ArrowDown','ArrowUp','Enter','Escape'].includes(key))return;
    if(key==='Enter'&&!e.composedPath().includes($('commandQuery'))&&!e.composedPath().includes($('commandResults')))return;
    e.preventDefault();e.stopImmediatePropagation();
    if(key==='Escape'){closeAdvanced();return;}
    if(!commandMatches.length)return;
    if(key==='Enter'){if(e.repeat)return;const active=shadow.activeElement,buttons=[...$('commandResults').querySelectorAll('button')],idx=buttons.indexOf(active);runCommand(idx>=0?idx:commandIndex);}
    else{commandIndex=(commandIndex+(key==='ArrowDown'?1:-1)+commandMatches.length)%commandMatches.length;highlightCommand(true);$('commandQuery').focus({preventScroll:true});}
  },true);

  $('export').onclick = async () => {
    if (exporting) { cancelled = true; say('Stopping…'); return; }
    if (!messages().length) {scanMode='export';return say('No supported message layout detected. Send a screenshot of this panel.');}
    closeAdvanced();exporting = true; cancelled = false; stopWheel(); stopNavigation();
    const initialRoute = location.pathname, initialUrl = location.href, title = document.title.replace(/\s*[-–|]\s*ChatGPT\s*$/i, '').trim() || 'ChatGPT conversation';
    const mode=scanMode;scanMode='export';const format = ['md','json','txt','zip','code'].includes(prefs.format) ? prefs.format : 'md';
    const s = scroller(), originalTop = s.scrollTop, originalBehavior = s.style.scrollBehavior;
    const collected = new Map(), order = [], warnings = new Set();
    const start = Date.now(); let reachedTop = false, reachedBottom = false;
    const oldAnchor = messages().find(n => n.getBoundingClientRect().bottom > 0);
    const anchorId = oldAnchor && key(oldAnchor); const anchorY = oldAnchor?.getBoundingClientRect().top;
    const check = () => !cancelled && location.pathname === initialRoute && Date.now() - start < 15 * 60 * 1000;
    const capture = () => {
      const nodes = messages(), ids = [];
      for (const n of nodes) { const r = record(n,mode==='preview'||(mode==='export'&&(format==='zip'||prefs.preview))); if (!r.markdown && !r.text) continue; ids.push(r.id); const prev = collected.get(r.id); if (!prev || r.markdown.length >= prev.markdown.length) collected.set(r.id,r); if (r.id.includes('fallback-')) warnings.add('Some message IDs were unavailable; duplicate or changed messages may be miscounted.'); }
      if(new Set(ids).size!==ids.length)warnings.add('Duplicate message IDs in a scroll sample; some messages may be merged.');
      if (order.length && ids.length && !ids.some(id => order.includes(id))) warnings.add('Some scroll samples did not overlap; verify that no messages were skipped.');
      mergeOrder(order, ids); return ids;
    };
    $('export').textContent = 'Cancel'; for (const id of ['top','bottom','collapse','auto','wheel','format','navigator','settings','preview','previousPrompt','nextPrompt','palette']) $(id).disabled = true;
    document.body.classList.add('ov-exporting'); s.style.scrollBehavior = 'auto';
    try {
      await sleep(300);
      // Repeatedly hit the top to give lazy-loading older messages time to settle.
      let stable = 0, last = '';
      for (let i=0; i<60 && check(); i++) {
        s.scrollTop = 0; await sleep(650);
        const sig = `${messages()[0] ? key(messages()[0]) : ''}:${s.scrollHeight}:${Math.round(s.scrollTop)}`;
        stable = sig === last && s.scrollTop <= 3 ? stable + 1 : 0; last = sig;
        say('Finding oldest messages…');
        if (stable >= 3 && messages().length) { reachedTop = true; break; }
      }
      if (!reachedTop) warnings.add('Could not confirm the beginning of the conversation.');
      let bottomStable = 0, stalled = 0, previousTop = -1, previousHeight = -1, emptySteps = 0;
      for (let step=0; step<3500 && check(); step++) {
        const ids = capture(); if (!ids.length) emptySteps++;
        const max = Math.max(0,s.scrollHeight-s.clientHeight), top = s.scrollTop;
        say(`Collecting ${collected.size} messages · ${max ? Math.min(100, Math.round(top/max*100)) : 100}% scroll`);
        if (max - top < 5) {
          bottomStable = previousHeight === s.scrollHeight && previousTop === top ? bottomStable + 1 : 0;
          if (bottomStable >= 3) { reachedBottom = true; break; }
          s.scrollTop = s.scrollHeight;
        } else {
          bottomStable = 0;
          if (Math.abs(top - previousTop) < 2) stalled++; else stalled = 0;
          if (stalled >= 5) { warnings.add('Scrolling stalled before the end.'); break; }
          s.scrollTop = Math.min(max, top + Math.max(80, Math.floor(s.clientHeight * .65)));
        }
        previousTop = top; previousHeight = s.scrollHeight;
        await sleep(max - top < 5 ? 650 : 250);
      }
      if (location.pathname === initialRoute && !cancelled) capture();
      if (!reachedBottom) warnings.add('Could not confirm the end of the conversation.');
      if (emptySteps) warnings.add('Some scroll positions contained no readable message nodes.');
      if (cancelled) warnings.add('Export cancelled; partial transcript only.');
      if (location.pathname !== initialRoute) warnings.add('Conversation changed during export; partial transcript only.');
      let records = order.map(id => collected.get(id)).filter(Boolean);
      const shells = [...main().querySelectorAll('[data-testid^="conversation-turn-"][data-turn]')];
      if (shells.length > records.length) warnings.add(`Only ${records.length} messages were collected for ${shells.length} known turns.`);
      // When every turn is numbered, sort by the UI's explicit sequence.
      if (records.length && records.every(r => r.turn !== null)) {
        records.sort((a,b) => a.turn-b.turn);
        if (records.some((r,i) => i && r.turn - records[i-1].turn > 1)) warnings.add('Numbered conversation turns have gaps; some content may be missing.');
      }
      if (!records.length) return say('No readable messages captured. No file created.');
      const warning = [...warnings].join(' '); const verification={reachedTop,reachedBottom,emptySteps,unique:records.length,knownTurns:shells.length,warnings:[...warnings]};
      if(location.pathname===initialRoute){
        indexed=records.map(({images,...r})=>({...r,markdown:r.markdown.replace(/\{OVIMG:\d+\}/g,'')}));indexComplete=reachedTop&&reachedBottom&&!warning;indexWarning=warning;
        observed=new Map(records.map(r=>[r.id,r.estimatedTokens]));roles=new Map(records.map(r=>[r.id,r.role]));
      }
      if(mode==='index'){say(`Indexed ${records.length} messages${warning?' · check warnings':''}.`);if(location.pathname===initialRoute){$('nav').hidden=false;renderNavigator();}return;}
      if(mode==='preview'||prefs.preview){if(location.pathname!==initialRoute)return say('Conversation changed; preview discarded.');openPreview({records,title,warning,source:initialUrl,verification,route:initialRoute},format);return;}
      if (warning && !confirm(`Collected ${records.length} messages, but the export may be incomplete:\n\n${warning}\n\nSave the partial/best-effort export?`)) return say('Export not saved.');
      const base = title.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,100) || 'chatgpt-chat';
      const filename=`${base}${warning ? '-check' : ''}-${new Date().toISOString().slice(0,10)}.${format==='code'?'zip':format}`;
      if(format==='zip'){const archive=await imageArchive(records,title,warning,initialUrl,check);if((cancelled||location.pathname!==initialRoute)&&!confirm('Image collection stopped. Save the partial archive?'))return say('Archive not saved.');download(filename,archive.blob,'application/zip');say(`Exported ${records.length} messages · ${archive.saved} images · ${archive.missing} unavailable.`);}
      else if(format==='code'){const archive=codeArchive(records,title,warning,initialUrl);download(filename,archive.blob,'application/zip');say(`Exported ${archive.count} code blocks.`);}
      else{download(filename,serialize(plainRecords(records),title,warning,format,initialUrl),format==='json'?'application/json':'text/plain;charset=utf-8');say(`Exported ${records.length} messages${warning?' · check warnings':' · verify completeness'}.`);}
    } catch (err) { console.error('[ChatGPT Toolkit]',err); say(`Export failed: ${err.message}`); }
    finally {
      document.body.classList.remove('ov-exporting');
      if (location.pathname === initialRoute) {
        s.scrollTop = originalTop; await sleep(300);
        const anchor = messages().find(n => key(n) === anchorId);
        if (anchor && Number.isFinite(anchorY)) s.scrollTop += anchor.getBoundingClientRect().top - anchorY;
      }
      s.style.scrollBehavior = originalBehavior; exporting = false; cancelled = false;
      $('export').textContent = 'Export chat'; for (const id of ['top','bottom','collapse','auto','wheel','format','navigator','settings','preview','previousPrompt','nextPrompt','palette']) $(id).disabled = false;
      schedule();
    }
  };
})();
