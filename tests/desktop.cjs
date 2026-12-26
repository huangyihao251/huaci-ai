'use strict';
const fs=require('node:fs');
const {chromium}=require('playwright');
const {PDFDocument}=require('pdf-lib');
const {desktop,build}=require('../build.cjs');
const {path,assert,previews,key,home,html,phrase,other,mapping,fakeResponse,setArticle,select,poll}=require('./fixture.cjs');
async function test(channel){
 const log=(...v)=>console.log(channel,...v);
 const profile=await chromium.launchPersistentContext('',{channel,headless:true,viewport:{width:1280,height:800},locale:'zh-CN',ignoreDefaultArgs:['--disable-extensions'],args:['--enable-unsafe-extension-debugging','--disable-background-networking','--no-first-run','--host-resolver-rules=MAP api.deepseek.com ~NOTFOUND,MAP reading.test ~NOTFOUND,MAP api.openai.com ~NOTFOUND,MAP api.mymemory.translated.net ~NOTFOUND']});
 let requests=[],errors=[],options,quota=false;
 try{
  profile.setDefaultTimeout(12000);
  profile.on('page',p=>{p.on('pageerror',e=>{errors.push(e.message);log('ERR',e.message);});p.on('console',m=>{if(m.type()==='error')log('browser error',m.text().slice(0,300));});});
  await profile.route('**/*',async r=>{
   const req=r.request(),url=req.url();
   if(url.startsWith(home))return r.fulfill({contentType:'text/html;charset=utf-8',body:html});
   if(url.startsWith('chrome-extension:'))return r.continue();
   if(url.startsWith('https://api.mymemory.translated.net/')){
    requests.push({url});return r.fulfill({json:{responseStatus:200,responseData:{translatedText:'你好'}}});
   }
   if(/^https:\/\/api\.(deepseek|openai)\.com\//.test(url)){
    assert.equal(req.headers().authorization,'Bearer '+key);
    const body=req.postData();requests.push({url,body});
    if(body&&JSON.parse(body).stream){
      const sample=body.includes('A good translation preserves')?'好的翻译保留了作者的语气。':body.includes('A slow walk')?'放慢脚步，便能发现平时忽略的细节。':'清晨的光线。';
      const event=s=>'data: '+JSON.stringify({choices:[{delta:{content:s}}]})+'\r\n\r\n';
      return r.fulfill({contentType:'text/event-stream',body:event(sample.slice(0,3))+event(sample.slice(3))+'data: [DONE]\n\n'});
    }
    if(quota&&body&&JSON.parse(body).messages.at(-1).content.includes('Blue sky')){quota=false;return r.fulfill({status:429,body:'limit'});}
    return r.fulfill({json:fakeResponse(url,body,{...mapping,'Blue sky':'蓝色天空','Green apples':'青苹果','Hello World':'你好世界'})});
   }
   return r.abort();
  });
  const cdp=await profile.browser().newBrowserCDPSession();
  const {id}=await cdp.send('Extensions.loadUnpacked',{path:process.env.HUACI_DESKTOP||desktop});
  const base='chrome-extension://'+id+'/settings.html';
  options=await poll(async()=>profile.pages().find(p=>p.url().startsWith(base)));
  const shot=async(p,k)=>p.screenshot({path:path.join(previews,channel+'-'+k+'.png')});
  const saved=()=>options.waitForFunction(()=>document.getElementById('notice').textContent.startsWith('已保存'));
  await options.bringToFront();await options.waitForSelector('#state[data-on=true]');
  assert.equal(await options.inputValue('#service'),'local');
  log('installed',await options.innerText('#status'),await options.evaluate(async()=>typeof Translator==='undefined'?'unavailable':Translator.availability({sourceLanguage:'en',targetLanguage:'zh'}).catch(()=>'?')));await shot(options,'setup');
  await options.selectOption('#service','memory');await options.click('#save');await saved();
  await options.click('#test');await options.waitForFunction(()=>document.getElementById('status').textContent==='你好');
  log('keyless route ok');
  await options.selectOption('#service','deepseek');await options.fill('#secret',key);
  await options.check('#remember');await options.check('#history-on');
  await options.click('#save');await saved();await options.reload();
  await options.waitForSelector('#state[data-on=true]');assert.equal(await options.inputValue('#service'),'deepseek');
  await options.click('a[href="#text"]');await options.click('#sample');await options.click('#studio button[title=翻译]');
  await options.waitForSelector('#studio .result[data-state=done]');assert.equal(await options.innerText('#studio .answer'),'好的翻译保留了作者的语气。');
  await shot(options,'text');
  await options.fill('#studio .hc-follow input','怎样理解 voice？');await options.click('#studio button[title=追问]');
  await options.waitForFunction(()=>document.querySelector('#studio .follow-out').textContent.includes('语气'));
  assert(requests.at(-1).body.includes('怎样理解'));log('follow-up ok');
  await options.click('a[href="#history"]');await options.waitForSelector('#rows article');
  log('credential reload, SSE, history ok');
  const page=await profile.newPage();await setArticle(page);await page.bringToFront();
  const {targetInfos}=await cdp.send('Target.getTargets',{filter:[{type:'tab'}]});
  const target=targetInfos.find(t=>t.url===home);
  const trigger=()=>cdp.send('Extensions.triggerAction',{id,targetId:target.targetId});
  await trigger();await page.waitForSelector('#title [data-huaci-translation]');
  assert.equal(await page.locator('#title [data-huaci-translation]').innerText(),mapping[phrase]);
  assert.equal(await page.locator('#learn').getAttribute('href'),'#details');
  assert(!requests.at(-1).body.includes('Private function'));
  await shot(page,'dual');const before=requests.length;await trigger();
  await page.waitForFunction(()=>!document.querySelector('[data-huaci-translation]'));
  assert.equal(await page.innerText('#title'),phrase);
  await trigger();await page.waitForSelector('#title [data-huaci-translation]');assert.equal(requests.length,before);
  await trigger();await page.waitForFunction(()=>!document.querySelector('[data-huaci-translation]'));
  log('bilingual + original + cache ok');
  await select(page,'#intro');await page.waitForTimeout(320);
  assert.equal(await page.locator('[data-huaci-toolbar]').count(),0,'honor disabled hover');
  // Headless Chrome cannot display the optional all-sites permission dialog.
  // Simulate the saved preference only for this temporary activeTab profile.
  await options.evaluate(async()=>{const {config}=await chrome.storage.local.get('config');await chrome.storage.local.set({config:{...config,hover:true}});});
  await page.evaluate(()=>getSelection().removeAllRanges());await trigger();
  await page.waitForSelector('#title [data-huaci-translation]');await trigger();
  await page.waitForFunction(()=>!document.querySelector('[data-huaci-translation]'));
  await select(page,'#intro');await page.waitForSelector('[data-huaci-toolbar]');await page.locator('[data-huaci-toolbar]').click({position:{x:28,y:17}});
  await poll(()=>requests.length,n=>n>before);
  assert.equal(JSON.parse(requests.at(-1).body).messages.at(-1).content,other);await page.waitForTimeout(320);await shot(page,'selection');
  log('selection button -> translation ok');
  const first=requests.length;
  await select(page,'#example');await page.waitForSelector('[data-huaci-toolbar]');
  await page.locator('[data-huaci-toolbar]').click({position:{x:95,y:17}});
  await poll(()=>requests.length,n=>n===first+1);
  assert.match(JSON.parse(requests.at(-1).body).messages[0].content,/解释/);log('selection -> explain directly ok');
  await page.waitForTimeout(210);const pop=await page.locator('[data-huaci-reader]').boundingBox();
  const captured=profile.waitForEvent('page',{timeout:6500});
  await page.mouse.click(pop.x+pop.width-205,pop.y+pop.height-35);
  const screenshot=await captured;await screenshot.waitForFunction(()=>document.querySelector('#filename')?.textContent==='网页截图'&&document.querySelector('#sheet')?.width>0&&!document.querySelector('#document')?.hidden);
  assert.equal(await screenshot.innerText('#filename'),'网页截图');await screenshot.close();log('actual screenshot capture ok');
  await options.bringToFront();await options.click('a[href="#files"]');
  const doc=await PDFDocument.create();for(const x of ['Green apples','Blue sky'])doc.addPage([420,300]).drawText(x,{x:40,y:200,size:28});
  const file=options.locator('#file');await file.setInputFiles({name:'reading.pdf',mimeType:'application/pdf',buffer:Buffer.from(await doc.save())});
  await options.waitForFunction(()=>document.querySelector('#extracted textarea').value.includes('Green apples'));
  await options.click('#next');await options.waitForFunction(()=>document.querySelector('#extracted textarea').value.includes('Blue sky'));
  await options.selectOption('#scope','all');options.once('dialog',d=>d.accept());await options.click('#ask');
  await options.waitForSelector('#copy-answer');assert(requests.at(-1).body.includes('Blue sky')&&requests.at(-1).body.includes('Green apples'));
  await shot(options,'pdf');log('PDF pages and scoped Q&A ok');
  const data=await options.evaluate(()=>{const c=document.createElement('canvas');c.width=660;c.height=185;const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='black';ctx.font='56px Arial';ctx.fillText('Hello World',55,105);return c.toDataURL().split(',')[1];});
  const scan=await doc.embedPng(Buffer.from(data,'base64'));
  doc.addPage([420,300]).drawImage(scan,{x:30,y:100,width:340,height:95});
  await file.setInputFiles({name:'book.pdf',mimeType:'application/pdf',buffer:Buffer.from(await doc.save())});
  await options.waitForFunction(()=>document.querySelector('#number').textContent.includes('1 / 3'));
  await options.selectOption('#ocr-lang','eng');
  quota=true;
  const bookStart=requests.length;
  options.once('dialog',d=>d.accept());await options.click('#translate-pdf');
  await options.waitForFunction(()=>document.getElementById('pdf-note').classList.contains('bad')||document.getElementById('pdf-note').innerText.includes('已生成'),null,{timeout:50000});
  log('book pause',await options.innerText('#pdf-note'));
  assert.match(await options.innerText('#pdf-note'),/已完成 1 页/);
  options.once('dialog',d=>d.accept());await options.click('#translate-pdf');
  await options.waitForFunction(()=>document.getElementById('pdf-note').classList.contains('bad')||document.getElementById('pdf-note').innerText.includes('已生成'),null,{timeout:50000});
  log('resume',await options.innerText('#pdf-note'));
  const indexed=requests.slice(bookStart).map(r=>JSON.parse(r.body)).map(b=>JSON.parse(b.messages.at(-1).content));
  assert.equal(indexed.flatMap(q=>Object.values(q)).filter(value=>value==='Green apples').length,1);
  assert.equal(indexed.flatMap(q=>Object.values(q)).filter(value=>value==='Blue sky').length,2);
  const [download]=await Promise.all([options.waitForEvent('download'),options.click('#download-pdf')]);
  const savedFile=path.join(previews,channel+'-book.pdf');await download.saveAs(savedFile);
  assert.equal((await PDFDocument.load(fs.readFileSync(savedFile))).getPageCount(),3);
  await file.setInputFiles(savedFile);
  await options.waitForFunction(()=>document.querySelector('#file-note').textContent.includes('未找到')||document.querySelector('#extracted textarea').value.includes('青苹果'));
  await options.check('#raw-layer');
  await options.waitForFunction(()=>document.querySelector('#extracted textarea').value.includes('青苹果'));
  await shot(options,'book');
  assert(!((await options.inputValue('#extracted textarea')).includes('Green apples')));
  await options.click('#next');await options.waitForFunction(()=>document.querySelector('#extracted textarea').value.includes('蓝色天空'));
  await options.click('#next');await options.waitForFunction(()=>document.querySelector('#extracted textarea').value.includes('你好世界')||document.querySelector('#extracted textarea').value.includes('译文'));
  await shot(options,'scan');log('translated PDF 3 pages exported and reopened');
  await file.setInputFiles({name:'sample.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')});
  await options.waitForFunction(()=>document.getElementById('sheet').width===660);
  const box=await options.locator('#sheet').boundingBox();
  await options.mouse.move(box.x+3,box.y+3);await options.mouse.down();await options.mouse.move(box.x+box.width*.8,box.y+box.height-4);await options.mouse.up();
  await options.waitForSelector('#crop');
  const count=requests.length;
  await options.click('#ocr');await options.waitForFunction(()=>!document.getElementById('ocr').disabled,null,{timeout:55000});
  log('OCR',await options.innerText('#file-note'),await options.inputValue('#extracted textarea'));
  assert.match((await options.inputValue('#extracted textarea')).replace(/\s/g,''),/helloworld/i);assert.equal(requests.length,count);
  await options.selectOption('#scope','image');options.once('dialog',d=>d.dismiss());await options.click('#ask');assert.equal(count,requests.length);
  options.once('dialog',d=>d.accept());await options.click('#ask');await options.waitForSelector('#copy-answer');
  assert(requests.at(-1).body.includes('data:image/jpeg;base64,'));log('crop, OCR, visual prompt and consent ok');
  await options.click('a[href="#setup"]');await options.uncheck('#hover');await options.selectOption('#service','openai');await options.fill('#secret',key);await options.click('#save');await saved();
  await options.click('a[href="#text"]');await options.click('#sample');await options.click('#studio button[title=解释]');
  await options.waitForSelector('#studio .result[data-state=done]');assert(requests.at(-1).url.startsWith('https://api.openai.com/'));
  assert.equal(errors.length,0);log('PASS',requests.length,'mocked requests');
 }catch(e){if(options){log('ui',await options.locator('main').innerText().catch(()=>''));await options.screenshot({path:path.join(previews,channel+'-failure.png')}).catch(()=>{});}throw e;}
 finally{await profile.close();}
}
(async()=>{if(!process.env.HUACI_DESKTOP)build();for(const channel of process.argv.length>2?process.argv.slice(2):['chrome','msedge'])await test(channel);})().catch(e=>{console.error(e);process.exitCode=1;});
