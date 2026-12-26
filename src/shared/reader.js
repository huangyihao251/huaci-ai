// Each page gets one isolated UI. Nothing is attached to the page's window object.
function readSelectedText() {
  try {
    const activeEl=document.activeElement;
    if(activeEl?.matches('input[type=password],input[type=hidden]')||activeEl&&['disc','circle','square'].includes(getComputedStyle(activeEl).webkitTextSecurity))return '';
    if(activeEl&&(activeEl.tagName==='TEXTAREA'||(activeEl.tagName==='INPUT'&&!/^(password|hidden)$/i.test(activeEl.type||'')))){
      if(activeEl.closest('[data-huaci-reader]'))return '';
      const s=activeEl.selectionStart,e=activeEl.selectionEnd;
      if(typeof s==='number'&&typeof e==='number'&&e>s)return activeEl.value.slice(s,e).trim().slice(0,LIMIT.text+1);
    }
    const selection=window.getSelection();
    if(!selection?.rangeCount||selection.isCollapsed)return '';
    for(const n of [selection.anchorNode,selection.focusNode]) {
      const parent=n?.nodeType===1?n:n?.parentElement;
      if(parent?.closest('[data-huaci-reader],input[type="password"]'))return '';
    }
    return selection.toString().trim().slice(0,LIMIT.text+1);
  }catch{return '';}
}
function installReaderStyles(shadow) {
  try{
    const sheet=new CSSStyleSheet();
    sheet.replaceSync(READER_STYLE);
    shadow.adoptedStyleSheets=[sheet];
    if(shadow.adoptedStyleSheets.length)return;
  }catch{}
  const style=el(shadow,'style');style.textContent=READER_STYLE;
}
function mountReader(env) {
  const mobile=!!env.settings;
  const host=el(null,'div');
  host.setAttribute('data-huaci-reader','3');
  host.setAttribute('translate','no');
  const put=(key,value)=>host.style.setProperty(key,value,'important');
  for(const [k,v] of Object.entries({all:'initial',display:'block',position:'fixed',width:'max-content',height:'auto',
    visibility:'visible','z-index':'2147483647',opacity:'1',direction:'ltr',transform:'none','pointer-events':'auto',
    'color-scheme':'light dark',isolation:'isolate',margin:'0',padding:'0',border:'0'}))put(k,v);
  const root=host.attachShadow({mode:'closed'});
  installReaderStyles(root);
  const ui=el(root,'div','hc-ui reader');
  const float=btn(ui,'打开划词 AI','floating mark',floatClick,null,true);
  emblem(float);
  const box=el(ui,'section','box');box.hidden=true;
  box.setAttribute('aria-label','划词 AI 阅读助手');box.setAttribute('role','dialog');
  box.tabIndex=-1;
  const main=el(box,'div','main');
  const top=el(main,'div','top');
  emblem(el(top,'div','mark'));
  const meta=el(top,'div','meta');el(meta,'div','name',PRODUCT);
  const subtitle=el(meta,'div','sub',env.label||'DeepSeek Flash');
  const controls=el(top,'div','buttons');
  const prefs=btn(controls,'密钥与设置','quiet',help,'settings',true);
  btn(controls,'收起','quiet',minimize,'min',true);
  btn(controls,'关闭并清空','quiet',close,'close',true);
  const flow=el(main,'div','flow');
  const textUI=createTextPane(flow,env.request,help,env.info);
  const divider=el(flow,'div','bottom-line');
  el(divider,'span','hint',env.shortcut?'整页快捷键  '+env.shortcut.replace(/\+/g,' + '):'仅在主动操作时处理');
  if(env.capture)btn(divider,'截图','link',async()=>{
    host.style.setProperty('visibility','hidden','important');
    try{await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));await env.capture();}
    catch{subtitle.textContent=FAULTS.CAPTURE;}
    finally{host.style.setProperty('visibility','visible','important');}
  });
  const pageBtn=btn(divider,'翻译整页','page-btn primary',()=>pageCommand(false),'page');
  const setup=el(main,'div','config');setup.hidden=true;
  const pager=el(box,'div','pager');
  const head=el(pager,'div','progress-row');
  emblem(el(head,'div','mark'));
  const desc=el(head,'div','progress-text');desc.setAttribute('aria-live','polite');
  const title=el(desc,'div','progress-title'),summary=el(desc,'div','summary-line');
  btn(head,'收起翻译进度','quiet',minimize,'min',true);
  btn(head,'恢复原文并关闭','quiet',close,'close',true);
  const rail=el(pager,'div','progress-rail'),fill=el(rail,'div','progress-bar');
  rail.setAttribute('role','progressbar');rail.setAttribute('aria-label','整页翻译进度');
  const controlsPage=el(pager,'div','pager-actions');
  let current='text',engine=null,dead=false,drag=null,skipClick=false,dragReset=0,lastSelection='';
  let side='right',ratio=.72,lastURL=location.href.split('#')[0],watch=null,generation=0;
  const samePage=()=>!dead&&host.isConnected&&lastURL===location.href.split('#')[0]&&env.valid();
  function layout() {
    if(dead)return;
    const vp=window.visualViewport;
    const height=vp?.height||innerHeight;
    const visibleBottom=Math.max(0,innerHeight-height-(vp?.offsetTop||0));
    if(box.hidden) {
      const topPos=Math.max(7,Math.min(height-58,height*ratio-24))+(vp?.offsetTop||0);
      put('top',topPos+'px');put('bottom','auto');
      put('right',side==='right'?'max(12px,env(safe-area-inset-right,0px))':'auto');
      put('left',side==='left'?'max(12px,env(safe-area-inset-left,0px))':'auto');
    }else{
      put('top','auto');put('left','auto');
      put('right',innerWidth<=550?'10px':'18px');
      put('bottom','calc('+visibleBottom+'px + max('+(innerWidth<=550?'10px':'18px')+', env(safe-area-inset-bottom,0px)))');
      box.style.setProperty('--free',Math.max(130,height-45)+'px');
    }
  }
  function switchTo(view) {
    current=view;
    box.hidden=false;float.hidden=true;
    setup.hidden=view!=='setup';flow.hidden=view!=='text';prefs.hidden=view==='setup';
    main.hidden=view==='page';pager.hidden=view!=='page';
    box.classList.toggle('compact',view==='page');
    subtitle.textContent=view==='setup'?'密钥与本机设置':env.label||'DeepSeek Flash';
    rename(pageBtn,engine?'查看整页翻译':'翻译整页');
    box.scrollTop=0;layout();watchLocation();
  }
  function selection(text) {
    if(text && text!==textUI.input.value)textUI.setText(text);
    switchTo('text');
    if(!mobile&&!text)textUI.focus();
  }
  function minimize() {
    if(dead)return;
    box.hidden=true;float.hidden=false;layout();selectionIndicator();
  }
  function close() {
    generation++;
    if(engine){engine.destroy();engine=null;}
    textUI.clear();setup.replaceChildren();lastSelection='';
    current='text';float.dataset.working='false';
    if(watch){clearInterval(watch);watch=null;}
    if(mobile)minimize();else dispose();
  }
  function dispose(){
    if(dead)return;
    dead=true;generation++;
    engine?.destroy();engine=null;textUI.clear();clearInterval(watch);clearTimeout(dragReset);
    window.removeEventListener('resize',layout);
    window.visualViewport?.removeEventListener('resize',layout);
    window.visualViewport?.removeEventListener('scroll',layout);
    document.removeEventListener('selectionchange',selectionIndicator);
    window.removeEventListener('pagehide',leaving);
    host.remove();
  }
  function leaving(){close();}
  function watchLocation() {
    if(watch)return;
    watch=setInterval(()=>{
      if(dead)return;
      if(!env.valid()||!host.isConnected){dispose();return;}
      if(!samePage()) {close();lastURL=location.href.split('#')[0];}
    },1100);
  }
  function help() {
    if(!mobile){env.help();return;}
    switchTo('setup');
    const id=++generation;
    setup.replaceChildren();
    env.settings(setup,()=>{if(id===generation)selection('');},()=>generation===id&&!dead);
  }
  async function open(mode,explicit='',action='translate') {
    if(dead)return;
    if(!samePage()){
      if(engine){engine.destroy();engine=null;}
      textUI.clear();lastSelection='';lastURL=location.href.split('#')[0];
    }
    const text=explicit||readSelectedText();
    if(mode==='help')return help();
    if(mode==='selection'||(mode==='auto'&&text)||mode==='quick'){
      selection(text);
      if(text)void textUI.run(action);
      return;
    }
    pageCommand(true);
  }
  async function pageCommand(toggle) {
    if(dead)return;
    const collapsed=box.hidden||current!=='page';
    switchTo('page');
    if(engine) {
      if(!toggle||collapsed)return;
      if(engine.phase==='ready')engine.swap();
      else if(engine.busy())engine.stop();
      else if(engine.phase!=='confirm')await engine.start();
      return;
    }
    engine=createPageEngine(env.request,renderPage,samePage,env.style,env.service);
    await engine.start();
  }
  function renderPage(s) {
    if(dead)return;
    const run=s.phase==='running',reading=run||s.phase==='scan';
    const value=s.total?Math.floor(s.done*100/s.total):0;
    float.dataset.working=String(reading);pager.dataset.phase=s.phase;
    rail.hidden=!reading;fill.style.width=(run?value:6)+'%';
    rail.setAttribute('aria-valuenow',String(value));
    const action=(name,cb,glyph,style='')=>btn(controlsPage,name,style,cb,glyph);
    controlsPage.replaceChildren();
    if(reading){
      title.textContent=run?'正在翻译  '+value+'%':'正在读取网页…';
      summary.textContent=run?'已完成 '+s.done+' / '+s.total+' 段':'跳过输入框、代码和隐藏内容';
      action('停止',()=>engine?.stop(),'stop');
    }else if(s.phase==='ready'){
      title.textContent=s.showing?(s.dual?'双语对照':'仅看译文'):'正在看原文';
      summary.textContent=s.unchanged?'没有新增的外文':'已翻译 '+s.places+' 处 · 切换不重复请求';
      action(s.dual?'仅译文':'双语',()=>engine?.mode(!s.dual),'page');
      action('补翻',()=>engine?.start(),'reload');
      action(s.showing?'看原文':'看译文',()=>engine?.swap(),'swap','primary');
    }else if(s.phase==='confirm'){
      title.textContent='确认翻译长网页';
      summary.textContent='约 '+s.chars.toLocaleString('zh-CN')+' 个字符，共 '+s.batches+' 批。使用 '+(env.label||'DeepSeek')+'。';
      action('取消',close);action('确认翻译',()=>engine?.start(true),'page','primary');
    }else if(s.phase==='empty'){
      title.textContent='没有找到需要翻译的文字';
      summary.textContent='已是中文、图片、输入框和代码会跳过。';
      action('重新扫描',()=>engine?.start(),'reload');
    }else if(s.phase==='paused'){
      title.textContent='已停止翻译';
      summary.textContent='已完成的部分保留在本页。';
      action('继续',()=>engine?.start(),'arrow','primary');
    }else{
      title.textContent='翻译未完成';summary.textContent=s.message;
      action('设置',help,'settings');action('重试',()=>engine?.start(),'reload','primary');
    }
    if(!reading&&!['confirm','error'].includes(s.phase)) {
      const pick=action('划词',()=>selection(readSelectedText()),'translate');
      controlsPage.prepend(pick);
    }
  }
  function selectionIndicator(){
    if(!box.hidden||dead)return;
    let selected=false;
    try{const range=window.getSelection();selected=!!range?.rangeCount&&!range.isCollapsed;}catch{}
    float.dataset.selected=String(selected);
  }
  async function floatClick(){
    if(skipClick){skipClick=false;return;}
    const text=lastSelection||readSelectedText();lastSelection='';
    if(mobile&&!engine) {
      const id=generation;
      let configured=false;
      try{configured=await env.configured();}catch{}
      if(dead||id!==generation)return;
      if(!configured){
        if(text)textUI.setText(text);
        return help();
      }
    }
    if(text){selection(text);if(env.quick)void textUI.run('translate');return;}
    if(current==='setup'&&setup.children.length&&env.isSetupLocation?.())return switchTo('setup');
    if(engine&&current==='page')return switchTo('page');
    if(mobile&&!textUI.input.value&&env.isSetupLocation())return help();
    selection('');
  }
  float.addEventListener('pointerdown',e=>{
    if(!e.isTrusted||!e.isPrimary||e.button!==0)return;
    skipClick=false;lastSelection=readSelectedText();
    drag={x:e.clientX,y:e.clientY,id:e.pointerId};
    try{float.setPointerCapture(e.pointerId);}catch{}
  });
  float.addEventListener('mousedown',e=>e.preventDefault());
  float.addEventListener('pointermove',e=>{
    if(!drag||e.pointerId!==drag.id)return;
    if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>7)skipClick=true;
    if(!skipClick)return;
    side=e.clientX<innerWidth/2?'left':'right';
    ratio=Math.max(.05,Math.min(.94,e.clientY/(window.visualViewport?.height||innerHeight)));
    layout();
  });
  function endDrag(){drag=null;clearTimeout(dragReset);dragReset=setTimeout(()=>{skipClick=false;lastSelection='';},650);}
  float.addEventListener('pointerup',endDrag);float.addEventListener('pointercancel',endDrag);
  ui.addEventListener('keydown',e=>{
    e.stopPropagation();
    if(e.isTrusted&&e.key==='Escape'){e.preventDefault();if(box.hidden)close();else minimize();}
  });
  for(const name of ['input','keyup','change','copy','paste','pointerdown','mouseup','mousedown'])ui.addEventListener(name,e=>e.stopPropagation());
  document.documentElement.append(host);
  window.addEventListener('resize',layout,{passive:true});
  window.visualViewport?.addEventListener('resize',layout,{passive:true});
  window.visualViewport?.addEventListener('scroll',layout,{passive:true});
  document.addEventListener('selectionchange',selectionIndicator,{passive:true});
  window.addEventListener('pagehide',leaving);
  minimize();
  return {open,dispose,valid:samePage};
}
