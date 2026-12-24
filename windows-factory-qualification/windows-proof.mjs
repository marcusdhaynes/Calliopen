// Disposable Windows hosted runner; real app UI via local WebView2 CDP, no actual user data/account.
import {writeFile,mkdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
const mode=process.argv[2], out=resolve(process.argv[3]), PORT=19223;
const manuscript='Synthetic Calliopen manuscript. The lighthouse is fictional.';
const heading='Synthetic Title Page';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const poll=async(fn,ms=45000)=>{const end=Date.now()+ms;let last;do{try{const v=await fn();if(v)return v}catch(e){last=e}await sleep(250)}while(Date.now()<end);throw Error('wait expired '+(last?.message||''));};
const target=await poll(async()=>{let a=await (await fetch('http://127.0.0.1:'+PORT+'/json/list')).json();return a.find(x=>/^http:\/\/tauri\.localhost(?:\/|$)/.test(x.url)&&x.webSocketDebuggerUrl)});
const ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((ok,no)=>{ws.addEventListener('open',ok,{once:true});ws.addEventListener('error',no,{once:true});});
let id=0,pending=new Map(),external=[];
ws.addEventListener('message',e=>{let m=JSON.parse(e.data);if(m.method==='Network.requestWillBeSent'&&/^https?:/.test(m.params.request.url)&&!m.params.request.url.startsWith('http://tauri.localhost/')&&!m.params.request.url.startsWith('http://127.0.0.1:'))external.push(new URL(m.params.request.url).hostname);if(!pending.has(m.id))return;let {ok,no}=pending.get(m.id);pending.delete(m.id);m.error?no(Error(JSON.stringify(m.error))):ok(m.result);});
async function call(method,params={}){let n=++id;return await Promise.race([new Promise((ok,no)=>{pending.set(n,{ok,no});ws.send(JSON.stringify({id:n,method,params}));}),sleep(15000).then(()=>{throw Error('CDP timeout '+method)})]);}
async function evalUI(expression){let r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;}
const visible="e=>!!e&&e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0&&!e.closest('[aria-hidden=true]')";
const select=(selector)=>"Array.from(document.querySelectorAll("+JSON.stringify(selector)+")).find("+visible+")";
async function clickExpr(expr){const p=await poll(async()=>await evalUI("(()=>{let e="+expr+";if(!e)return null;e.scrollIntoView({block:'center'});let b=e.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2}})()"));await call('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y,button:'left',clickCount:1});}
const click=selector=>clickExpr(select(selector));
const byText=(selector,text)=>"Array.from(document.querySelectorAll("+JSON.stringify(selector)+")).find(e=>("+visible+")(e)&&e.textContent.trim()==="+JSON.stringify(text)+")";
async function textEntry(selector,text){await click(selector);await call('Input.dispatchKeyEvent',{type:'keyDown',key:'a',code:'KeyA',windowsVirtualKeyCode:65,modifiers:2});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'a',code:'KeyA',windowsVirtualKeyCode:65,modifiers:2});await call('Input.insertText',{text});await poll(async()=>await evalUI("("+select(selector)+")?.value==="+JSON.stringify(text)));}
async function snap(name){let r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,name),Buffer.from(r.data,'base64'));}
const mainText='main textarea:not([aria-label])';
const title='textarea[aria-label="Title Page heading"]';
const storage="JSON.parse(localStorage.getItem('calliopen:guest')||'null')";
await mkdir(out,{recursive:true});
try{
 await call('Network.enable');await call('Page.enable');
 await poll(async()=>await evalUI("document.readyState==='complete'&&!!document.querySelector('button[aria-label=\"Toggle Theme\"]')&&!!localStorage.getItem('calliopen:guest')"));
 assert.equal(await evalUI("location.origin"),'http://tauri.localhost');
 assert.equal(await evalUI("window.isSecureContext"),true);
 assert.equal(await evalUI("typeof window.__TAURI_INTERNALS__"),'object');
 assert.match(await evalUI("navigator.userAgent"),/Windows/);
 assert.equal(await evalUI("!!document.querySelector('[title=\"Click to update\"]')"),false);
 if(mode==='verify-restart'){
   await poll(async()=>await evalUI("("+select(title)+")?.value==="+JSON.stringify(heading)));
   assert.equal(await evalUI("("+select(mainText)+")?.value"),manuscript);
   assert.equal(await evalUI("document.documentElement.classList.contains('dark')"),true);
   assert.equal(await evalUI("document.querySelector('header button').textContent.trim()"),'Hardcover');
   assert.ok((await evalUI(storage)).items.file1.content.includes(heading));
   assert.ok((await evalUI(storage)).items.file1.content.includes(manuscript));
   await snap('reopened.png');
   console.log('PASS real offline Windows reopen retains authored manuscript, selected Hardcover/Title Page layout, edited title, dark theme');
 }else{
   await poll(async()=>await evalUI("("+select(mainText)+")?.value===''" ));
   await snap('initial.png');
   await textEntry(mainText,manuscript);
   await poll(async()=>await evalUI(storage+"?.items.file1.content.includes("+JSON.stringify(manuscript)+")"));
   await click('button[aria-label="Toggle Theme"]');
   await poll(async()=>await evalUI("document.documentElement.classList.contains('dark')"));
   await clickExpr(byText('header button','Notebook'));
   await clickExpr("Array.from(document.querySelectorAll('button')).find(e=>("+visible+")(e)&&e.textContent.trim().startsWith('Hardcover'))");
   await poll(async()=>await evalUI("!!document.querySelector('nav[aria-label=\"Book pages\"]')"));
   await click('button[aria-label="Toggle Drawer"]');
   await sleep(1200);
   await clickExpr("Array.from(document.querySelectorAll('label')).find(e=>("+visible+")(e)&&e.textContent.trim()==='Title Page')");
   await click('button[aria-label="Toggle Drawer"]');
   await sleep(1200);
   await textEntry(title,heading);
   // Existing UI's adjacent manuscript remains exact, with structured settings and title.
   assert.equal(await evalUI("("+select(mainText)+")?.value"),manuscript);
   await poll(async()=>await evalUI(storage+"?.items.file1.content.includes("+JSON.stringify(heading)+")"));
   const stored=await evalUI(storage);
   assert.ok(stored.items.file1.content.includes(manuscript));
   assert.ok(stored.items.file1.content.includes('hardcover'));
   assert.ok(stored.items.file1.content.includes('Title Page'));
   await snap('authored.png');
   console.log('PASS actual guest manuscript typing, native book format selection, drawer Title Page layout selection, edited book title and dark theme autosaved');
 }
 // No real credentials/account actions. This is a read-only corroboration.
 assert.equal(await evalUI("localStorage.getItem('google_access_token')"),null);
 console.log('Observed non-local request hostnames (attempts only, firewall blocks egress): '+JSON.stringify([...new Set(external)]));
}finally{ws.close();}
