'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {root}=require('../build.cjs');
const previews=path.join(root,'checks');
fs.mkdirSync(previews,{recursive:true});
const phrase='A different kind of light';
const other='A slow walk can reveal details that you usually miss.';
const example='Curiosity changes the way we see.';
const key='sk-'+'testonly'.repeat(4);
const errorCode='local-test';
const home='https://reading.test/';
const html=`<!doctype html><html lang="en"><head><title>Studio notes</title>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>
*{box-sizing:border-box}html{background:#faf9f6;color:#242727}body{margin:0}main{width:min(740px,calc(100% - 50px));margin:0 auto;padding:30px 0 150px}
header{border-bottom:1px solid #d1d5ce;display:flex;justify-content:space-between;align-items:center;font:italic bold 24px/1.6 Georgia,serif;padding-bottom:13px}
nav,small,button,footer{font:500 14px/1.45 system-ui,sans-serif}small{display:block;margin:39px 0 12px;font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:#5f7167}
h1{font:500 clamp(37px,5.5vw,58px)/1.13 Georgia,serif;letter-spacing:-.04em;margin:0 0 .4em}
p{font:400 21px/1.7 Georgia,serif;margin:16px 0}a{color:#376552}article{padding-bottom:210px}
button{padding:9px 17px;border:1px solid #afbfb5;color:#2c4c41;background:#edf2ed;border-radius:7px}
#preserve{display:none}iframe{border:0;width:100%;height:36px}
@media(max-width:580px){main{padding-top:8px}small{margin-top:15px}nav{font-size:12px}p{font-size:18px}}
</style></head><body><main><header>Commonlight<nav>Field notes</nav></header>
<article><small>Notes on photography</small><h1 id="title">${phrase}</h1>
<p id="intro">${other}</p><p id="example">${example}</p>
<p id="dup">${example}</p><p><a id="learn" href="#details">See the guide</a></p>
<button id="use">Save this story</button></article>
<footer>Already seen</footer>
<div hidden>Hidden text</div><div aria-hidden="true">Private message</div><div id="preserve">CSS hidden</div>
<div aria-hidden="true"><span>Another hidden child</span></div>
<pre>Private function</pre><code>Function content</code><div translate="no">Original labels only</div>
<span class="notranslate">Omit this</span><div contenteditable="true">My private draft</div>
<input type="password" value="Password input"><textarea>Personal email</textarea>
<details><summary>More</summary>Hidden detail text</details>
<span>mail@example.test</span><div>https://example.com/secret</div>
<div>Bearer ${'neverdisclosethiscredential'}</div><span>完全中文内容</span>
<div id="shadow"></div><iframe srcdoc="<p>Frame title</p>"></iframe></main></body></html>`;
const mapping={
  [phrase]:'另一种光线',[other]:'慢慢走，你会注意到平时忽略的细节。',[example]:'好奇心改变了我们看世界的方式。',
  'Studio notes':'工作室笔记','Commonlight':'微光','Field notes':'随笔','Notes on photography':'摄影笔记',
  'See the guide':'阅读指南','Save this story':'保存文章','Frame title':'框架标题','More':'更多','Already seen':'已读',
  'Inside an open shadow':'开放组件内的文字','New paragraph':'新段落'
};
function fakeResponse(url,body,map) {
  if(url.endsWith('/models'))return {data:[{id:'deepseek-flash'}]};
  const q=JSON.parse(body);
  let content;
  if(q.response_format) {
    const values=JSON.parse(q.messages.at(-1).content);
    for(const k of Object.keys(values))values[k]=map[values[k]]||'译文 '+k;
    content=JSON.stringify(values);
  }else{
    const system=q.messages[0].content;
    content=system.includes('解释')?'这句话说明，放慢脚步有助于发现细节。':system.includes('润色')?'A quiet walk reveals details we often miss.':system.includes('总结')?'慢下来，更能发现平时忽视的细节。':map[q.messages.at(-1).content]||'一点点好奇心，就能打开一个新世界。';
  }
  return {choices:[{finish_reason:'stop',message:{content}}]};
}
async function setArticle(page) {
  await page.goto(home,{waitUntil:'load'});
  await page.evaluate(()=>{
    document.querySelector('#shadow').attachShadow({mode:'open'}).innerHTML='<p>Inside an open shadow</p>';
    window.actionCount=0;
    document.querySelector('#use').addEventListener('click',()=>window.actionCount++);
  });
}
async function select(page,selector) {
  await page.evaluate(s=>{
    const range=document.createRange();range.selectNodeContents(document.querySelector(s));
    const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);
  },selector);
}
async function poll(fn,condition=Boolean,timeout=6500){
  const end=Date.now()+timeout;
  let val;
  while(Date.now()<end) {
    val=await fn();
    if(condition(val))return val;
    await new Promise(r=>setTimeout(r,60));
  }
  throw Error('Condition timed out, last response '+JSON.stringify(val)?.slice(0,160));
}
function verifyTexts(calls) {
  const submitted=calls.filter(x=>x.body).map(x=>JSON.parse(x.body));
  const all=submitted.filter(x=>x.response_format).flatMap(x=>Object.values(JSON.parse(x.messages.at(-1).content)));
  assert.equal(all.filter(x=>x===example).length,1);
  for(const expected of [phrase,other,'Inside an open shadow','Frame title','Studio notes'])assert.ok(all.includes(expected),'missing '+expected);
  for(const secret of ['Password input','Private message','CSS hidden','Hidden text','Another hidden child','Personal email','My private','Omit this','完全中文内容','neverdisclose','Private function','Function content','Original labels','Hidden detail text','mail@example.test','example.com/secret',key]){
    assert.ok(!all.join('\n').includes(secret),'exclusion failed');
  }
}
module.exports={fs,path,assert,previews,key,home,html,phrase,other,example,mapping,fakeResponse,setArticle,select,poll,verifyTexts};
