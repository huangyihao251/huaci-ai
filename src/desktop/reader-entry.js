if(!/^https?:$/.test(location.protocol)||window.top!==window||!document.body||document.contentType==='application/pdf')return false;
const SLOT='__huaci_v3_reader__';
if(!globalThis[SLOT]){
  globalThis[SLOT]=true;
  let reader,revision,trigger,chosen='',timer,subtitles,auto=false,ignored='',dragging=false;
  const config=()=>requestWorker({kind:'prefs'});
  const clearTrigger=()=>{clearTimeout(timer);trigger?.remove();trigger=null;chosen='';};
  function hint(){
    clearTrigger();
    if(!auto||dragging||!chrome.runtime?.id)return;
    const t=readSelectedText();
    if(!t){ignored='';return;}
    if(t===ignored||hasSecret(t)||t.length>LIMIT.text)return;
    let r=null;
    const sel=window.getSelection();
    if(sel?.rangeCount){
      const rects=sel.getRangeAt(0).getClientRects();
      r=rects[rects.length-1]||sel.getRangeAt(0).getBoundingClientRect();
    }
    if(!r||(!r.height&&!r.width)){
      const ae=document.activeElement;
      if(ae&&(ae.tagName==='TEXTAREA'||ae.tagName==='INPUT'))r=ae.getBoundingClientRect();
    }
    if(!r||!r.height||r.bottom<0||r.top>innerHeight)return;
    const host=trigger=el(null,'div');
    host.setAttribute('data-huaci-toolbar','');host.setAttribute('translate','no');
    host.style.cssText='all:initial!important;position:fixed!important;z-index:2147483647!important;left:'+Math.max(5,Math.min(r.right-20,innerWidth-255))+'px!important;top:'+Math.max(5,r.bottom+46>innerHeight?r.top-40:r.bottom+7)+'px!important';
    const root=host.attachShadow({mode:'closed'});installReaderStyles(root);
    const top=el(root,'div','hc-ui');
    chosen=t;
    top.classList.add('hc-choices');
    for(const [action,label] of Object.entries(TASKS)){
      const b=btn(top,label,action==='translate'?'primary':'',()=>{
        const text=ignored=chosen;clearTrigger();
        if(text)void open({mode:'quick',selection:text,action});
      },action==='translate'?'translate':null);
      b.addEventListener('mousedown',e=>e.preventDefault());
    }
    document.documentElement.append(host);
  }
  function queue(delayMs=140){
    if(!auto||dragging)return;
    clearTimeout(timer);
    timer=setTimeout(hint,delayMs);
  }
  document.addEventListener('mousedown',e=>{
    if(e.button===0&&!e.composedPath().includes(trigger)){dragging=true;clearTrigger();}
  },true);
  document.addEventListener('mouseup',()=>{
    if(!dragging)return;
    dragging=false;ignored='';
    queue(50);
  },true);
  document.addEventListener('selectionchange',()=>{if(!dragging)queue(180);});
  window.addEventListener('blur',()=>{dragging=false;clearTrigger();});
  window.addEventListener('scroll',clearTrigger,{passive:true});
  window.addEventListener('resize',clearTrigger,{passive:true});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')clearTrigger();});
  window.addEventListener('pagehide',()=>{subtitles?.();subtitles=null;clearTrigger();});
  async function open(message){
    const p=await config();auto=!!p.hover;
    const request=desktopRequest(p);
    if(message.mode==='subtitles'){
      if(subtitles){subtitles();subtitles=null;return;}
      subtitles=captionReader(request,()=>{subtitles=null;});return;
    }
    if(!reader?.valid()||revision!==p.rev){
      reader?.dispose();revision=p.rev;
      reader=mountReader({request,shortcut:message.shortcut,valid:()=>!!chrome.runtime?.id,style:p.style,service:p.service,
        capture:()=>requestWorker({kind:'capture'}),label:SERVICES[p.service].label,info:SERVICES[p.service].info,
        help:()=>requestWorker({kind:'help'}).catch(()=>{})});
    }
    clearTrigger();reader.open(message.mode,message.selection,message.action);
  }
  chrome.runtime.onMessage.addListener((message,sender,reply)=>{
    if(sender.id!==chrome.runtime.id||sender.tab||message?.intent!=='open-reader')return;
    open(message).then(()=>reply({opened:true}),()=>reply({opened:false}));return true;
  });
  if(typeof ipcRenderer!=='undefined')chrome.runtime.onMessage.addListener(m=>{
    if(m.intent==='preview'){
      const t=readSelectedText();
      ipcRenderer.send('preview',t.length<=LIMIT.text&&!hasSecret(t)?t:'');
    }
  });
  const refreshHover=()=>config().then(p=>{auto=!!p.hover;if(!auto)clearTrigger();}).catch(()=>{});
  refreshHover();
  chrome.runtime.onMessage.addListener(m=>{if(m?.intent==='huaci-prefs')void refreshHover();});
}
return true;
