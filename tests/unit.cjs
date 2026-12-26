'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {build,root}=require('../build.cjs');
const {manifest,mobile,files}=build();
const shared=['contract','deepseek','services','page'].map(n=>fs.readFileSync(path.join(root,'src/shared',n+'.js'),'utf8')).join('\n');
const tools=vm.runInNewContext(shared+'\n;({checkKey,cleanPrefs,bytePieces,readEvents,serviceRequest,customBase,checkJob,fault,hasSecret,createClient,eligible,splitText,makeBatches,buildPayload,readCompletion,responseData,LIMIT,TASKS,MODEL,API})',{AbortController,URL,URLSearchParams,TextEncoder,TextDecoder,setTimeout,clearTimeout,performance});
const {checkKey,checkJob,createClient,eligible,splitText,makeBatches,buildPayload,readCompletion,responseData,LIMIT,TASKS,MODEL,API}=tools;
const fakeKey='sk-'+'dummy'.repeat(6);
const page={kind:'page',texts:['English one','English two']};
const assertCode=code=>err=>err?.code===code;
const done=(content,finish_reason='stop')=>({choices:[{message:{content},finish_reason}]});
test('MV3 is portable and asks for explicit service origins; optional desktop and page access',()=>{
  assert.equal(manifest.manifest_version,3);
  assert.deepEqual([...manifest.permissions].sort(),['activeTab','contextMenus','scripting','storage']);
  assert.equal(manifest.host_permissions.length,5);
  assert.ok(manifest.host_permissions.includes(API+'/*'));
  assert.deepEqual(manifest.optional_permissions,['nativeMessaging']);
  assert.deepEqual(manifest.optional_host_permissions,['https://*/*','http://*/*']);
  assert.ok(!manifest.externally_connectable&&!manifest.content_scripts&&!manifest.web_accessible_resources);
  assert.ok(!manifest.key);
  assert.ok(files[manifest.background.service_worker]);
  for(const [width,file] of Object.entries(manifest.icons)) {
    assert.equal(files[file].readUInt32BE(16),Number(width));
    assert.equal(files[file].readUInt32BE(20),Number(width));
  }
  for(const f of [...Object.keys(files).filter(f=>f.endsWith('.js')&&!f.startsWith('lib/')).map(k=>files[k]),mobile]){
    assert.doesNotMatch(f,/sendNativeMessage|\.exe\b|preferences\.dat|[a-z]:\\Users\\|eval\(|new Function\(|document\.write|\.innerHTML\s*=|\.outerHTML\s*=|localStorage|sessionStorage|\bsk-[\w-]{12,}/i);
  }
});
test('userscript dependency list, grants and HTTPS scope are pinned',()=>{
  assert.ok(mobile.startsWith('// ==UserScript=='));
  assert.equal(mobile.match(/@connect\s+(\S+)/g).length,2);
  assert.match(mobile,/@connect\s+api\.deepseek\.com/);
  assert.match(mobile,/@inject-into\s+content/);
  assert.match(mobile,/@noframes/);
  assert.doesNotMatch(mobile,/@require|@resource|unsafeWindow|@grant\s+none/);
  assert.equal(mobile.match(/@grant/g).length,4);
});
test('input validation refuses errors before access to stored credentials',async()=>{
  assert.equal(checkKey('  '+fakeKey+' '),fakeKey);
  assert.throws(()=>checkKey(''),assertCode('KEY'));assert.throws(()=>checkKey('xyz'),assertCode('FORMAT'));
  let reads=0,calls=0;const api=createClient(()=>{reads++;return fakeKey;},()=>{calls++;});
  for(const request of [{kind:'text',action:'constructor',text:'a'},{kind:'page',texts:['']},{kind:'bad'},{kind:'page',texts:Array(45).fill('a')},{kind:'page',texts:['a'.repeat(1500),'b'.repeat(1200)]}]) {
    await assert.rejects(api(request),assertCode('INVALID'));
  }
  await assert.rejects(api({kind:'text',action:'translate',text:'a'.repeat(12001)}),assertCode('LENGTH'));
  await assert.rejects(api({kind:'text',action:'explain',text:'Here is '+fakeKey}),assertCode('SENSITIVE'));
  assert.equal(reads,0);assert.equal(calls,0);
});
test('exact set of actions and no page information outside supplied text',()=>{
  assert.deepEqual(Object.keys(TASKS),['translate','explain','polish','summary']);
  for(const action of Object.keys(TASKS)){
    const job={kind:'text',action,text:'Read me <b>literally</b>',url:'do-not-send',doNotSend:fakeKey};
    const payload=buildPayload(job);
    assert.equal(payload.model,MODEL);assert.equal(payload.thinking.type,'disabled');
    assert.equal(payload.messages[1].content,job.text);assert.doesNotMatch(JSON.stringify(payload),/do-not-send|dummy/);
    assert.equal(readCompletion(job,done('plain text')),'plain text');
  }
  const batch=buildPayload(page);
  assert.deepEqual(Object.values(JSON.parse(batch.messages[1].content)),page.texts);
  assert.equal(batch.response_format.type,'json_object');
});
test('page keys must correspond exactly, in any order, before text is changed',()=>{
  const good=readCompletion(page,done('{"1":"乙","0":"甲"}'));
  assert.deepEqual([...good],['甲','乙']);
  assert.deepEqual([...readCompletion(page,done('输出 ["A","B"]','STOP'))],['A','B']);
  for(const invalid of ['','{}','plain text','["A"]','{"0":"A","2":"B"}','{"1":"B","0":9}','{"0":"a","1":"b","2":"oops"}','{"0":" ","1":"ok"}','{"0":"a","__proto__":"b"}']){
    assert.throws(()=>readCompletion(page,done(invalid)),assertCode('PARTIAL'));
  }
  assert.throws(()=>readCompletion(page,done('{"0":"x","1":"y"}','length')),assertCode('PARTIAL'));
});
test('safe HTTP messages never include provider error bodies',()=>{
  for(const [status,code] of Object.entries({0:'NETWORK',400:'INVALID',401:'AUTH',402:'BALANCE',403:'PERMISSION',408:'TIMEOUT',429:'BUSY',500:'OFFLINE',504:'TIMEOUT'})) {
    assert.throws(()=>responseData({status:+status,text:fakeKey}),e=>e.code===code&&!e.message.includes(fakeKey));
  }
  assert.throws(()=>responseData({status:200,text:'not JSON'}),assertCode('PARTIAL'));
});
test('model check is a GET and content can only go to the fixed endpoint',async()=>{
  const requests=[];
  const client=createClient(async()=>fakeKey,async req=>{
    requests.push(req);return {status:200,text:JSON.stringify(req.method==='GET'?{data:[{id:MODEL}]}:done('{"0":"甲","1":"乙"}'))};
  });
  assert.equal(await client({kind:'test'}),true);
  assert.deepEqual([...(await client({...page,url:'https://invalid.test'}))],['甲','乙']);
  assert.equal(requests[0].method,'GET');assert.equal(requests[0].body,undefined);assert.equal(requests[0].url,API+'/models');
  assert.equal(requests[1].url,API+'/chat/completions');assert.equal(requests[1].method,'POST');
  assert.ok(requests.every(r=>r.headers.Authorization==='Bearer '+fakeKey&&!r.body?.includes(fakeKey)));
  const canceled=new AbortController();canceled.abort();
  await assert.rejects(client(page,canceled.signal),assertCode('ABORT'));assert.equal(requests.length,2);
});
test('hidden secrets, pure Chinese, addresses and URLs are not page translation candidates',()=>{
  for(const text of ['','1234','中文页面','Han 中文','https://example.org/foo','someone@example.org','Bearer '+'neverexportsecrets','value '+fakeKey,'API_KEY=supersecret123'])assert.equal(eligible(text),false);
  for(const text of ['English','日本語の文章','안녕하세요','Hola','Hello  世界 This text is mostly English'])assert.equal(eligible(text),true);
});
test('chunking preserves original whitespace, emoji and surrogate pairs',()=>{
  for(const text of ['   Hello world!  ','a'.repeat(1699)+'🌱'+'b'.repeat(1800),' sentence. '.repeat(600),'看见朝阳。日本語'.repeat(670)]){
    const chunks=splitText(text);
    assert.equal(chunks.map(p=>p.raw??p.key).join(''),text);
    for(const piece of chunks) {
      const s=piece.key||piece.raw;
      assert.ok(s.length<=LIMIT.item);assert.ok(s.isWellFormed());
    }
  }
});
test('bounded batches retain all unique segments',()=>{
  const data=Array.from({length:600},(_,i)=>'word'+i+'a'.repeat(i%120));
  const {queue,chars}=makeBatches(data);
  assert.equal(chars,data.join('').length);assert.equal(queue.flat().join('|'),data.join('|'));
  for(const texts of queue)checkJob({kind:'page',texts});
});

test('model routes, key scope, stream defaults and custom URL policy',()=>{
  const job={kind:'text',text:'Some test',action:'translate'};
  for(const [service,base] of Object.entries({deepseek:API,openai:'https://api.openai.com/v1',gemini:'https://generativelanguage.googleapis.com/v1beta/openai',ollama:'http://127.0.0.1:11434/v1',custom:'https://my.example/v1'})){
    const p=tools.cleanPrefs({service,base,models:{custom:'demo'}});
    const req=tools.serviceRequest(job,p,fakeKey);
    assert.equal(req.url,base+'/chat/completions');
    assert.equal(!!req.headers.Authorization,service!=='ollama');
    assert.equal(JSON.parse(req.body).stream,true);
    assert.equal(JSON.parse(tools.serviceRequest(page,p,fakeKey).body).stream,false);
  }
  for(const url of ['http://my.example','https://user:p@example.test','file:///C:/foo','https://example.test/?key=secret'])
    assert.throws(()=>tools.customBase(url),assertCode('ENDPOINT'));
});
test('UTF-8 split across chunks and missing stream completion',async()=>{
  const encoded=v=>new ReadableStream({start(c){for(const b of Buffer.from(v))c.enqueue(Uint8Array.of(b));c.close();}});
  const raw='data: {"choices":[{"delta":{"content":"你好"}}]}\r\n\r\n';
  const all=[];
  assert.equal(await tools.readEvents(encoded(raw+'data: [DONE]\n\n'),x=>all.push(x)),'你好');
  assert.deepEqual(all,['你好']);await assert.rejects(tools.readEvents(encoded(raw)),assertCode('PARTIAL'));
});
test('anonymous translation respects the byte limit without splitting unicode',()=>{
  const t='🌏 阅读 test 😄。\n'.repeat(140);
  const chunks=tools.bytePieces(t);assert.equal(chunks.join(''),t);
  for(const piece of chunks)assert.ok(Buffer.byteLength(piece)<500);
});
test('PDF context is isolated, bounded and never part of the index of strings to return',()=>{
  const job={...page,bookContext:['Lecture 1','Planning'],related:[['Plant layout','工厂布局']]};
  const data=buildPayload(job);
  assert.equal(data.messages.length,3);
  assert.equal(data.messages.at(-1).content,buildPayload(page).messages.at(-1).content);
  assert(!data.messages[0].content.includes('Planning'));
  assert.equal(JSON.parse(data.messages[1].content).sourceHeadings[1],'Planning');
  assert.equal(buildPayload(page).messages.length,2);
  assert.throws(()=>buildPayload({...job,bookContext:[fakeKey]}),assertCode('SENSITIVE'));
  assert.throws(()=>buildPayload({...job,related:[['a',fakeKey]]}),assertCode('SENSITIVE'));
  assert.throws(()=>buildPayload({...job,bookContext:Array(6).fill('A')}),assertCode('INVALID'));
});
const layoutCode=fs.readFileSync(path.join(root,'src/desktop/pdf-export.js'),'utf8').split('async function translateBook()')[0];
const layout=vm.runInNewContext(shared+'\n'+layoutCode+'\n;({readableLines,nearbyTerms,paragraphs,sourceHeadings})',{URL,TextEncoder,TextDecoder});
test('word wrapping conserves characters, visible headings and context remain job-local',()=>{
  const lines=layout.readableLines(['已登记的产','品明细'],1,5,s=>s.length);
  assert.equal(lines.join(''),'已登记的产品明细');
  assert.ok(lines.every(s=>s.length<=5));
  const examples=[['Overhead rate','费率'],['Asset types','资产类型']];
  assert.equal(layout.nearbyTerms(examples,['Current overhead rate'])[0][0],'Overhead rate');
  assert.equal(layout.nearbyTerms(examples,['Office hours']).length,0);
  const run={};
  layout.sourceHeadings(run,[{text:'Main topic',y:0,size:10}],1);
  assert.equal(layout.sourceHeadings(run,[{text:'New section',y:3,size:12}],2).length,2);
  assert.equal(layout.sourceHeadings({},[{text:fakeKey,y:3,size:12}],1).length,0);
});
test('merge wrapped OCR headings but keep independent table cells and names safe',()=>{
  const cell=(text,x,y,w,order)=>({text,x,y,w,h:25,order,size:26,cell:true,ocr:true});
  const a=cell('Results of the comparison',100,30,400,0);
  const b=cell('with new equipment',150,65,300,1);
  assert.equal(layout.paragraphs([a,b]).length,1);
  assert.equal(layout.paragraphs([a,b,cell('Standard',520,65,130,2)]).length,3);
  assert.equal(layout.paragraphs([cell('Dr. Example Name',50,35,220,0)]).length,0);
});
