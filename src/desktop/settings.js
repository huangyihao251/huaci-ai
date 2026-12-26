const by=id=>document.getElementById(id);
let active=cleanPrefs(),models={},loaded=false,clearing=false;
const notice=(t,bad=false)=>{by('notice').textContent=t;by('notice').classList.toggle('bad',bad);};
const current=()=>by('service').value;
const studio=createTextPane(by('studio'),(...args)=>desktopRequest(active)(...args),()=>location.hash='setup','按下翻译或 AI 功能后才处理文字。');
function selectService(){
  const id=current(),s=SERVICES[id];
  by('desc').textContent=s.info;
  by('srcrow').hidden=!!s.model||id==='custom';
  by('urlrow').hidden=id!=='custom';
  by('modelrow').hidden=by('srcrow').hidden===false;
  by('credentials').hidden=!s.key;
  by('model').value=models[id]||s.model;
  by('secret').value='';
  by('secret').placeholder=active.service===id&&active.configured?'已配置，留空则沿用':'首次使用需填写，已配置可留空';
  by('remember').checked=active.service===id&&active.remember;
  by('status').textContent=id==='local'?(globalThis.Translator?'检测本机语言包…':'本机暂不支持，试试 MyMemory'):'';
  if(id==='local'&&globalThis.Translator){
    Translator.availability(languagePair('Hello',by('source').value)).then(status=>{
      if(current()===id&&!by('test').disabled)by('status').textContent=status==='available'?'语言包已就绪':status==='unavailable'?'当前语言对不可用，可切换服务':'需先下载语言包';
    }).catch(()=>{if(current()===id)by('status').textContent='请尝试切换服务';});
  }
  by('capabilities').textContent=by('srcrow').hidden?'支持翻译、解释、润色、总结和资料提问。理解原图需要视觉模型。':'支持翻译。解释、润色、总结和资料提问需要切换到 AI 服务。';
  by('test').textContent=id==='local'?'准备语言包':id==='memory'?'试译 Hello':'检查模型';
  by('forget').textContent='删除该服务的密钥';notice('');
}
function render(p){
  active=p;models={...p.models};by('service').value=p.service;
  by('state').dataset.on=String(p.configured);
  by('state').textContent=SERVICES[p.service].label+(p.configured?'':' · 待配置');
  for(const key of ['base','source','style'])by(key).value=p[key];
  for(const key of ['hover','bridge'])by(key).checked=p[key];
  by('history-on').checked=p.history;by('native').textContent=p.nativeState;
  selectService();studio.tip.textContent=SERVICES[p.service].info;
  studio.setText(studio.input.value);
  filePrefs();
}
function draft(){
  const service=current();
  if(service==='custom'&&!by('base').value.trim())throw fault('ENDPOINT');
  models[service]=by('model').value.trim();
  const prefs=cleanPrefs({service,models,base:service==='custom'?by('base').value.trim():active.base,
    source:by('source').value,style:by('style').value,hover:by('hover').checked,history:by('history-on').checked,bridge:by('bridge').checked});
  if(models[service]&&prefs.models[service]!==models[service]||service==='custom'&&!prefs.models.custom)throw fault('ENDPOINT');
  return prefs;
}
async function act(kind){
  const id=current();
  try{
    const p=draft(),origins=[],permissions=[];
    if(kind==='forget'){
      if(!by('forget').textContent.startsWith('确认')){by('forget').textContent='确认删除 '+SERVICES[id].label+' 密钥';return;}
      await requestWorker({kind,prefs:p});
      render(await requestWorker({kind:'status'}));notice('已删除。');return;
    }
    if(kind==='save'&&p.hover)origins.push('https://*/*','http://*/*');
    else if(id==='custom')origins.push(new URL(p.base).origin+'/*');
    if(kind==='save'&&p.bridge)permissions.push('nativeMessaging');
    if((origins.length||permissions.length)&&!await chrome.permissions.request({permissions,origins}))throw fault('PERMISSION');
    by('save').disabled=by('test').disabled=true;
    const req={kind,prefs:p,key:by('secret').value.trim(),remember:by('remember').checked};
    if(kind==='test'){
      by('status').textContent='正在检查…';
      if(id==='local'){
        const pair=languagePair('Hello',p.source);
        await translatorFor(pair,null,t=>by('status').textContent=t);
        by('status').textContent=pair.sourceLanguage+' → '+pair.targetLanguage+' 已就绪';
      }else{
        const result=await requestWorker(req);
        by('status').textContent=id==='memory'?String(result):'已找到模型';
      }
      notice('检查完成。修改设置后请记得保存。');
    }else{
      render(await requestWorker(req));
      notice('已保存。已打开的网页请刷新后再试。');
      if(p.bridge)setTimeout(refreshNative,1200);
    }
  }catch(e){by('status').textContent='';notice(noteOf(e),true);}
  finally{by('save').disabled=by('test').disabled=false;}
}
async function refreshNative(){by('native').textContent=(await requestWorker({kind:'status'})).nativeState;}
async function historyRows(){
  const rows=by('rows');rows.replaceChildren();
  const data=await requestWorker({kind:'history'});
  if(!data.length)el(rows,'p','',active.history?'还没有记录。试试翻译一句话。':'历史记录已关闭，可在设置中开启。');
  for(const row of data){
    const a=el(rows,'article');
    el(a,'p','',new Date(row.at).toLocaleString('zh-CN')+' · '+row.service+' · '+TASKS[row.action]);
    el(a,'strong','',row.input);el(a,'div','',row.output);
    btn(a,'再次使用','link',()=>{studio.setText(row.input);location.hash='text';});
  }
  by('clear-history').hidden=!data.length;
}
async function view(){
  const [hash,transfer]=location.hash.slice(1).split('/');
  const page=['text','files','setup','history'].includes(hash)?hash:'setup';
  for(const panel of document.querySelectorAll('main>section'))panel.hidden=panel.id!==page;
  for(const link of document.querySelectorAll('nav a'))link.classList.toggle('active',link.hash==='#'+page);
  if(page!=='setup')by('secret').value='';
  if(page==='setup'&&loaded&&active.bridge)void refreshNative();
  if(!loaded)return;
  if(page==='history')await historyRows();
  if(transfer?.startsWith('transfer-')){
    history.replaceState(null,'','#'+page);
    const t=(await chrome.storage.session.get(transfer))[transfer];
    await chrome.storage.session.remove(transfer);
    if(!t||Date.now()-t.at>90000)return;
    if(page==='text'){studio.setText(t.data.text||'');studio.focus();}
    if(page==='files'&&t.data.image)await loadFile(new Blob([Uint8Array.from(atob(t.data.image.split(',')[1]),x=>x.charCodeAt(0))],{type:'image/jpeg'}),'网页截图');
  }
}
async function init(){
  for(const [id,s] of Object.entries(SERVICES))el(by('service'),'option','',s.label).value=id;
  by('extension-id').textContent=chrome.runtime.id;
  by('service').onchange=selectService;
  by('source').onchange=()=>{if(current()==='local')selectService();};
  by('base').oninput=()=>{by('secret').value='';by('secret').placeholder='更换地址后请填写新服务的密钥';};
  by('model').oninput=()=>models[current()]=by('model').value.trim();
  for(const kind of ['test','save','forget'])by(kind).onclick=()=>act(kind);
  by('connect').onclick=async()=>{
    if(!active.bridge){notice('请先勾选连接助手并保存设置。');return;}
    by('native').textContent=await requestWorker({kind:'bridge'});setTimeout(refreshNative,1000);
  };
  by('copy-id').onclick=async()=>{await navigator.clipboard.writeText(chrome.runtime.id);by('copy-id').textContent='已复制';};
  by('sample').onclick=()=>studio.setText('A good translation preserves the voice of the author.');
  by('clear-history').onclick=async()=>{
    if(!clearing){clearing=true;by('clear-history').textContent='确认清空';setTimeout(()=>{clearing=false;by('clear-history').textContent='清空历史';},3500);return;}
    await requestWorker({kind:'clear'});await historyRows();
  };
  for(const cmd of await chrome.commands.getAll()){if(cmd.name==='whole-page')cmd.name='page';
    for(const el of document.querySelectorAll('[id^="key-'+cmd.name+'"]'))el.textContent=cmd.shortcut?.replaceAll('+',' + ')||'未分配';
  }
  render(await requestWorker({kind:'status'}));loaded=true;
  await view();
  chrome.storage.onChanged.addListener(async(c,area)=>{
    if(area!=='local')return;
    if(c.config&&c.config.newValue?.rev!==active.rev&&!by('save').disabled){
      const state=await requestWorker({kind:'status'});
      if(state.rev!==active.rev)render(state);
    }
    if(c.history&&location.hash==='#history')await historyRows();
  });
}
window.addEventListener('hashchange',view);
window.addEventListener('pagehide',()=>{by('secret').value='';studio.clear();clearFile();});
view();init().catch(e=>notice(noteOf(e),true));
