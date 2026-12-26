// Refactored from the Windows reader. These records never leave the current document.
const EXCLUDE = [
  'script','style','noscript','template','pre','code','kbd','samp','var','math','svg','canvas','object','embed',
  'input','textarea','select','option','datalist','[contenteditable]:not([contenteditable="false"])',
  '[role="textbox"]','[role="searchbox"]','[role="combobox"]','[aria-hidden="true"]',
  '[hidden]','[inert]','[translate="no"]','.notranslate','[data-no-translate]','[data-huaci-toolbar]',
  '.monaco-editor','.CodeMirror','.cm-editor','.ace_editor','[data-huaci-reader]'
].join(',');
function eligible(text) {
  if(!text||!/\p{L}/u.test(text)||hasSecret(text))return false;
  if(/^(?:https?:\/\/|www\.|mailto:|tel:)\S+$/i.test(text)||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text))return false;
  const han=(text.match(/\p{Script=Han}/gu)||[]).length;
  if(!han||/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(text))return true;
  return (text.match(/\p{L}/gu)||[]).length-han>=Math.max(12,han*2);
}
function splitText(text) {
  const parts=[];
  function add(raw) {
    const key=raw.trim();
    if(!eligible(key)){parts.push({raw});return;}
    const i=raw.indexOf(key);
    if(i)parts.push({raw:raw.slice(0,i)});
    parts.push({key});
    if(i+key.length<raw.length)parts.push({raw:raw.slice(i+key.length)});
  }
  while(text.length>LIMIT.item) {
    const head=text.slice(0,LIMIT.item);
    let k=Math.max(...['. ','! ','? ','\n','。','！','？'].map(x=>head.lastIndexOf(x)))+1;
    if(k<800)k=head.lastIndexOf(' ')+1;
    if(k<800)k=LIMIT.item-(/[\uD800-\uDBFF]/.test(head.slice(-1))?1:0);
    add(text.slice(0,k));text=text.slice(k);
  }
  if(text)add(text);
  return parts;
}
function makeBatches(strings,maxCount=20,maxChars=1800) {
  let batch=[],size=0,chars=0;
  const queue=[];
  for(const key of strings) {
    if(batch.length&&(batch.length>=maxCount||size+key.length>maxChars)){queue.push(batch);batch=[];size=0;}
    batch.push(key);size+=key.length;chars+=key.length;
  }
  if(batch.length)queue.push(batch);
  return {queue,chars};
}
const BLOCK_TAGS='p,h1,h2,h3,h4,h5,h6,li,td,th,figcaption,blockquote,dd,dt,summary';
const NESTED_BLOCKS='p,div,ul,ol,table,section,article,header,footer,nav,aside,blockquote,h1,h2,h3,h4,h5,h6';
function findDualHost(e){
  const semantic=e.closest(BLOCK_TAGS);
  if(semantic&&!semantic.querySelector(NESTED_BLOCKS))return semantic;
  const block=e.closest('div,p,h1,h2,h3,h4,h5,h6,li,td,th,figcaption,blockquote,dd,dt,summary,article,section');
  if(block&&!block.querySelector(NESTED_BLOCKS)){
    const cs=block.ownerDocument.defaultView?.getComputedStyle(block);
    if(cs&&(cs.display==='block'||cs.display==='list-item'||cs.display==='table-cell'))return block;
  }
  return e;
}
function createPageEngine(request,onState,isCurrent,style='only',service='') {
  // Keep source DOM nodes and event handlers alive. Only remove our own translations.
  let dual=style==='dual';
  const groups=new Map();
  function removeNotes(){
    for(const g of groups.values())g.note.remove();
    groups.clear();
  }
  function note(r){
    const e=r.node.parentElement;
    if(!e||e.closest('title,option,select,button,textarea,svg,math,input,pre,code,[role="button"],[role="tab"],[role="menuitem"]'))return;
    const parent=findDualHost(e);
    const pcs=parent.ownerDocument.defaultView?.getComputedStyle(parent);
    const isFlexRow=pcs&&/flex|grid/.test(pcs.display)&&(!pcs.flexDirection||pcs.flexDirection.startsWith('row'));
    const isInlineBox=pcs&&pcs.display==='inline';
    const asInline=isFlexRow||isInlineBox||parent===e&&!parent.matches(BLOCK_TAGS+',div');
    const key=asInline?r.node:parent;
    let group=groups.get(key);
    if(!group){
      const note=e.ownerDocument.createElement('span');
      note.setAttribute('data-huaci-translation','');note.setAttribute('translate','no');
      note.lang='zh-CN';note.dir='auto';
      note.style.cssText=asInline
        ?'all:revert;display:inline;font:inherit;font-size:0.93em;letter-spacing:normal;line-height:1.6;opacity:.86;color:inherit;margin-left:.45em;padding-left:.42em;border-left:2px solid #8e93f3'
        :'all:revert;display:block;font:inherit;font-size:0.94em;letter-spacing:normal;line-height:1.7;opacity:.88;white-space:pre-wrap;overflow-wrap:anywhere;color:inherit;margin:.28em 0 .1em;padding-left:.55em;border-left:2px solid #8e93f3';
      group={note,items:new Set()};groups.set(key,group);
    }
    group.items.add(r);
    const live=Array.from(group.items).filter(valid);
    if(!live.length){group.note.remove();groups.delete(key);return;}
    group.note.textContent=live.sort((a,b)=>a.node.compareDocumentPosition(b.node)&4?-1:1).map(x=>x.translated.trim()).join(' ');
    if(!group.note.isConnected){
      if(asInline)r.node.after(group.note);else parent.append(group.note);
    }
  }
  const records=new Map(),cache=new Map();
  let phase='idle',showing=true,controller=null,epoch=0,done=0,total=0,closed=false,approval=null;
  const busy=()=>phase==='scan'||phase==='running';
  const valid=r=>{
    if(!r.node.isConnected||r.node.data!==r.current)return false;
    try {
      const win=r.node.ownerDocument.defaultView;
      return !!win && win.document===r.node.ownerDocument && (win===window||win.frameElement?.isConnected);
    }catch{return false;}
  };
  function write(r,text) {
    if(!valid(r))return;
    if(r.current!==text){r.node.data=text;r.current=text;}
  }
  function render(r) {
    if(!r.translated) {
      if(r.parts.some(p=>p.key&&!cache.has(p.key)))return;
      r.translated=r.parts.map(p=>p.key?cache.get(p.key):p.raw).join('');
    }
    if(showing&&valid(r)){
      if(dual){write(r,r.original);note(r);}else write(r,r.translated);
    }
  }
  function state(next,info={}) {
    phase=next;
    if(!closed)onState({phase,showing,dual,done,total,...info});
  }
  function ready(extra={}) {
    let places=0;
    for(const r of records.values())if(valid(r)&&r.translated)places++;
    if(!places)return state('empty');
    state('ready',{places,...extra});
  }
  function paint(translated) {
    showing=translated;removeNotes();
    for(const [node,r] of records) {
      if(!valid(r))records.delete(node);
      else if(showing&&r.translated)render(r);else write(r,r.original);
    }
  }
  function mode(value){if(!busy()&&!closed){dual=value;paint(true);ready();}}
  function swap() {if(!busy()&&!closed){paint(!showing);ready();}}
  function stop() {
    if(closed)return;
    epoch++;controller?.abort();controller=null;
    approval=null;state('paused');
  }
  function destroy() {
    if(closed)return;
    closed=true;epoch++;controller?.abort();controller=null;
    paint(false);records.clear();cache.clear();approval=null;
  }
  function current(id) {
    return !closed&&epoch===id&&isCurrent();
  }
  function visible(el) {
    if(el.matches(EXCLUDE)||el.isContentEditable)return false;
    const style=el.ownerDocument.defaultView.getComputedStyle(el);
    return style.display!=='none'&&style.visibility!=='hidden'&&style.visibility!=='collapse'&&
      style.contentVisibility!=='hidden'&&style.opacity!=='0'&&(!style.webkitTextSecurity||style.webkitTextSecurity==='none');
  }
  function usable(r) {
    if(!valid(r))return false;
    const el=r.node.parentElement;
    if(!el)return !!r.node.parentNode?.host;
    if(el.tagName==='TITLE')return true;
    if(el.closest(EXCLUDE)||el.isContentEditable)return false;
    for(let ancestor=el;ancestor;ancestor=ancestor.parentElement)if(!visible(ancestor))return false;
    return true;
  }
  async function scan(id) {
    const needed=new Map(),docs=new Set(),stack=[document.body];
    let steps=0,stamp=performance.now();
    function add(node) {
      let r=records.get(node);
      if(!r||!valid(r)) {
        records.delete(node);
        const original=node.data;
        if(!eligible(original.trim()))return;
        const parts=splitText(original);
        if(!parts.some(p=>p.key))return;
        r={node,original,current:original,parts,translated:''};
        records.set(node,r);
      }
      render(r);
      for(const p of r.parts)if(p.key&&!cache.has(p.key)) {
        if(!needed.has(p.key))needed.set(p.key,new Set());
        needed.get(p.key).add(r);
      }
    }
    for(const [n,r] of records)if(!valid(r))records.delete(n);
    while(stack.length) {
      if(++steps%160===0&&performance.now()-stamp>=9){
        await new Promise(resolve=>setTimeout(resolve,0));
        if(!current(id))return null;stamp=performance.now();
      }
      const n=stack.pop();
      if(!n?.isConnected)continue;
      if(n.nodeType===3){add(n);continue;}
      if(n.nodeType===1) {
        if(!visible(n))continue;
        if(n.tagName==='BODY'&&!docs.has(n.ownerDocument)) {
          docs.add(n.ownerDocument);
          const title=n.ownerDocument.querySelector('head>title');
          if(title?.childNodes.length===1&&title.firstChild.nodeType===3)add(title.firstChild);
        }
        if(n.tagName==='IFRAME'||n.tagName==='FRAME'){
          try{const doc=n.contentDocument;if(doc?.body&&!docs.has(doc))stack.push(doc.body);}catch{}
          continue;
        }
        if(n.shadowRoot)stack.push(n.shadowRoot);
        if(n.tagName==='DETAILS'&&!n.open){
          const caption=n.querySelector(':scope > summary');if(caption)stack.push(caption);
          continue;
        }
      }
      for(let c=n.lastChild;c;c=c.previousSibling)if(c.nodeType===1||c.nodeType===3)stack.push(c);
    }
    return needed;
  }
  async function start(confirmed=false) {
    if(closed||busy()||!isCurrent())return;
    const id=++epoch, previous=approval;
    approval=null;done=0;total=0;
    state('scan');
    const ctrl=controller=new AbortController();
    try{
      paint(true);
      const needed=await scan(id);
      if(!needed||!current(id))return;
      const maxCount=service==='memory'?5:20,maxChars=service==='memory'?800:1800;
      const {queue,chars}=makeBatches(needed.keys(),maxCount,maxChars);
      if(!queue.length)return ready({unchanged:true});
      if((chars>LIMIT.longPage||queue.length>(service==='memory'?80:LIMIT.batches))&&
          !(confirmed&&previous&&chars<=previous.chars&&queue.length<=previous.batches)) {
        approval={chars,batches:queue.length};
        return state('confirm',approval);
      }
      total=needed.size;state('running');
      async function pump() {
        while(queue.length&&current(id)&&!ctrl.signal.aborted) {
          const next=queue.shift(),live=next.filter(key=>Array.from(needed.get(key)).some(usable));
          done+=next.length-live.length;
          if(!live.length)continue;
          let translated;
          try{
            translated=await request({kind:'page',texts:live},ctrl.signal);
            if(!current(id)||ctrl.signal.aborted)return;
            if(!Array.isArray(translated)||translated.length!==live.length||translated.some(x=>typeof x!=='string'||!x.trim()))throw fault('PARTIAL');
          }catch(err){
            if(err.code==='PARTIAL'&&live.length>1&&current(id)&&!ctrl.signal.aborted){
              const mid=Math.ceil(live.length/2);
              queue.unshift(live.slice(0,mid),live.slice(mid));
              continue;
            }
            throw err;
          }
          for(let i=0;i<live.length;i++){
            const key=live[i];cache.set(key,translated[i].trim());
            for(const r of needed.get(key))if(usable(r))render(r);
          }
          done+=live.length;state('running');
        }
      }
      await Promise.all([pump(),pump()]);
      if(current(id))ready();
    }catch(e){
      if(current(id))state('error',{code:safeCode(e),message:noteOf(e)});
    }finally{
      ctrl.abort();
      if(id===epoch){controller=null;if(phase==='scan'||phase==='running')state('paused');}
    }
  }
  return {start,mode,swap,stop,destroy,busy,get phase(){return phase;}};
}
