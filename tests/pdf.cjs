'use strict';
const fs=require('fs'),{chromium}=require('playwright');
const {PDFDocument,rgb,setTextRenderingMode,pushGraphicsState,popGraphicsState}=require('pdf-lib');
const {build}=require('../build.cjs');
const {assert,path,previews,key,poll}=require('./fixture.cjs');
const channel=process.argv[2]||'chrome';
const dictionary={'Income Report':'损益报告',Revenue:'收入',Expenses:'费用',Assets:'资产',Liabilities:'负债','New heading':'新标题','Visible note':'可见注释','Partial cover':'部分遮挡','Double text':'双层文字','Balance Sheet':'资产负债表'};
async function fixture(page){
  const png=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=1000;c.height=320;
    const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,1000,320);
    ctx.fillStyle='#112233';ctx.font='bold 40px Arial';
    let row=0;
    for(const list of [['Revenue','240','Assets'],['Expenses','120','Liabilities']]){
      list.forEach((v,i)=>ctx.fillText(v,[50,426,674][i],110+row*140));row++;
    }
    for(const x of [20,350,600,980])ctx.fillRect(x,20,3,282);
    for(const y of [20,160,300])ctx.fillRect(20,y,963,3);
    return c.toDataURL().split(',')[1];
  });
  const doc=await PDFDocument.create(),table=Buffer.from(png,'base64');
  let p=doc.addPage([600,400]);p.drawText('Income Report',{x:50,y:343,size:24});
  p.drawImage(await doc.embedPng(table),{x:50,y:95,width:500,height:160});
  p=doc.addPage([600,400]);
  const draw=(str,y,x=50)=>p.drawText(str,{x,y,size:21});
  draw('Covered secret',335);
  p.drawRectangle({x:30,y:320,width:350,height:50,color:rgb(.3,.4,.6)});
  draw('Old heading',270);
  p.drawRectangle({x:30,y:260,width:350,height:40,color:rgb(1,1,1)});
  draw('New heading',270);
  p.pushOperators(pushGraphicsState(),setTextRenderingMode(3));draw('Invisible layer',217);p.pushOperators(popGraphicsState());
  draw('Visible note',160);
  p.drawRectangle({x:30,y:150,width:350,height:45,color:rgb(1,1,1),opacity:.5});
  draw('Partial cover',100);
  p.drawRectangle({x:38,y:93,width:30,height:36,color:rgb(1,1,1)});
  draw('Double text',40);draw('Double text',41,51);
  p=doc.addPage([600,400]);draw('Balance',270,249);draw('Sheet',244,260);draw('Y = a + bX',180);
  p=doc.addPage([600,400]);draw('Income Report',340);
  return {table,buffer:Buffer.from(await doc.save())};
}
async function main(){
  const {desktop}=build(),requests=[],errors=[];
  const context=await chromium.launchPersistentContext('',{channel,headless:true,ignoreDefaultArgs:['--disable-extensions'],args:['--enable-unsafe-extension-debugging','--disable-background-networking','--no-first-run']});
  try{
    let partial=true;
    await context.route('**/*',r=>{
      if(r.request().url().startsWith('chrome-extension:'))return r.continue();
      if(!r.request().url().startsWith('https://api.deepseek.com/'))return r.abort();
      const body=JSON.parse(r.request().postData()),q=body.messages.at(-1).content;
      if(body.stream){requests.push(q);return r.fulfill({json:{choices:[{message:{content:'收到'}}]}});}
      const values=JSON.parse(q);requests.push(Object.values(values));
      if(partial&&Object.keys(values).length>1){partial=false;return r.fulfill({json:{choices:[{message:{content:'{}'}}]}});}
      for(const k of Object.keys(values))values[k]=dictionary[values[k]]||'其他';
      return r.fulfill({json:{choices:[{finish_reason:'STOP',message:{content:JSON.stringify(values)}}]}});
    });
    const cdp=await context.browser().newBrowserCDPSession();
    const {id}=await cdp.send('Extensions.loadUnpacked',{path:desktop});
    const page=await poll(()=>context.pages().find(p=>p.url().startsWith('chrome-extension://'+id+'/settings.html')));
    page.on('pageerror',err=>errors.push(err.message));page.on('dialog',d=>d.accept());
    await page.waitForSelector('#state[data-on=true]');
    await page.selectOption('#service','deepseek');await page.fill('#secret',key);await page.click('#save');
    await page.waitForFunction(()=>document.getElementById('notice').textContent.includes('已保存'));
    await page.click('nav a[href="#files"]');
    const {table,buffer}=await fixture(page);
    const file=page.locator('#file');await file.setInputFiles({name:'ledger.png',mimeType:'image/png',buffer:table});
    await page.waitForSelector('#sheet');await page.selectOption('#ocr-lang','eng');await page.click('#table');
    await page.waitForFunction(()=>!document.querySelector('#ocr').disabled,null,{timeout:45000});
    const data=await page.inputValue('#extracted textarea');console.log('TSV',JSON.stringify(data));assert.match(data,/Revenue\s+240\s+Assets/i);assert.match(data,/Expenses\s+120\s+Liabilities/i);assert(data.includes('\t'));
    assert.equal(requests.length,0);
    await file.setInputFiles({name:'mixed.pdf',mimeType:'application/pdf',buffer});
    await page.waitForFunction(()=>document.querySelector('#extracted textarea').value.includes('Income Report'));
    await page.click('#next');await page.waitForFunction(()=>document.querySelector('#extracted textarea').value.includes('Visible note'));
    const text=await page.inputValue('#extracted textarea');console.log('visible',text);
    assert.doesNotMatch(text,/Covered|Invisible|Old/);assert.match(text,/Partial cover/);
    await page.selectOption('#scope','all');await page.click('#ask');await page.waitForSelector('#copy-answer');
    assert.doesNotMatch(requests[0],/Covered|Invisible|Old/);
    await page.click('#translate-pdf');
    await page.waitForFunction(()=>!document.querySelector('#download-pdf').hidden||document.querySelector('#pdf-note').classList.contains('bad'),null,{timeout:90000});
    console.log(await page.innerText('#pdf-note'),JSON.stringify(requests.slice(1)));
    const sent=requests.slice(1).flat();assert.doesNotMatch(sent.join('|'),/Covered|Invisible|Old|240|120|Y =/);
    for(const key of Object.keys(dictionary))assert(sent.includes(key),key);
    assert.equal(sent.filter(t=>t==='Double text').length,1);assert.equal(sent.filter(t=>t==='Income Report').length,2,'one partial batch and its retry, cached on page four');
    const [download]=await Promise.all([page.waitForEvent('download'),page.click('#download-pdf')]);
    const target=path.join(previews,channel+'-mixed.pdf');await download.saveAs(target);
    const bytes=fs.readFileSync(target);assert.equal((await PDFDocument.load(bytes)).getPageCount(),4);
    await file.setInputFiles(target);await page.waitForFunction(()=>document.querySelector('#file-note').textContent.includes('未找到'));
    await page.check('#raw-layer');await page.waitForFunction(()=>document.querySelector('#extracted textarea').value.includes('损益报告'));
    const layer=await page.inputValue('#extracted textarea');
    for(const word of ['收入','费用','资产','负债'])assert(layer.includes(word),layer);
    await page.locator('#sheet').screenshot({path:path.join(previews,channel+'-table.png')});
    const pixels=await page.evaluate(()=>{
      const c=document.querySelector('#sheet'),ctx=c.getContext('2d');
      function count(x,y,w,h){
        const d=ctx.getImageData(x*2.4,y*2.4,w*2.4,h*2.4).data;let n=0;
        for(let i=0;i<d.length;i+=4)if(d[i]<130)n++;
        return n;
      }
      return [count(223,161,5,128),count(250,181,62,24),count(250,251,62,24)];
    });
    console.log('border, numbers',pixels);assert(pixels.every(n=>n>120));
    assert.deepEqual(errors,[]);console.log(channel,'PASS mixed, occlusion, OCR, export, retry, search, cache');
  }finally{await context.close();}
}
module.exports={fixture};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
