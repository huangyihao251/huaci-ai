'use strict';
// Runs the exact userscript bundle with a test-only GM adapter. No model/network access.
const {webkit,firefox,chromium}=require('playwright');
const {build}=require('../build.cjs');
const {path,assert,previews,key,home,html,phrase,other,mapping,fakeResponse,setArticle,select,poll,verifyTexts}=require('./fixture.cjs');
const mobile=process.env.HUACI_PACKAGE_DIR?require('node:fs').readFileSync(path.join(process.env.HUACI_PACKAGE_DIR,'手机','HuaCi.user.js'),'utf8'):build().mobile;
const docs='https://api-docs.deepseek.com/zh-cn/#huaci-setup';

async function test(engine) {
  const browser=await ({webkit,firefox,chrome:chromium})[engine].launch({
    headless:true,timeout:39000,...(engine==='chrome'?{channel:'chrome'}:{})
  });
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,locale:'zh-CN',
    isMobile:engine!=='firefox',colorScheme:'light'});
  const storage=new Map(),calls=[],errors=[],network=[];
  const page=await context.newPage();
  const log=msg=>console.log(engine,msg);
  try{
    page.setDefaultTimeout(7000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('dialog',async dialog=>{
      assert.equal(dialog.type(),'prompt');
      assert.ok(page.url().startsWith('https://api-docs.deepseek.com/'));
      await dialog.accept(key);
    });
    await page.route('**/*',async route=>{
      const url=route.request().url();
      if(url.startsWith(home)||url.startsWith('https://api-docs.deepseek.com/'))return route.fulfill({contentType:'text/html;charset=utf-8',body:html});
      network.push(url);return route.abort();
    });
    await page.exposeFunction('qaStore',async(mode,k,v)=>{
      if(mode==='get')return storage.has(k)?storage.get(k):v;
      if(mode==='set')storage.set(k,v);
      if(mode==='del')storage.delete(k);
      return true;
    });
    let behavior='ok';
    await page.exposeFunction('qaRequest',async options=>{
      const {url,method,data:body,headers}=options;
      assert.ok(/^https:\/\/api\.deepseek\.com\/(models|chat\/completions)$/.test(url));
      assert.equal(headers.Authorization,'Bearer '+key);
      assert.equal(method,body?'POST':'GET');assert.equal(options.anonymous,true);
      calls.push({url,body});
      const res=fakeResponse(url,body,mapping);
      if(behavior==='auth')return {status:401,responseText:'should not show this response'};
      if(behavior==='error')return {status:429,responseText:'rate limited'};
      if(behavior==='slow')await new Promise(r=>setTimeout(r,800));
      return {status:200,responseText:JSON.stringify(res),responseURL:url};
    });
    await page.addInitScript(({script,engine})=>{
      if(top!==self)return;
      // Keep only a test handle to our closed root so assertions can tap real controls.
      const original=Element.prototype.attachShadow;
      Element.prototype.attachShadow=function(opt){
        const root=original.call(this,opt);
        if(this.hasAttribute('data-huaci-reader'))window.qaRoot=root;
        return root;
      };
      window.GM={
        getValue:(k,fallback)=>window.qaStore('get',k,fallback),
        setValue:(k,v)=>window.qaStore('set',k,v),
        deleteValue:k=>window.qaStore('del',k),
        xmlHttpRequest(options){
          const {url,data,method,headers,anonymous}=options;
          let closed=false;
          const result=window.qaRequest({url,data,method,headers,anonymous}).then(res=>{
            if(!closed&&engine!=='firefox')options.onload(res);
            return res;
          });
          const abort=()=>{closed=true;options.onabort();};
          if(engine==='chrome')return {abort};
          return Object.assign(result,{abort});
        }
      };
    },{script:'',engine});
    await page.addInitScript({content:mobile});
    const inside=async(sel,attr='textContent')=>page.evaluate(([s,k])=>window.qaRoot?.querySelector(s)?.[k],[sel,attr]);
    const waitText=async(sel,part)=>poll(()=>inside(sel),t=>t?.includes(part));
    const shot=name=>page.screenshot({path:path.join(previews,engine+'-mobile-'+name+'.png')});
    async function tap(selector) {
      const xy=await poll(async()=>page.evaluate(s=>{
        const el=Array.from(window.qaRoot?.querySelectorAll(s)||[]).find(b=>b.getClientRects().length&&!b.disabled);
        if(!el)return null;
        const r=el.getBoundingClientRect();
        if(r.bottom>innerHeight||r.top<0)el.scrollIntoView({block:'center'});
        const b=el.getBoundingClientRect();
        return [b.x+b.width/2,b.y+b.height/2];
      },selector));
      await page.touchscreen.tap(xy[0],xy[1]);await page.waitForTimeout(65);
    }
    const click=label=>tap('button[aria-label="'+label+'"]');
    await setArticle(page);
    await page.waitForSelector('[data-huaci-reader]');
    assert.equal(calls.length,0);
    await tap('.floating');
    await waitText('.config','前往设置密钥');
    assert.equal(await inside('.setup-link','href'),docs);
    assert.equal(await page.evaluate(()=>document.querySelector('[data-huaci-reader]').shadowRoot),null);
    await page.goto(docs,{waitUntil:'load'});
    await waitText('.config','输入并保存密钥');
    await shot('setup');
    await click('输入并保存密钥');await waitText('.config','已保存');
    assert.equal(storage.get('huaci.personal.key.v2'),key);
    assert.equal(calls.length,0);
    await click('检查连接');await waitText('.config','Flash 模型');
    assert.equal(calls.length,1);
    log('blank profile, scoped config prompt and model check OK');
    await setArticle(page);await select(page,'#intro');
    await tap('.floating');await poll(()=>inside('.input','value'),v=>v===other);
    assert.equal(calls.length,1);
    await click('翻译');await waitText('.answer',mapping[other]);
    await shot('result');
    for(const [label,out] of [['解释','这句话说明'],['润色','A quiet walk'],['总结','慢下来']]){
      await click(label);await waitText('.answer',out);
    }
    const cached=calls.length;await click('翻译');await waitText('.answer',mapping[other]);assert.equal(calls.length,cached);
    assert.ok(!await page.evaluate(k=>document.body.innerHTML.includes(k)||JSON.stringify(localStorage).includes(k)||JSON.stringify(sessionStorage).includes(k),key));
    await page.evaluate(()=>window.getSelection()?.removeAllRanges());
    await click('翻译整页');
    await waitText('.progress-title','双语对照');
    await poll(()=>page.locator('#title [data-huaci-translation]').textContent(),s=>s===mapping[phrase]);
    await click('仅译文');await poll(()=>page.locator('#title').textContent(),s=>s===mapping[phrase]);
    verifyTexts(calls);await shot('translated');
    let count=calls.length;
    await click('看原文');await poll(()=>page.locator('#title').textContent(),s=>s===phrase);
    await click('看译文');await poll(()=>page.locator('#title').textContent(),s=>s===mapping[phrase]);assert.equal(calls.length,count);
    await page.evaluate(()=>{
      const n=document.createElement('p');n.id='extra';n.textContent='New paragraph';document.body.append(n);
    });
    await click('补翻');await poll(()=>page.locator('#extra').textContent(),s=>s===mapping['New paragraph']);
    assert.deepEqual(Object.values(JSON.parse(JSON.parse(calls.at(-1).body).messages[1].content)),['New paragraph']);
    await page.evaluate(()=>document.querySelector('#title').textContent='Changed by site');
    await click('恢复原文并关闭');
    assert.equal(await page.locator('#title').textContent(),'Changed by site');
    assert.equal(await page.locator('#intro').textContent(),other);
    assert.equal(await page.locator('#extra').textContent(),'New paragraph');
    log('touch, four tasks, cache, incremental translation and non-destructive restoration OK');
    await setArticle(page);
    behavior='slow';await tap('.floating');await click('翻译整页');await waitText('.progress-title','正在翻译');
    await click('停止');await waitText('.progress-title','已停止');
    await page.waitForTimeout(920);assert.equal(await page.locator('#title').textContent(),phrase);
    behavior='error';await click('继续');await waitText('.summary-line','频繁');
    behavior='ok';await click('重试');await waitText('.progress-title','双语对照');await click('恢复原文并关闭');
    count=calls.length;
    await page.evaluate(()=>{
      const s=document.createElement('section');
      for(let i=0;i<50;i++){
        const p=document.createElement('p');p.textContent='Paragraph '+i+' '+'This page is long. '.repeat(45);s.append(p);
      }
      document.body.append(s);
    });
    await tap('.floating');await click('翻译整页');await waitText('.progress-title','确认翻译长网页');
    assert.equal(calls.length,count);
    await click('取消');assert.equal(calls.length,count);
    log('stop, late reply ignored, 429, retry, long-page billing confirmation OK');
    await page.setViewportSize({width:320,height:568});await page.emulateMedia({colorScheme:'dark'});
    await setArticle(page);await select(page,'#intro');await tap('.floating');
    await poll(()=>inside('.input','value'),s=>s===other);await click('翻译');await waitText('.answer',mapping[other]);
    const fit=await page.evaluate(()=>{
      const r=window.qaRoot.querySelector('.box'),b=r.getBoundingClientRect();
      return [b.left,b.top,b.right,b.bottom,innerWidth,innerHeight,r.scrollWidth-r.clientWidth];
    });
    assert.ok(fit[0]>=0&&fit[1]>=0&&fit[2]<=fit[4]+1&&fit[3]<=fit[5]+1&&fit[6]<2,JSON.stringify(fit));
    await shot('small-dark');
    await click('密钥与设置');await waitText('.config','移除密钥');await click('移除密钥');await click('确认移除');
    await waitText('.config','没有保存密钥');
    assert.equal(storage.size,0);
    assert.deepEqual(errors,[]);
    assert.ok(!network.some(x=>x.includes('api.deepseek.com')));
    log('320px dark screen, key deletion, no unmocked requests OK');
  }catch(e) {
    console.error(engine,'errors',errors,'calls',calls.length,'current',
      await page.evaluate(()=>window.qaRoot?.querySelector('.box')?.innerText?.slice(0,460)).catch(()=>null));
    await page.screenshot({path:path.join(previews,engine+'-mobile-failure.png')}).catch(()=>{});throw e;
  }finally{await browser.close();}
}
(async()=>{for(const engine of process.argv[2]?[process.argv[2]]:['webkit','firefox','chrome'])await test(engine);})().then(()=>process.exit(0),e=>{console.error(e);process.exit(1);});
