'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const { _electron:electron }=require('playwright');
const {fixture}=require('./pdf.cjs');
const {buildApp}=require('../native/build.cjs');
const {previews,key}=require('./fixture.cjs');
async function run(){
  const server=http.createServer(),calls=[],issues=[];
  server.on('request',async(req,res)=>{
    if(req.url==='/article'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end('<!doctype html><body><p id="sample">Article sample</p><span hidden>Hidden text</span><textarea id="select">Selected for HuaCi</textarea></body>');}
    if(!req.url.endsWith('chat/completions')){res.writeHead(404);return res.end();}
    let data='';for await(const chunk of req)data+=chunk;
    const body=JSON.parse(data);
    assert.equal(req.headers.authorization,'Bearer '+key);
    const user=body.messages.at(-1).content;calls.push(user);
    const answer=body.stream?'这是桌面翻译结果':JSON.stringify(Object.fromEntries(Object.keys(JSON.parse(user)).map(k=>[k,'桌面译文'])));
    res.writeHead(200,{'Content-Type':'application/json'});
    res.end(JSON.stringify({choices:[{message:{content:answer},finish_reason:'stop'}]}));
  });
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  const base='http://127.0.0.1:'+server.address().port;
  const profile=fs.mkdtempSync(path.join(previews,'isolated-'));
  let instance,page;
  try{
    const packed=!!process.env.HUACI_PACKAGED;
    const application=packed?'':buildApp();
    const executablePath=process.env.HUACI_PACKAGED||process.env.ELECTRON_BINARY||require('electron');
    instance=await electron.launch({executablePath,args:[...(packed?[]:[application]),'--user-data-dir='+profile,'--disable-background-networking','--force-renderer-accessibility'],timeout:25000});
    instance.process().stderr.on('data',d=>console.log('runtime',d.toString().slice(0,300)));
    instance.on('window',w=>{w.on('console',m=>{if(m.type()==='error')console.log('web error',m.text().slice(0,220));});});
    page=await instance.firstWindow({timeout:16000});page.setDefaultTimeout(12000);
    page.on('console',m=>{if(m.type()==='error')console.log('console',m.text().slice(0,230));});
    page.on('pageerror',e=>issues.push(e.message));
    page.on('dialog',d=>d.accept());
    await page.waitForSelector('#state[data-on=true]');
    await page.waitForFunction(()=>document.querySelector('#selection-status').textContent.includes('就绪'));
    console.log('ready',await page.innerText('#selection-status'));
    assert(await instance.evaluate(({globalShortcut})=>globalShortcut.isRegistered('CommandOrControl+Alt+H')));
    assert.equal(await page.evaluate(()=>typeof require),'undefined');
    await page.screenshot({path:path.join(previews,'app.png')});
    await page.click('nav a[href="#setup"]');
    assert.equal(await page.inputValue('#service'),'ollama');
    await page.selectOption('#service','custom');await page.fill('#base',base+'/v1');await page.fill('#model','test-only');
    await page.fill('#secret',key);if(process.platform==='win32')await page.check('#remember');await page.check('#history-on');
    await page.click('#save');await page.waitForFunction(()=>document.querySelector('#notice').textContent.includes('已保存'));
    assert(!fs.readFileSync(path.join(profile,'huaci.json'),'utf8').includes(key));
    await page.click('nav a[href="#text"]');await page.click('#sample');await page.click('#studio button[title=翻译]');
    await page.waitForSelector('#studio [data-state=done]');assert.equal(await page.innerText('#studio .answer'),'这是桌面翻译结果');
    await page.click('nav a[href="#history"]');await page.waitForSelector('#rows article');
    console.log('model, storage, history PASS');
    await page.click('nav a[href="#web"]');await page.fill('#address',base+'/article');
    const [web]=await Promise.all([instance.waitForEvent('window'),page.click('#open-page button')]);
    web.on('pageerror',e=>issues.push(e.message));web.on('console',m=>{if(m.type()==='error')console.log('web',m.text().slice(0,200));});
    await web.waitForSelector('#sample');
    assert.equal(await web.evaluate(()=>typeof window.huaci),'undefined');
    await web.bringToFront();
    await web.waitForTimeout(350);
    await instance.evaluate(({BrowserWindow})=>{
      const wc=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('/article')).webContents;
      wc.focus();
      for(const type of ['keyDown','keyUp'])wc.sendInputEvent({type,keyCode:'B',modifiers:[process.platform==='darwin'?'meta':'control','shift']});
    });
    await web.waitForTimeout(900);
    console.log('web result',await web.locator('[data-huaci-reader]').count(),calls.length);

    await web.screenshot({path:path.join(previews,'native-web.png')});
    await web.waitForSelector('[data-huaci-translation]',{timeout:4000});
    assert(!JSON.stringify(calls).includes('Hidden text'));
    console.log('sandboxed bilingual reader PASS');
    await web.click('#select');await web.locator('#select').selectText();
    const before=calls.length;
    await instance.evaluate(({BrowserWindow})=>{
      const wc=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('/article')).webContents;
      wc.send('action',{intent:'preview'});
    });
    await page.waitForFunction(()=>document.querySelector('#studio textarea').value==='Selected for HuaCi');
    assert.equal(calls.length,before);
    console.log('web selection preview without transmission PASS');
    await web.close();await page.bringToFront();await page.click('nav a[href="#files"]');
    const {table,buffer}=await fixture(page);const file=page.locator('#file');
    await file.setInputFiles({name:'cost.png',mimeType:'image/png',buffer:table});await page.waitForSelector('#sheet');
    await page.selectOption('#ocr-lang','eng');await page.click('#table');
    await page.waitForFunction(()=>document.querySelector('#extracted textarea').value.includes('Revenue'),null,{timeout:28000});
    await page.selectOption('#scope','image');await page.click('#ask');await page.waitForSelector('#copy-answer');
    assert(JSON.stringify(calls.at(-1)).includes('data:image/jpeg;base64,'));
    await file.setInputFiles({name:'test.pdf',mimeType:'application/pdf',buffer});await page.waitForFunction(()=>document.querySelector('#extracted textarea').value.includes('Income Report'));
    await page.click('#translate-pdf');await page.waitForSelector('#download-pdf',{timeout:40000});
    console.log('PDF',await page.innerText('#pdf-note'));
    assert(JSON.stringify(calls).includes('Revenue'));assert(!JSON.stringify(calls).includes('Covered secret'));
    const count=await page.evaluate(async()=>{
      const bytes=await (await fetch(document.getElementById('download-pdf').href)).arrayBuffer();
      return (await PDFLib.PDFDocument.load(bytes)).getPageCount();
    });
    assert.equal(count,4);assert.deepEqual(issues,[]);
    await page.click('#reset-file');console.log('PASS native desktop',calls.length,'loopback requests');
  }catch(err){
    console.error('issues',issues);
    if(page)console.error((await page.locator('main').innerText({timeout:1800}).catch(()=>'' )).slice(-560));
    throw err;
  }finally{
    if(instance)await instance.evaluate(({app})=>app.exit(0)).catch(()=>{});
    server.close();
  }
}
run().catch(err=>{console.error(err);process.exitCode=1;});

