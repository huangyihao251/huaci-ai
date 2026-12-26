if(window.top!==window||location.protocol!=='https:'||document.contentType==='application/pdf')return;
const KEY_SLOT='huaci.personal.key.v2',FLAG_SLOT='huaci.key.ready.v2';
const DOCS='https://api-docs.deepseek.com';
const setupURL=DOCS+'/zh-cn/#huaci-setup';
const isDocs=()=>location.origin===DOCS;
const isSetupLocation=()=>isDocs()&&location.hash==='#huaci-setup';
function manager() {
  if(typeof GM==='undefined'||['getValue','setValue','deleteValue','xmlHttpRequest'].some(k=>typeof GM[k]!=='function'))throw fault('UNSUPPORTED');
  return GM;
}
async function stored(name,fallback) {
  const gm=manager();
  try{return await gm.getValue(name,fallback);}catch{throw fault('STORAGE');}
}
async function saveMobile(value) {
  const gm=manager();
  try{
    if(value){
      await gm.setValue(KEY_SLOT,value);
      await gm.setValue(FLAG_SLOT,true);
    }else{
      await gm.deleteValue(KEY_SLOT);await gm.deleteValue(FLAG_SLOT);
    }
  }catch{throw fault('STORAGE');}
}
function managerTransport(req,signal) {
  return new Promise((resolve,reject)=>{
    const gm=manager();
    let task,settled=false,timer;
    const finish=(err,result)=>{
      if(settled)return;settled=true;
      clearTimeout(timer);signal?.removeEventListener('abort',abort);
      if(err)reject(err);else resolve(result);
    };
    function abort(){
      finish(fault('ABORT'));try{task?.abort?.();}catch{}
    }
    function loaded(res) {
      try {
        const redirected=res.finalUrl||res.responseURL;
        if(redirected&&new URL(redirected).origin!==new URL(req.url).origin)return finish(fault('NETWORK'));
        const text=typeof res.responseText==='string'?res.responseText:res.response;
        finish(null,{status:res.status,text});
      }catch{finish(fault('NETWORK'));}
    }
    if(signal?.aborted)return abort();
    signal?.addEventListener('abort',abort,{once:true});
    timer=setTimeout(()=>{finish(fault('TIMEOUT'));try{task?.abort?.();}catch{}},90000);
    try{
      task=gm.xmlHttpRequest({
        url:req.url,method:req.method,headers:req.headers,...(req.body?{data:req.body}:{}),
        anonymous:true,timeout:88000,responseType:'text',redirect:'error',
        onload:loaded,onabort:()=>finish(fault('ABORT')),onerror:()=>finish(fault('NETWORK')),
        ontimeout:()=>finish(fault('TIMEOUT'))
      });
      // Some managers implement callbacks, others an abortable Promise, some both.
      if(task&&typeof task.then==='function'){
        (async()=>{try{const res=await task;if(res&&!settled)loaded(res);}catch{finish(fault('NETWORK'));}})();
      }
    }catch{finish(fault('NETWORK'));}
  });
}
let mobileService='deepseek';
const MOBILE_SERVICE='huaci.service.v3';
async function mobileRequest(job,signal,emit){
  if(mobileService==='memory'&&job.kind!=='test')return memoryTranslate(job,cleanPrefs({service:'memory'}),signal,managerTransport,emit);
  return mobileDeep(job,signal);
}
const mobileDeep=createClient(()=>stored(KEY_SLOT,''),managerTransport);
function settings(panel,back,current) {
  const here=isDocs();
  const h=el(panel,'h2','','设置 DeepSeek');
  const intro=el(panel,'p','','使用你自己的 API 密钥。点功能按钮后，所选内容才会发送给 DeepSeek，按量计费。');
  const note=el(panel,'div','config-detail','正在检查脚本管理器…');note.setAttribute('role','status');
  const actions=el(panel,'div','stack');
  const caption=el(panel,'p','');
  function status(text,bad=false){note.textContent=text;note.classList.toggle('bad',bad);}
  function lock(locked){for(const b of actions.querySelectorAll('button'))b.disabled=locked;}
  async function update() {
    let hasKey;
    try{hasKey=await stored(FLAG_SLOT,false);}catch(e){
      if(current()){status(noteOf(e),true);btn(actions,'返回小窗','',back);}
      return;
    }
    if(!current())return;
    actions.replaceChildren();
    h.textContent=hasKey?'密钥已保存':'连接 DeepSeek';
    status(hasKey?'已在此脚本管理器中保存。可检查连接或更换密钥。':'没有保存密钥。请使用自己的 DeepSeek API 密钥。');
    const choose=async id=>{
      await manager().setValue(MOBILE_SERVICE,id);mobileService=id;
      location.reload();
    };
    if(mobileService==='memory'){
      h.textContent='MyMemory 免费翻译';intro.textContent='仅发送公开文字，服务有每日配额。解释、润色、总结需切换 DeepSeek。';
      status('MyMemory 已启用。');
    }
    btn(actions,mobileService==='memory'?'切换 DeepSeek':'使用 MyMemory（免费在线翻译）','',()=>{
      if(mobileService==='memory'||window.confirm('启用后翻译文字将发送到 MyMemory，请勿使用敏感内容。切换服务会刷新当前网页，继续吗？'))void choose(mobileService==='memory'?'deepseek':'memory');
    });
    if(here){
      intro.textContent='只在 DeepSeek 官方文档域名下设置。点下方按钮后，在浏览器弹出的输入框粘贴，内容会明文显示，请注意遮挡。';
      btn(actions,hasKey?'更换密钥':'输入并保存密钥','primary',async()=>{
        if(!isDocs()||!current())return;
        try{
          // A native prompt keeps the key out of page DOM, input and paste events.
          const raw=window.prompt('划词 AI · 粘贴你自己的 DeepSeek API 密钥。保存到脚本管理器，输入内容可见。');
          if(raw===null)return;
          const key=checkKey(raw);
          lock(true);await saveMobile(key);
          if(current()){await update();status('已保存。回到要翻译的网页，轻点「A 文」即可使用。');}
        }catch(e){status(noteOf(e),true);}finally{lock(false);}
      });
      caption.textContent='密钥保存在脚本管理器的专用存储中，未另加密。请用个人设备，不要导出脚本数据或分享管理器备份。';
    }else{
      const link=el(actions,'a','setup-link',hasKey?'前往更换密钥':'前往设置密钥');
      link.href=setupURL;link.target='_blank';link.rel='noopener noreferrer';link.referrerPolicy='no-referrer';
      caption.textContent='将打开 api-docs.deepseek.com。若没有自动显示设置，轻点「A 文」后选右上角设置。请勿在其他网页填写密钥。';
    }
    if(hasKey){
      btn(actions,'检查连接','',async()=>{
        lock(true);status('正在向 DeepSeek 查询模型列表…');
        try{await mobileRequest({kind:'test'});status('密钥可访问 Flash 模型。没有发送网页文字，也没有查询余额。');}
        catch(e){status(noteOf(e),true);}finally{lock(false);}
      });
      const del=btn(actions,'移除密钥','danger',async()=>{
        if(!del.dataset.confirm){del.dataset.confirm='true';rename(del,'确认移除');return;}
        try{lock(true);await saveMobile(null);await update();}
        catch(e){status(noteOf(e),true);}finally{lock(false);}
      });
    }
    btn(actions,'返回小窗','link',back);
  }
  update();
}
async function bootMobile() {
  mobileService=await stored(MOBILE_SERVICE,'deepseek').catch(()=>'deepseek');
  if(!document.body)return;
  const reader=mountReader({
    style:'dual',label:SERVICES[mobileService].label,info:SERVICES[mobileService].info,request:mobileRequest,valid:()=>true,settings,isSetupLocation,
    configured:()=>mobileService==='memory'||stored(FLAG_SLOT,false)
  });
  if(isSetupLocation())reader.open('help');
  window.addEventListener('hashchange',()=>{if(isSetupLocation())reader.open('help');});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bootMobile,{once:true});else bootMobile();
