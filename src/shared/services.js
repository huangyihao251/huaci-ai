// Only these services may receive user content. Never infer a cloud fallback.
const SERVICES=Object.freeze({
  local:{label:'浏览器本地翻译',model:'',info:'使用本机语言包。需要支持 Translator 的浏览器，首次使用请在这里下载语言包。'},
  memory:{label:'MyMemory',model:'',base:'https://api.mymemory.translated.net',info:'免费在线翻译，有每日限额。文字将发送给 MyMemory，适合公开资料，勿提交隐私内容。'},
  deepseek:{label:'DeepSeek',base:API,model:MODEL,key:true,info:'使用自己的 DeepSeek 密钥，按 API 用量计费。'},
  openai:{label:'OpenAI',base:'https://api.openai.com/v1',model:'gpt-4.1-mini',key:true,info:'使用自己的 OpenAI API 密钥，需开通对应模型。'},
  gemini:{label:'Gemini',base:'https://generativelanguage.googleapis.com/v1beta/openai',model:'gemini-3.5-flash-lite',key:true,info:'使用 Google AI Studio 密钥及支持 OpenAI 兼容接口的 Gemini 模型。'},
  custom:{label:'自定义 · OpenAI 兼容',model:'',key:true,info:'填写服务商的 API 根地址，例如 https://服务域名/v1。请求发送到该地址下的 chat/completions。更换地址需重新配置密钥。'},
  ollama:{label:'Ollama',base:'http://127.0.0.1:11434/v1',model:'qwen3:4b',info:'在本机运行 Ollama，填入已下载的模型名。如遇 403，请只授权当前扩展的来源。'}
});
function cleanPrefs(raw={}){
  const service=Object.hasOwn(SERVICES,raw.service)?raw.service:'local';
  const models={};
  for(const [key,s] of Object.entries(SERVICES))models[key]=(s.model||key==='custom')&&/^[\w.:-][\w.:/-]{0,95}$/.test(raw.models?.[key]||'')?raw.models[key]:s.model;
  return {service,models,base:raw.base?customBase(raw.base):'',style:raw.style==='only'?'only':'dual',hover:!!raw.hover,history:!!raw.history,
    bridge:!!raw.bridge,source:['en','de','fr','it','es','ru','ja','ko','pt','zh','auto'].includes(raw.source)?raw.source:'auto'};
}
function customBase(raw){
  let u;
  try{u=new URL(String(raw).trim());}catch{throw fault('ENDPOINT');}
  if(u.username||u.password||u.search||u.hash||u.href.length>350||!(u.protocol==='https:'||u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname)))throw fault('ENDPOINT');
  return u.origin+u.pathname.replace(/\/+$/,'').replace(/\/chat\/completions$/,'');
}
function languagePair(text,source='auto',page=false) {
  if(source==='auto'){
    source=/[\u3040-\u30ff]/.test(text)?'ja':/[\uac00-\ud7af]/.test(text)?'ko':/[А-Яа-яЁё]/.test(text)?'ru':
      !page&&(text.match(/\p{Script=Han}/gu)||[]).length>=(text.match(/[A-Za-z]/g)||[]).length/2&&/\p{Script=Han}/u.test(text)?'zh':'en';
  }
  return {sourceLanguage:source,targetLanguage:source==='zh'?'en':'zh'};
}
function forFree(job){
  checkJob(job);
  if(job.kind==='text'&&job.action!=='translate')throw fault('AIONLY');
  return job.kind==='text'?[job.text]:job.texts;
}
const translators=new Map();
async function translatorFor(pair,signal,notice) {
  const id=JSON.stringify(pair);
  if(!globalThis.Translator)throw fault('LOCAL');
  if(!translators.has(id)){
    const creating=(async()=>{
      const status=await Translator.availability(pair);
      if(status==='unavailable')throw fault('LOCAL');
      if(status==='downloadable'&&!navigator.userActivation?.isActive)throw fault('PACK');
      return Translator.create({...pair,monitor:m=>m.addEventListener('downloadprogress',e=>notice?.('下载语言包 '+Math.round(e.loaded*100)+'%'))});
    })().catch(e=>{translators.delete(id);throw fault(e.code==='LOCAL'?'LOCAL':'PACK');});
    translators.set(id,creating);
  }
  const t=await translators.get(id);
  if(signal?.aborted)throw fault('ABORT');
  return t;
}
async function localTranslate(job,pref,signal,emit){
  const result=[];
  for(const text of forFree(job)){
    const pair=languagePair(text,pref.source,job.kind==='page');
    const t=await translatorFor(pair,signal,emit);
    try{
      const translated=await t.translate(text,{signal});
      if(!translated.trim())throw fault('PARTIAL');
      result.push(translated);
    }catch{throw fault(signal?.aborted?'ABORT':'LOCAL');}
  }
  return job.kind==='page'?result:result[0];
}
function bytePieces(text){
  const chunks=[],encoder=new TextEncoder();
  let part='',size=0;
  for(const c of text){
    const count=encoder.encode(c).length;
    if(size+count>490||(size>300&&/[。！？!?.\n]/.test(part.slice(-1)))){
      chunks.push(part);part='';size=0;
    }
    part+=c;size+=count;
  }
  if(part)chunks.push(part);
  return chunks;
}
async function memoryTranslate(job,pref,signal,transport,emit){
  const result=[];
  for(const text of forFree(job)){
    const pair=languagePair(text,pref.source,job.kind==='page');
    let value='';
    for(const part of bytePieces(text)){
      if(signal?.aborted)throw fault('ABORT');
      if(!part.trim()){value+=part;continue;}
      const q=new URLSearchParams({q:part,langpair:pair.sourceLanguage+'|'+pair.targetLanguage});
      const res=responseData(await transport({url:SERVICES.memory.base+'/get?'+q,method:'GET',headers:{}},signal));
      if(res.quotaFinished||Number(res.responseStatus)===429||/^MYMEMORY WARNING:/i.test(res.responseData?.translatedText||''))throw fault('BUSY');
      const ans=res.responseData?.translatedText;
      if(Number(res.responseStatus)!==200||typeof ans!=='string'||!ans.trim())throw fault('PARTIAL');
      value+=ans;
      if(job.kind==='text')emit?.(value);
    }
    result.push(value);
  }
  return job.kind==='page'?result:result[0];
}
function payloadFor(job,pref){
  const body=buildPayload(job),service=pref.service;
  body.model=pref.models[service];
  body.stream=job.kind==='text';
  if(service!=='deepseek'){delete body.thinking;delete body.temperature;}
  if(service==='custom')delete body.response_format;
  if(service==='openai'){body.max_completion_tokens=body.max_tokens;delete body.max_tokens;}
  return body;
}
function serviceRequest(job,pref,key){
  const service=SERVICES[pref.service],test=job.kind==='test';
  if(!pref.models[pref.service]||pref.service==='custom'&&!pref.base)throw fault('INVALID');
  const headers={'Content-Type':'application/json'};
  if(service.key)headers.Authorization='Bearer '+serviceKey(pref.service,key);
  return {method:test?'GET':'POST',url:(pref.service==='custom'?customBase(pref.base):service.base)+(test?'/models':'/chat/completions'),headers,
    body:test?undefined:JSON.stringify(payloadFor(job,pref))};
}
function serviceKey(id,key){
  if(!key||typeof key!=='string')throw fault('KEY');
  if(id==='deepseek')return checkKey(key);
  if(!/^[!-~]{1,512}$/.test(key.trim()))throw fault('FORMAT');
  return key.trim();
}
// Decode SSE across arbitrary UTF-8 and line splits; incomplete answers stay out of history.
async function readEvents(body,emit){
  let tail='',text='',end=false,reason='',bytes=0;
  const reader=body.getReader(),decoder=new TextDecoder();
  function line(s){
    if(!s.startsWith('data:'))return;
    const raw=s.slice(5).trim();if(!raw)return;
    if(raw==='[DONE]'){end=true;return;}
    let data;
    try{data=JSON.parse(raw);}catch{throw fault('PARTIAL');}
    if(data.error)throw fault('PARTIAL');
    const item=data.choices?.[0],piece=item?.delta?.content;
    if(item?.finish_reason)reason=item.finish_reason;
    if(typeof piece==='string'&&piece){
      text+=piece;
      if(text.length>100000)throw fault('PARTIAL');
      emit?.(text);
    }
  }
  try{
    while(!end){
      const {done,value}=await reader.read();
      if(done){line(tail+decoder.decode());break;}
      if((bytes+=value.length)>3000000)throw fault('PARTIAL');
      const lines=(tail+decoder.decode(value,{stream:true})).split('\n');
      tail=lines.pop();
      for(const l of lines)line(l);
    }
  }finally{try{await reader.cancel();}catch{}}
  if(!text.trim()||(!end&&!reason)||(reason&&!/^(stop|end_turn)$/i.test(reason)))throw fault('PARTIAL');
  return text.trim();
}
