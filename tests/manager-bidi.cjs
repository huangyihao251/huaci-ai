'use strict';
// Optional local Firefox integration using a signed copy of the Android script manager.
// Starts a separate, empty, temporary profile. Does not connect to existing browsers.
const {firefox}=require('playwright');
const {spawn}=require('node:child_process');
const {fs,path,assert,previews,html,home,poll}=require('./fixture.cjs');
const {root}=require('../build.cjs');
const {android}=require('../archive.cjs');
const xpi=process.env.VIOLENTMONKEY_XPI||path.resolve(root,'../engine-test/vm-verification.xpi');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let proc,socket,server,seq=0;
const pending=new Map(),events={};
async function connect(temp) {
  proc=spawn(firefox.executablePath(),['--headless','--no-remote','--profile',temp,'--remote-debugging-port','0','about:blank'],{stdio:['ignore','pipe','pipe'],windowsHide:true});
  let data='';
  for(const out of [proc.stdout,proc.stderr])out.on('data',b=>{data+=b;});
  const endpoint=await poll(async()=>data.match(/WebDriver BiDi listening on (ws:\/\/(?:localhost|127\.0\.0\.1):\d+)/)?.[1],Boolean,25000).catch(e=>{throw Error(data.slice(-720)+' '+e.message);});
  socket=new WebSocket(endpoint+'/session');
  socket.addEventListener('message',event=>{
    const m=JSON.parse(event.data);
    if(m.type==='event'){if(events[m.method])events[m.method](m.params).catch(e=>console.error(m.method,e.message));return;}
    const p=pending.get(m.id);
    if(!p)return;
    pending.delete(m.id);clearTimeout(p.timer);
    if(m.type==='error')p.reject(Error(p.method+' '+m.error+': '+m.message));
    else p.resolve(m.result);
  });
  await new Promise((yes,no)=>{socket.onopen=yes;socket.onerror=()=>no(Error('Local WebDriver setup failed.'));});
}
function run(method,params={}) {
  return new Promise((resolve,reject)=>{
    const id=++seq;
    const timer=setTimeout(()=>{pending.delete(id);reject(Error(method+' timed out'));},14000);
    pending.set(id,{method,timer,resolve,reject});socket.send(JSON.stringify({id,method,params}));
  });
}
async function main(){
  const file=process.env.HUACI_PACKAGE_DIR?path.join(process.env.HUACI_PACKAGE_DIR,'手机','HuaCi-Android.zip'):(await android()).file;
  const temp=fs.mkdtempSync(path.join(previews,'vm-bidi-'));
  // Limit the websites loaded in this temporary profile. No model or account requests are made here.
  fs.writeFileSync(path.join(temp,'user.js'),'user_pref("network.dns.localDomains","api.deepseek.com,api-docs.deepseek.com,reading.test");\n');
  await connect(temp);
  const session=await run('session.new',{capabilities:{alwaysMatch:{browserName:'firefox',unhandledPromptBehavior:'ignore'}}});
  console.log('Testing Firefox',session.capabilities.browserVersion);
  const installed=await run('webExtension.install',{extensionData:{type:'path',path:xpi}});
  assert.equal(installed.extension,'{aecec67f-0d10-4fa7-b7c7-609a2db280cf}');
  const {contexts}=await run('browsingContext.getTree',{maxDepth:0});
  console.log('Temporary tabs',contexts.map(t=>t.url));
  let {context}=contexts[0];
  async function value(expression){
    const r=await run('script.evaluate',{expression,target:{context},awaitPromise:true});
    if(r.type==='exception')throw Error(r.exceptionDetails.text);
    return r.result.value;
  }
  // A separate inert test script provides the manager's own Edit / Settings entry point.
  const script=['// ==UserScript==','// @name         HuaCi test fixture','// @namespace    cn.huaci.test','// @match        https://fixture.test/*','// @version      0.0.1','// ==/UserScript==','void 0;'].join('\n');
  server=require('node:http').createServer((req,res)=>{
    if(req.url==='/HuaCi.user.js') { res.setHeader('Content-Type','application/javascript; charset=utf-8');res.end(script); }
    else {res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<a href="/HuaCi.user.js">Install test script</a>');}
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const site='http://127.0.0.1:'+server.address().port+'/';
  await wait(1200);
  await run('browsingContext.navigate',{context,url:site,wait:'complete'});
  await value("document.querySelector('a').click()");
  await wait(1700);
  const tree=await run('browsingContext.getTree',{maxDepth:0});
  console.log('Install page type',tree.contexts.map(x=>new URL(x.url).pathname));
  const installation=tree.contexts.find(t=>t.url.includes('/confirm/index.html'));
  assert.ok(installation,'The userscript manager did not request confirmation');
  context=installation.context;
  const title=await value('document.title');
  console.log('Manager',title);
  assert.match(title,/HuaCi test fixture/);
  async function control(label) {
    const result=await value("(()=>{const b=[...document.querySelectorAll('button,a,[role=button],.tab')].find(el=>el.textContent.trim()==="+JSON.stringify(label)+"&&el.getClientRects().length);if(!b||b.disabled)return false;b.click();return true;})()");
    if(!result)throw Error('Control not found: '+label);
    await wait(920);
  }
  // Use only the manager's normal controls to enter its import screen.
  await control('Edit');
  const tabs=(await run('browsingContext.getTree',{maxDepth:0})).contexts;
  context=tabs.find(t=>t.url.includes('/options/index.html')).context;
  await control('Close');
  await control('Settings | Backup');
  // VM uses a transient file input. Simulate the OS file chooser with a File
  // in this empty test profile; the manager runs its own ZIP decoder unchanged.
  const payload=fs.readFileSync(file).toString('base64');
  await value("(()=>{const original=HTMLInputElement.prototype.click;HTMLInputElement.prototype.click=function(){if(this.type!=='file')return original.apply(this,arguments);HTMLInputElement.prototype.click=original;const transfer=new DataTransfer();transfer.items.add(new File([Uint8Array.from(atob('"+payload+"'),c=>c.charCodeAt(0))],'HuaCi-Android.zip',{type:'application/zip'}));this.files=transfer.files;this.dispatchEvent(new Event('change',{bubbles:true}));};})()");
  async function pointer(x,y) {
    await run('input.performActions',{context,actions:[{type:'pointer',id:'mouse',parameters:{pointerType:'mouse'},actions:[
      {type:'pointerMove',duration:0,x:Math.round(x),y:Math.round(y),origin:'viewport'},{type:'pointerDown',button:0},{type:'pointerUp',button:0}]}]});
  }
  const [x,y]=JSON.parse(await value("(()=>{const b=[...document.querySelectorAll('button')].find(e=>e.textContent.trim()==='Import from zip');b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return JSON.stringify([r.x+r.width/2,r.y+r.height/2])})()"));
  await pointer(x,y);
  await wait(1100);
  console.log('Import status',(await value('document.body.innerText')).split('\n').filter(s=>/import|huaci/i.test(s)).slice(-6));
  await control('Installed scripts');
  console.log('Installed scripts',(await value('document.body.innerText')).slice(0,380));
  assert.match(await value('document.body.innerText'),/划词 AI/);
  // Reuse the current temporary tab to check the installed reader.
  const setup='https://api-docs.deepseek.com/zh-cn/#huaci-setup';
  const fakeKey='sk-'+'faketest'.repeat(4);
  let prompts=0,docsMocked=0,apiMocked=0;
  await run('session.subscribe',{events:['network.beforeRequestSent','browsingContext.userPromptOpened']});
  events['browsingContext.userPromptOpened']=async p=>{
    if(p.context===context&&p.type==='prompt'&&p.message.startsWith('划词 AI')&&docsMocked) {
      prompts++;
      await run('browsingContext.handleUserPrompt',{context,accept:true,userText:fakeKey});
    }
  };
  events['network.beforeRequestSent']=async p=>{
    if(!p.isBlocked)return;
    if(p.request.url.startsWith('https://api.deepseek.com/')){
      apiMocked++;
      const value=JSON.stringify({choices:[{finish_reason:'stop',message:{content:'测试译文'}}]});
      return run('network.provideResponse',{request:p.request.request,statusCode:200,headers:[{name:'Content-Type',value:{type:'string',value:'application/json'}}],body:{type:'string',value}});
    }
    if(p.request.url.startsWith('https://api-docs.deepseek.com/'))docsMocked++;
    else if(!p.request.url.startsWith(home))return run('network.continueRequest',{request:p.request.request});
    await run('network.provideResponse',{request:p.request.request,statusCode:200,headers:[{name:'Content-Type',value:{type:'string',value:'text/html; charset=utf-8'}}],body:{type:'string',value:html}});
  };
  await run('network.addIntercept',{phases:['beforeRequestSent'],urlPatterns:['reading.test','api-docs.deepseek.com','api.deepseek.com'].map(hostname=>({type:'pattern',hostname}))});
  console.log('Opening local test document');
  await run('browsingContext.navigate',{context,url:home,wait:'complete'});
  await poll(()=>value("!!document.querySelector('[data-huaci-reader]')"),Boolean,4200);
  const [bx,by]=JSON.parse(await value("(()=>{const r=document.querySelector('[data-huaci-reader]').getBoundingClientRect();return JSON.stringify([r.x+r.width/2,r.y+r.height/2])})()"));
  await pointer(bx,by);await wait(560);
  console.log('Manager-mounted reader panel width',await value("document.querySelector('[data-huaci-reader]').getBoundingClientRect().width"));
  fs.writeFileSync(path.join(previews,'vm-reader.png'),Buffer.from((await run('browsingContext.captureScreenshot',{context})).data,'base64'));
  assert.ok(await value("document.querySelector('[data-huaci-reader]').getBoundingClientRect().width>260"));
  const shot=async name=>fs.writeFileSync(path.join(previews,'vm-'+name+'.png'),Buffer.from((await run('browsingContext.captureScreenshot',{context})).data,'base64'));
  const bounds=async()=>JSON.parse(await value("JSON.stringify(document.querySelector('[data-huaci-reader]').getBoundingClientRect().toJSON())"));
  const visit=async url=>{
    await run('browsingContext.navigate',{context,url,wait:'complete'});
    await poll(()=>value("!!document.querySelector('[data-huaci-reader]')"),Boolean,5000);await wait(350);
  };
  await visit(setup);assert.ok(docsMocked>0);
  await shot('configure');
  const rect=await bounds();
  console.log('Settings height',rect.height);
  await pointer(rect.left+107,rect.bottom-119);
  await wait(600);
  console.log('Native prompt received',prompts);
  await shot('after-setup');
  assert.equal(prompts,1);
  await visit(home);
  await value("window.getSelection().selectAllChildren(document.getElementById('intro'))");
  const b=await bounds();await pointer(b.left+20,b.top+20);await wait(620);await shot('pick');
  const card=await bounds();
  console.log('Selection panel size',card.width,card.height);
  assert.ok(card.width>300&&card.height>260&&card.height<405);
  assert.equal(apiMocked,0);
  console.log('ZIP, manager storage, and selection UI verified without running a model request.');
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{
  if(server)server.close();
  if(socket?.readyState===1){try{await run('browser.close');}catch{}socket.close();}
  if(proc&&!proc.killed&&proc.exitCode===null)proc.kill();
  for(const item of pending.values())clearTimeout(item.timer);
});
