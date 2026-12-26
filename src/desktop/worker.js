const SETTINGS=chrome.runtime.getURL('settings.html');
const pages=['https://*/*','http://*/*'];
const trusted=chrome.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'});
const store=chrome.storage.local;
let writes=Promise.resolve();
const serial=fn=>{const chain=writes.then(fn,fn);writes=chain.catch(()=>{});return chain;};
async function prefs(){
  await trusted;
  const {config}=await store.get('config');
  const p=cleanPrefs(config||{bridge:chrome.runtime.getManifest().permissions.includes('nativeMessaging')&&/Edg\//.test(navigator.userAgent),service:(await localVault().status()).configured?'deepseek':'local'});
  p.rev=config?.rev||'first';return p;
}
const keyring=p=>localVault(p.service,p.service==='custom'?'@'+p.base:'');
async function status(p){
  return {...p,...(SERVICES[p.service].key?await keyring(p).status():{configured:true,remember:false})};
}
async function permissionsFor(p){
  if(p.service==='custom'){
    if(!p.base||!p.models.custom)throw fault('ENDPOINT');
    if(!await chrome.permissions.contains({origins:[new URL(p.base).origin+'/*']}))throw fault('PERMISSION');
  }
  if(p.hover&&!await chrome.permissions.contains({origins:pages}))throw fault('PERMISSION');
  if(p.bridge&&!await chrome.permissions.contains({permissions:['nativeMessaging']}))throw fault('PERMISSION');
}
async function registerHover(p){
  const id='huaci-float';
  const old=(await chrome.scripting.getRegisteredContentScripts({ids:[id]})).length;
  if(p.hover&&!old)await chrome.scripting.registerContentScripts([{id,js:['reader.js'],matches:pages,runAt:'document_idle',allFrames:false}]);
  if(!p.hover&&old)await chrome.scripting.unregisterContentScripts({ids:[id]});
}
async function saveConfig(m){
  const p=cleanPrefs(m.prefs),old=await prefs();
  await permissionsFor(p);
  if(SERVICES[p.service].key){
    if(m.key)await keyring(p).save(m.key,m.remember===true);
    else if(!(await keyring(p).status()).configured)throw fault('KEY');
  }
  await registerHover(p);
  p.rev=crypto.randomUUID();
  await store.set({config:p});
  if(old.hover!==p.hover)void chrome.tabs.query({}).then(tabs=>Promise.allSettled(tabs.filter(t=>t.id>=0).map(t=>chrome.tabs.sendMessage(t.id,{intent:'huaci-prefs'})))).catch(()=>{});
  if(old.service==='custom'&&p.base!==old.base)await keyring(old).forget();
  if(!p.history)await store.remove('history');
  if(p.bridge!==old.bridge||p.bridge&&!nativePort)await bridge(p);
  return {...await status(p),nativeState};
}
async function addHistory(job,answer,p){
  if(!p.history||job.ephemeral||job.kind!=='text'||typeof answer!=='string'||!answer.trim()||answer.length>100000||hasSecret(answer))return;
  await serial(async()=>{
    const current=await prefs();
    if(!current.history||current.rev!==p.rev)return;
    const list=(await store.get('history')).history||[];
    const row={input:job.text.slice(0,12000),output:answer.slice(0,16000),action:job.action,at:Date.now(),service:SERVICES[p.service].label};
    await store.set({history:[row,...list.filter(v=>v.input!==row.input||v.action!==row.action)].slice(0,50)});
  });
}
async function fetchAPI(req,signal,emit) {
  if(signal?.aborted)throw fault('ABORT');
  const ctrl=new AbortController(),abort=()=>ctrl.abort();
  signal?.addEventListener('abort',abort,{once:true});
  let timer=setTimeout(abort,28500);
  try{
    const res=await fetch(req.url,{method:req.method,body:req.body,headers:req.headers,signal:ctrl.signal,
      credentials:'omit',referrerPolicy:'no-referrer',redirect:'follow',cache:'no-store'});
    clearTimeout(timer);timer=setTimeout(abort,85000);
    if(emit&&res.ok&&res.headers.get('content-type')?.includes('text/event-stream'))
      return {answer:await readEvents(res.body,emit)};
    return {status:res.status,text:res.ok?await res.text():''};
  }catch(e){throw fault(signal?.aborted?'ABORT':ctrl.signal.aborted?'TIMEOUT':safeCode(e));}
  finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
async function ask(job,p,signal,emit,key){
  if(p.service==='memory')return memoryTranslate(job,p,signal,fetchAPI,emit);
  if(p.service==='local')throw fault('LOCAL');
  if(p.service==='custom'&&!await chrome.permissions.contains({origins:[new URL(p.base).origin+'/*']}))throw fault('PERMISSION');
  const query=job.kind==='question';
  if(query){
    if(typeof job.prompt!=='string'||!job.prompt.trim()||job.prompt.length>1800||typeof job.context!=='string'||job.context.length>90000||hasSecret(job.context+job.prompt))throw fault('INVALID');
    if(job.image&&(!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(job.image)||job.image.length>4500000))throw fault('INVALID');
  }
  const request=serviceRequest(query?{kind:'text',action:'explain',text:job.prompt}:job,p,
    key|| (SERVICES[p.service].key?await keyring(p).load():''));
  if(query){
    const b=JSON.parse(request.body);
    b.messages=[{role:'system',content:DATA_RULE+'依据提供的图片或文档用中文回答，说明证据。遇到页码标签请注明对应页码。分清图中文字、直接观察与推测。证据不足时请直说。'},
      {role:'user',content:job.image?[{type:'text',text:job.prompt},{type:'image_url',image_url:{url:job.image}}]:job.prompt+'\n以下是资料\n'+job.context}];
    request.body=JSON.stringify(b);
  }
  const res=await fetchAPI(request,signal,job.kind==='page'||job.kind==='test'?null:emit);
  if(res.answer)return res.answer;
  const data=responseData(res);
  if(job.kind==='test'){
    if(!data.data?.some?.(x=>x.id===p.models[p.service]||x.id==='models/'+p.models[p.service]))throw fault('MODEL');
    return true;
  }
  try{
    return readCompletion(query?{kind:'text'}:job,data);
  }catch(e){
    if(e.code==='PARTIAL'&&job.kind==='page'&&!job.splitAtClient&&job.texts.length>1&&!signal?.aborted){
      const mid=Math.ceil(job.texts.length/2);
      const a=await ask({...job,texts:job.texts.slice(0,mid)},p,signal,null,key);
      const b=await ask({...job,texts:job.texts.slice(mid)},p,signal,null,key);
      return [...a,...b];
    }
    throw e;
  }
}
const isExtension=s=>s?.id===chrome.runtime.id&&s.frameId===0;
const isSettings=s=>isExtension(s)&&s.url?.split('#')[0]===SETTINGS;
const isPage=s=>isExtension(s)&&Number.isInteger(s.tab?.id)&&/^https?:\/\//.test(s.url||'');
async function dispatch(m,s,signal,emit){
  const p=await prefs(),settings=isSettings(s);
  if(settings)switch(m?.kind){
    case 'status':return {...await status(p),nativeState};
    case 'save':return serial(()=>saveConfig(m));
    case 'forget':{
      const selected=cleanPrefs(m.prefs);
      await keyring(selected).forget();return true;
    }
    case 'test':{
      const selected=cleanPrefs(m.prefs);
      if(selected.service==='memory')return ask({kind:'text',action:'translate',text:'Hello'},selected,signal,emit);
      return ask({kind:'test'},selected,signal,emit,m.key);
    }
    case 'history':return (await store.get('history')).history||[];
    case 'clear':return serial(async()=>{await store.remove('history');return true;});
    case 'question':if(m.rev!==p.rev)throw fault('CHANGED');return ask(m,p,signal,emit);
    case 'bridge':await bridge(p,true);return nativeState;
  }
  if(isPage(s)){
    if(m?.kind==='help'){await chrome.runtime.openOptionsPage();return true;}
    if(m?.kind==='capture'){
      const tab=await chrome.tabs.get(s.tab.id);await capture(tab);return true;
    }
    if(m?.kind==='prefs')return {service:p.service,source:p.source,style:p.style,history:p.history,hover:p.hover,rev:p.rev};
  }
  if(m?.kind==='rememberLocal'&&p.service==='local'&&m.job?.kind==='text'){
    checkJob(m.job);await addHistory(m.job,m.answer,p);return true;
  }
  if(m?.kind==='follow'){
    if(m.rev!==p.rev||!p.models[p.service])throw fault('CHANGED');
    if(typeof m.context!=='string'||m.context.length>24500)throw fault('INVALID');
    return ask({kind:'question',prompt:m.prompt,context:m.context},p,signal,emit);
  }
  if(m?.kind!=='text'&&m?.kind!=='page')throw fault('INVALID');
  if(p.rev!==m.rev||p.service!==m.service)throw fault('CHANGED');
  checkJob(m);
  const result=await ask(m,p,signal,emit);
  if(!signal.aborted)await addHistory(m,result,p).catch(()=>{});
  return result;
}
chrome.runtime.onConnect.addListener(port=>{
  const sender=port.sender;
  if(port.name!==PORT||(!isSettings(sender)&&!isPage(sender))){port.disconnect();return;}
  let taken=false;
  const ctrl=new AbortController();
  const send=r=>{if(!ctrl.signal.aborted)try{port.postMessage(r);}catch{}};
  port.onDisconnect.addListener(()=>{void chrome.runtime.lastError;ctrl.abort();});
  port.onMessage.addListener(async message=>{
    if(taken)return;taken=true;
    try{send({ok:true,value:await dispatch(message,sender,ctrl.signal,progress=>send({progress}))});}
    catch(e){send({ok:false,code:safeCode(e)});}
  });
});
async function openTool(kind,data){
  if(!data)return chrome.tabs.create({url:SETTINGS+'#'+kind});
  const id='transfer-'+crypto.randomUUID();
  const session=chrome.storage.session;
  for(const [k,v] of Object.entries(await session.get(null)))if(k.startsWith('transfer-')&&Date.now()-v.at>90000)await session.remove(k);
  await session.set({[id]:{data,at:Date.now()}});
  try{await chrome.windows.create({url:SETTINGS+'#'+kind+'/'+id,type:'popup',width:kind==='text'?600:980,height:760,focused:true});}
  catch(e){await session.remove(id);throw e;}
  setTimeout(()=>session.remove(id),20000);
}
let nativePort=null,nativeState='未连接';
async function bridge(p,force=false){
  if(nativePort&&(force||!p.bridge)){nativePort.disconnect();nativePort=null;nativeState='已断开';}
  if(!p.bridge||nativePort)return;
  if(!await chrome.permissions.contains({permissions:['nativeMessaging']})){nativeState='需要授权';return;}
  nativeState='正在连接';
  const port=nativePort=chrome.runtime.connectNative('cn.huaci.selection');
  port.onMessage.addListener(m=>{
    if(port!==nativePort)return;
    if(m?.open==='files'){openTool('files').catch(()=>{});return;}if(m?.ready){nativeState='已连接 · '+String(m.ready).slice(0,32);return;}
    if(m?.error){nativeState='快捷键冲突，请关闭另一份划词助手';return;}
    if(typeof m?.text==='string'&&m.text.length<=12000)openTool('text',{text:hasSecret(m.text)?'':m.text}).catch(()=>{});
  });
  port.onDisconnect.addListener(()=>{void chrome.runtime.lastError;if(nativePort===port){nativePort=null;nativeState='未连接，请检查 Windows 助手注册';}});
}
async function capture(tab){
  if(!/^https?:\/\//.test(tab?.url||'')||!tab.active)throw fault('CAPTURE');
  const active=async()=> (await chrome.tabs.query({active:true,windowId:tab.windowId}))[0]?.id===tab.id;
  if(!await active())throw fault('CAPTURE');
  const image=await chrome.tabs.captureVisibleTab(tab.windowId,{format:'jpeg',quality:94});
  if(!await active()||image.length>8000000)throw fault('CAPTURE');
  await openTool('files',{image});
}
async function activate(tab,mode,selection){
  const tabId=tab?.id;
  if(!Number.isInteger(tabId))return;
  try{
    await chrome.action.setBadgeText({tabId,text:''});
    await chrome.action.setTitle({tabId,title:chrome.runtime.getManifest().action.default_title});
    if(mode==='capture')return await capture(tab);
    const [root]=await chrome.scripting.executeScript({target:{tabId},world:'ISOLATED',files:['reader.js']});
    if(!root?.result)throw fault('RESTRICTED');
    const shortcut=(await chrome.commands.getAll()).find(cmd=>cmd.name==='whole-page'||cmd.name==='page')?.shortcut||'';
    await chrome.tabs.sendMessage(tabId,{intent:'open-reader',mode,shortcut,selection:typeof selection==='string'?selection.slice(0,LIMIT.text+1):''},
      root.documentId?{documentId:root.documentId}:{frameId:0});
  }catch{
    try{
      await chrome.action.setBadgeText({tabId,text:'!'});
      await chrome.action.setTitle({tabId,title:mode==='capture'?FAULTS.CAPTURE:FAULTS.RESTRICTED});
      if(mode==='selection'||mode==='auto')await openTool('text');
      if(mode==='capture')await openTool('files');
    }catch{}
  }
}
chrome.action.onClicked.addListener(tab=>activate(tab,'auto'));
chrome.commands.onCommand.addListener((cmd,tab)=>cmd==='workspace'?openTool('text'):activate(tab,(cmd==='whole-page'||cmd==='page')?'page':cmd));
chrome.contextMenus.onClicked.addListener((info,tab)=>{
  const id=info.menuItemId;
  if(id==='setup')return chrome.runtime.openOptionsPage();
  if(id==='text'||id==='files')return openTool(id);
  return activate(tab,id,id==='selection'?info.selectionText:'');
});
chrome.runtime.onInstalled.addListener(async info=>{
  await new Promise(resolve=>chrome.contextMenus.removeAll(resolve));
  for(const [id,title,contexts] of [
    ['selection','划词即译',['selection']],['page','双语翻译 / 看原文',['page','link','image','video']],
    ['capture','截图识别与提问',['page','image','video','action']],['subtitles','翻译 / 关闭视频字幕',['page','video','action']],
    ['text','划词小窗与历史',['action']],['files','读图与 PDF',['action']],['setup','服务与设置',['action']]
  ])chrome.contextMenus.create({id,title,contexts});
  if(info.reason==='install'||info.reason==='update')await chrome.runtime.openOptionsPage();
});
chrome.runtime.onStartup.addListener(()=>{void prefs().then(p=>bridge(p)).catch(()=>{});});
void prefs().then(p=>bridge(p)).catch(()=>{});
