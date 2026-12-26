// Only static paths and textContent are used; the model cannot provide markup.
const PATHS={
  close:'M6 6l12 12M6 18 18 6',min:'M5 12h14',arrow:'M5 12h14m-6-6 6 6-6 6',
  settings:'M4 7h8m4 0h4M4 17h3m4 0h9M12 7a2 2 0 1 1 4 0 2 2 0 1 1-4 0M7 17a2 2 0 1 1 4 0 2 2 0 1 1-4 0',
  copy:'M9 9h11v12H9zM15 6V3H4v13h2',check:'M4 12l5 5L20 6',
  page:'M5 3h14v18H5zM8 7h8m-8 4h8m-8 4h5',translate:'M3 5h10M8 3v2m3 0c-1 6-4 9-8 11m2-8c1 3 3 5 6 7m1 6 4.5-11L21 21m-7-4h5',
  explain:'M12 21a9 9 0 1 0-.01-18A9 9 0 0 0 12 21zM9.3 9a2.8 2.8 0 1 1 4.2 2.4c-1 .6-1.5 1.1-1.5 2.1m0 3v.1',
  polish:'M4 15 16 3l5 5L9 20l-6 1zM13 6l5 5m-2 9h5',
  summary:'M9 6h11M9 12h11M9 18h7M4 6h.2M4 12h.2M4 18h.2',
  reload:'M19 10a7.5 7.5 0 1 0 .1 4M19 5v5h-5',
  swap:'M3 7h17l-4-4m5 14H4l4 4',stop:'M6 6h12v12H6z',spark:'M10 4l2.5 7L19 13l-6.5 2.5L10 22l-2.5-6.5L1 13l6.5-2L10 4zM19 2v6m-3-3h6'
};
function el(parent,tag,cls='',text) {
  const n=document.createElement(tag);
  if(cls)n.className=cls;
  if(text!==undefined)n.textContent=text;
  if(parent)parent.append(n);
  return n;
}
function svg(parent,name,attrs) {
  const item=document.createElementNS('http://www.w3.org/2000/svg',name);
  for(const [key,value] of Object.entries(attrs))item.setAttribute(key,value);
  parent.append(item);return item;
}
function icon(parent,name) {
  const v=svg(parent,'svg',{viewBox:'0 0 24 24',width:18,height:18,fill:'none',stroke:'currentColor','stroke-linecap':'round','stroke-linejoin':'round','stroke-width':1.8,'aria-hidden':'true'});
  svg(v,'path',{d:PATHS[name]});return v;
}
function emblem(parent) {
  const v=svg(parent,'svg',{viewBox:'0 0 96 96','aria-hidden':'true',width:'100%',height:'100%'});
  svg(v,'path',{transform:'scale(.91 .93)',fill:'white','fill-rule':'evenodd',d:'M10 51 24 14Q25 11 28 11H33Q36 11 37 14L51 51Q52 54 49 54H44Q42 54 41 51L38.7 44H22L19.5 51Q18.5 54 16.5 54H12Q9 54 10 51ZM24.5 36H36L30.3 19Z'});
  svg(v,'path',{fill:'none',stroke:'white','stroke-width':'7.4','stroke-linecap':'round','d':'M65 37L67 43M54 48H84M77 49C74 63 63 75 45 82M55 57C60 68 69 76 83 82'});
  return v;
}
function btn(parent,label,style,fn,glyph,only=false) {
  const node=el(parent,'button',style);node.type='button';
  node.title=label;node.setAttribute('aria-label',label);
  if(glyph)icon(node,glyph);
  if(!only)el(node,'span','',label);
  node.addEventListener('click',e=>{
    if(!e.isTrusted||node.disabled)return;
    e.stopPropagation();fn(e);
  });
  return node;
}
function rename(node,text) {
  node.setAttribute('aria-label',text);node.title=text;
  const span=node.querySelector('span');if(span)span.textContent=text;
}
function createTextPane(parent,request,help,info) {
  const pane=el(parent,'div','text-pane');
  const field=el(pane,'div','field');
  const input=el(field,'textarea','input');
  input.setAttribute('aria-label','待处理的文字');
  input.placeholder='选中文字后打开，或在这里粘贴…';
  input.autocomplete='off';input.spellcheck=false;input.rows=3;
  const foot=el(field,'div','field-foot'),count=el(foot,'span','count','0 / 12,000');
  const clear=btn(foot,'清空','link',()=>{setText('');input.focus();});
  const actions=el(pane,'div','text-actions');
  const buttons={};
  for(const [key,title] of Object.entries(TASKS)){
    buttons[key]=btn(actions,title,'task',()=>run(key),key);
    buttons[key].setAttribute('aria-pressed','false');
  }
  const result=el(pane,'div','result');
  result.hidden=true;result.setAttribute('aria-live','polite');
  const meta=el(result,'div','result-head');
  const heading=el(meta,'strong','result-title');
  const tools=el(meta,'div','tools');
  const stop=btn(tools,'停止','link',()=>cancel(true),'stop');
  const regenerate=btn(tools,'重新生成','quiet',()=>run(current,true),'reload',true);
  const copy=btn(tools,'复制','link',copyResult,'copy');
  const retry=btn(tools,'重试','link',()=>run(current,true));
  const config=btn(tools,'去设置','link',help);
  const output=el(result,'div','answer');
  output.tabIndex=0;
  const tip=el(pane,'p','usage',info||'点功能按钮后，所填文字会发送给 DeepSeek，按量计费。');
  const follow=el(pane,'div','hc-follow');
  const question=el(follow,'input');
  question.type='text';question.maxLength=1200;question.placeholder='对这段文字继续提问…';question.setAttribute('aria-label','追问');
  const followBtn=btn(follow,'追问','',askMore,'arrow');
  const followAnswer=el(pane,'div','answer follow-out');
  followAnswer.setAttribute('aria-live','polite');
  const interrupt=btn(pane,'停止追问','link',()=>{cancel();clearFollow();});
  function clearFollow(){
    follow.hidden=followAnswer.hidden=interrupt.hidden=true;
    followAnswer.textContent='';question.value='';followBtn.disabled=false;
  }
  async function askMore(){
    const prompt=question.value.trim();
    if(!prompt||pending)return;
    const id=++epoch;
    const context='原文\n'+input.value+'\n已有回答\n'+output.textContent.slice(0,12000);
    pending=new AbortController();followBtn.disabled=true;interrupt.hidden=false;
    followAnswer.hidden=false;followAnswer.textContent='正在回答…';
    try{
      const answer=await request({kind:'follow',context,prompt},pending.signal,part=>{if(epoch===id)followAnswer.textContent=part;});
      if(id===epoch)followAnswer.textContent=answer;
    }catch(e){if(id===epoch)followAnswer.textContent=noteOf(e);}
    finally{if(id===epoch){pending=null;followBtn.disabled=false;interrupt.hidden=true;}}
  }
  question.addEventListener('keydown',e=>{if(e.isTrusted&&e.key==='Enter'&&!e.isComposing)void askMore();});
  let pending=null,current='translate',epoch=0,timer;
  const cache=new Map();
  function active(action) {
    current=action;
    for(const [id,b] of Object.entries(buttons))b.setAttribute('aria-pressed',String(id===action));
  }
  function show(type,message='',code='') {
    clearFollow();
    follow.hidden=type!=='done'||typeof chrome==='undefined'||!chrome.runtime?.id;
    result.hidden=type==='none';result.dataset.state=type;
    output.textContent=message;
    heading.textContent=type==='busy'?'正在'+TASKS[current]+'…':type==='error'?'未完成':TASKS[current]+'结果';
    stop.hidden=type!=='busy';copy.hidden=regenerate.hidden=type!=='done';
    config.hidden=type!=='error'||!['KEY','AUTH','STORAGE','FORMAT','PERMISSION','LOCAL','PACK','AIONLY','MODEL','CHANGED'].includes(code);
    retry.hidden=type!=='error'||!config.hidden||['SENSITIVE','LENGTH','INVALID'].includes(code);
    for(const b of Object.values(buttons))b.disabled=type==='busy';
    rename(copy,'复制');
    tips();
  }
  function tips() {
    const length=input.value.length;
    count.textContent=length.toLocaleString('en-US')+' / 12,000';
    field.classList.toggle('oversize',length>LIMIT.text);
    clear.hidden=!length;
    tip.hidden=!result.hidden&&result.dataset.state==='done';
  }
  function cancel(notify=false) {
    ++epoch;clearTimeout(timer);
    if(pending)pending.abort();
    pending=null;
    if(notify)show('error',FAULTS.ABORT,'ABORT');
  }
  function invalidate() {
    cancel();cache.clear();active(null);show('none');
  }
  function setText(text) {input.value=text;invalidate();input.scrollTop=0;}
  async function copyResult(){
    const text=output.textContent;
    try {
      if(!navigator.clipboard?.writeText)throw Error();
      await navigator.clipboard.writeText(text);
      rename(copy,'已复制');
    }catch{
      const sel=window.getSelection(),range=document.createRange();
      range.selectNodeContents(output);sel?.removeAllRanges();sel?.addRange(range);
      rename(copy,'请手动复制');
    }
    clearTimeout(timer);timer=setTimeout(()=>rename(copy,'复制'),2100);
  }
  async function run(action,force=false) {
    if(pending||!Object.hasOwn(TASKS,action))return;
    const text=input.value;
    if(!text.trim()){input.focus();return;}
    active(action);
    if(!force&&cache.has(action)){show('done',cache.get(action));return;}
    const job={kind:'text',action,text};
    const id=++epoch;
    try{
      checkJob(job);
      pending=new AbortController();show('busy');
      const reply=await request(job,pending.signal,partial=>{if(id===epoch&&pending){output.textContent=partial;output.scrollTop=output.scrollHeight;}});
      if(id!==epoch||input.value!==text)return;
      if(typeof reply!=='string'||!reply.trim())throw fault('PARTIAL');
      cache.set(action,reply);show('done',reply);
    }catch(e){
      if(id===epoch)show('error',noteOf(e),safeCode(e));
    }finally{if(id===epoch)pending=null;}
  }
  function key(e){
    if(!e.isTrusted||!(e.ctrlKey||e.metaKey)||e.altKey)return;
    const action=e.key==='Enter'?current||'translate':Object.keys(TASKS)[Number(e.key)-1];
    if(action){e.preventDefault();e.stopPropagation();run(action);}
  }
  input.addEventListener('input',invalidate);
  input.addEventListener('keydown',key);
  setText('');
  return {pane,tip,input,setText,clear:()=>setText(''),cancel,run,focus:()=>input.focus({preventScroll:true})};
}
