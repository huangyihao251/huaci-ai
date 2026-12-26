const canvas=by('sheet'),ctx=canvas.getContext('2d',{alpha:false}),lib=f=>chrome.runtime.getURL('lib/'+f);
const extracted=createTextPane(by('extracted'),(job,...rest)=>desktopRequest(active)({...job,ephemeral:true},...rest),()=>location.hash='setup','文档文字不计入划词历史。');
const noteFile=(s,bad=false)=>{by('file-note').textContent=s;by('file-note').classList.toggle('bad',bad);};
let previewRead=null;
let pdf=null,index=1,area=null,point=null,runId=0,ocrWorker=null,questionCtrl=null,renderJob=null,pdfModule=null;
function filePrefs(){
  stopQuestion();extracted.setText(extracted.input.value);
  const mode=by('scope').value,s=SERVICES[active.service],isAI=active.models[active.service];
  by('disclosure').textContent=!isAI?'请在设置里选择 AI 服务。免费翻译引擎仅支持文字翻译。':
   '将问题和'+(mode==='image'?'当前选定的图像（需要视觉模型）':mode==='all'?'整份文档文字层（最多 90,000 字符，不含扫描页图像）':'上方文字')+'发送至 '+s.label+' · '+isAI+'。';
  by('ask').textContent=mode==='image'?'确认发图提问':'发送提问';
}
function stopQuestion(){
  questionCtrl?.abort();questionCtrl=null;
  by('stop-ask').hidden=true;by('ask').disabled=false;
}
function unselect(){
  point=null;area=null;by('crop').hidden=true;
}
function resetQuestion(){
  stopQuestion();by('response').textContent='';by('copy-answer').hidden=true;
}
function clearFile(){
  resetBook();
  ++runId;previewRead?.abort();renderJob?.cancel();renderJob=null;ocrWorker?.terminate();ocrWorker=null;
  if(pdf)pdf.destroy().catch(()=>{});pdf=null;index=1;
  unselect();resetQuestion();extracted.clear();
  by('raw-layer').checked=false;by('question').value='';by('scope').value='text';filePrefs();
  by('document').hidden=true;by('drop').hidden=false;by('file').value='';
  canvas.width=canvas.height=0;by('ocr').disabled=false;
  noteFile('支持图片、PDF 与纯文本文件。');
}
function draw(source){
  const scale=Math.min(1,3200/Math.max(source.width,source.height));
  canvas.width=Math.round(source.width*scale);canvas.height=Math.round(source.height*scale);
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(source,0,0,canvas.width,canvas.height);
}
async function readPage(page,provided,viewport,signal){
  if(!by('raw-layer').checked)return visiblePageText(page,provided,viewport,signal);
  const layer=await page.getTextContent();
  return layer.items.map(i=>typeof i.str==='string'?i.str+(i.hasEOL?'\n':' '):'').join('').replace(/([\u4e00-\u9fff]) +(?=[\u4e00-\u9fff])/g,'$1').trim();
}
async function showPage(n){
  if(!pdf||n<1||n>pdf.numPages)return;
  unselect();resetQuestion();extracted.clear();
  const token=++runId;index=n;
  previewRead?.abort();const ctrl=previewRead=new AbortController();
  renderJob?.cancel();by('ocr').disabled=true;by('prev').disabled=by('next').disabled=true;
  by('number').textContent=n+' / '+pdf.numPages;
  noteFile('正在本机解析第 '+n+' 页…');
  try{
    const page=await pdf.getPage(n);if(token!==runId)return;
    const base=page.getViewport({scale:1}),scale=Math.min(2.4,2600/Math.max(base.width,base.height));
    const viewport=page.getViewport({scale});
    canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
    renderJob=page.render({canvasContext:ctx,viewport});
    await renderJob.promise;
    if(token!==runId)return;
    const text=await readPage(page,canvas,viewport,ctrl.signal);if(token!==runId)return;
    extracted.setText(text);
    noteFile(text?'第 '+n+' 页已提取 '+text.length+' 个字符。可修改文字后再提问。':'未找到文字层。请点击「识别文字」，或选择发送当前页截图。');
  }catch{if(token===runId)noteFile('本页解析失败。可将页面截图后打开。',true);}
  finally{if(token===runId){by('ocr').disabled=false;by('prev').disabled=n===1;by('next').disabled=n===pdf.numPages;renderJob=null;}}
}
async function loadFile(f,name=f?.name){
  if(!f)return;
  clearFile();
  const token=runId;
  if(f.size>40*1024*1024)return noteFile('文件超出 40 MB，请拆分后打开。',true);
  by('filename').textContent=name;noteFile('正在本机打开…');
  const isPDF=f.type==='application/pdf'||/\.pdf$/i.test(name),image=/^image\/(png|jpeg|webp)$/.test(f.type);
  by('paging').hidden=by('book').hidden=!isPDF;
  for(const key of ['paper','crophelp','imageTools'])by(key).hidden=!isPDF&&!image;
  try{
    if(isPDF){
      pdfModule??=await import(lib('pdf.min.mjs'));
      pdfModule.GlobalWorkerOptions.workerSrc=lib('pdf.worker.min.mjs');
      const doc=await pdfModule.getDocument({data:new Uint8Array(await f.arrayBuffer()),isEvalSupported:false,
        cMapUrl:lib('cmaps/'),cMapPacked:true,standardFontDataUrl:lib('standard_fonts/'),wasmUrl:lib('wasm/'),
        useWorkerFetch:true,enableXfa:false,maxImageSize:24000000}).promise;
      if(token!==runId){doc.destroy();return;}
      pdf=doc;
    }else if(image){
      const bmp=await createImageBitmap(f);
      if(token!==runId){bmp.close();return;}
      draw(bmp);bmp.close();
      noteFile('点击「识别文字」在本机提取文字，或选择「发送图片」理解图表与画面。');
    }else if(/\.(txt|md|srt|vtt)$/i.test(name)&&f.size<1500000){
      const text=await f.text();if(token!==runId)return;
      extracted.setText(text);noteFile('已读取文本。超过 12,000 字符可分段处理，或用下方提问。');
    }else return noteFile('请选择 PNG、JPEG、WebP、PDF，或小于 1.5 MB 的文本文件。',true);
    by('document').hidden=false;by('drop').hidden=true;
    if(pdf){by('translate-pdf').textContent='翻译全部 '+pdf.numPages+' 页';await showPage(1);}
  }catch(e){if(token===runId)noteFile(e.name==='PasswordException'?'请先解锁 PDF。':'无法读取文件，请检查格式或改用截图。',true);}
}
function coords(e){
  const r=canvas.getBoundingClientRect();
  return {x:Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))};
}
canvas.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0)return;
  unselect();point=coords(e);canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove=e=>{
  if(!point||!e.isPrimary)return;
  const end=coords(e);
  area={left:Math.min(point.x,end.x),top:Math.min(point.y,end.y),width:Math.abs(point.x-end.x),height:Math.abs(point.y-end.y)};
  for(const [k,v] of Object.entries(area))by('crop').style[k]=v*100+'%';
  by('crop').hidden=false;
};
canvas.onpointerup=()=>{point=null;if(!area||area.width*canvas.width<8||area.height*canvas.height<8)unselect();};
canvas.onpointercancel=unselect;
function portion(max){
  const a=area||{left:0,top:0,width:1,height:1};
  const target=document.createElement('canvas'),w=canvas.width*a.width,h=canvas.height*a.height;
  const scale=Math.min(max/Math.max(w,h),max>1700?2:1);
  target.width=Math.max(1,Math.round(w*scale));target.height=Math.max(1,Math.round(h*scale));
  target.getContext('2d').drawImage(canvas,canvas.width*a.left,canvas.height*a.top,w,h,0,0,target.width,target.height);
  return target;
}
async function recognize(table=false){
  if(!canvas.width||by('ocr').disabled)return;
  const token=runId,part=portion(2800);
  noteFile('正在本机识别…');by('ocr').disabled=true;
  let worker;
  try{
    worker=await Tesseract.createWorker(by('ocr-lang').value,1,{
      workerPath:lib('worker.min.js'),workerBlobURL:false,langPath:lib(''),corePath:lib('tesseract-core-lstm.js'),
      cacheMethod:'none',gzip:false,errorHandler:()=>{},logger:m=>{
        if(token===runId&&m.status==='recognizing text')noteFile('文字识别 '+Math.round(m.progress*100)+'%');
      }});
    if(token!==runId)return;
    ocrWorker=worker;
    let data;
    if(table){
      await worker.setParameters({tessedit_pageseg_mode:'11'});
      const cells=await recognizeRegion(worker,part,{x:0,y:0,w:part.width,h:part.height});
      data={text:tableText(cells)};
    }else ({data}=await worker.recognize(part));
    if(token!==runId)return;
    if(!data.text.trim())return noteFile('没有识别出文字。请框选清晰的文字区域。',true);
    extracted.setText(data.text.trim());by('scope').value='text';filePrefs();
    noteFile(table?'已按行列提取，单元格用制表符分隔。请核对数字与空列。':'识别完成，请核对提取结果。原图未上传。');
  }catch{if(token===runId)noteFile('识别失败。请检查扩展的 lib 目录或换用更小的图片。',true);}
  finally{worker?.terminate();if(token===runId){ocrWorker=null;by('ocr').disabled=false;}}
}
async function askFile(){
  resetQuestion();
  const response=by('response'),scope=by('scope').value;
  const problem=t=>{response.textContent=t;response.classList.add('bad');};
  response.classList.remove('bad');
  const p=active;
  if(!p.models[p.service])return problem('请先在设置中选择 AI 服务。');
  const prompt=by('question').value.trim()||(scope==='image'?'请读懂这张图，说明主要内容、关键数据与结论。':'请总结这份资料，指出结论和依据。');
  let context='',image='';
  const ctrl=questionCtrl=new AbortController();
  by('ask').disabled=true;by('stop-ask').hidden=false;
  try{
    if(scope==='image'){
      if(!canvas.width||renderJob)return problem('请打开图片或 PDF 并等待画面显示。');
      image=portion(1660).toDataURL('image/jpeg',.89);
      if(!window.confirm('将当前'+(area?'框选区域':'完整画面')+'发给 '+SERVICES[p.service].label+' 的 '+p.models[p.service]+' 模型。图片可能包含个人信息，确认发送？'))return;
    }else if(scope==='all'){
      if(!pdf)return problem('请先打开 PDF。');
      if(pdf.numPages>500)return problem('文档超过 500 页，请先拆分。');
      const missing=[];
      for(let n=1;n<=pdf.numPages;n++){
        if(ctrl.signal.aborted)return;
        response.textContent='读取第 '+n+' / '+pdf.numPages+' 页…';
        const value=await readPage(await pdf.getPage(n),null,null,ctrl.signal);
        if(ctrl.signal.aborted)return;
        if(value)context+='[第 '+n+' 页]\n'+value+'\n';else missing.push(n);
        if(context.length>90000)return problem('文字超过 90,000 字符，未发送。请拆分 PDF 或改用当前页。');
      }
      if(!context)return problem('没有文字层。请逐页识别或发送当前页截图。');
      if(ctrl.signal.aborted)return;
      if(!window.confirm((by('raw-layer').checked?'原始文字层可能含不可见文字。':'')+'将发送 '+context.length+' 个字符给 '+SERVICES[p.service].label+'。'+(missing.length?'其中 '+missing.length+' 页没有文字，将跳过。':'')+'可能产生费用，确认继续？')){response.textContent='已取消';return;}
    }else{
      context=extracted.input.value.trim();
      if(!context)return problem('请先识别图片文字，或将提问范围改为发送图片。');
      if(context.length>90000)return problem('文字超过 90,000 字符，请分段提问。');
    }
    if(ctrl.signal.aborted)return;
    response.textContent='正在阅读…';
    const answer=await requestWorker({kind:'question',rev:p.rev,prompt,context,image},ctrl.signal,s=>response.textContent=s);
    if(questionCtrl===ctrl){response.textContent=answer;by('copy-answer').hidden=false;}
  }catch(e){if(!ctrl.signal.aborted)problem(noteOf(e)+(scope==='image'?' 请确认所选模型支持图片输入，或改用本机文字识别。':''));}
  finally{if(ctrl===questionCtrl)stopQuestion();}
}
by('copy-answer').onclick=async()=>{await navigator.clipboard.writeText(by('response').textContent);by('copy-answer').textContent='已复制';};
by('ask').onclick=askFile;by('scope').onchange=filePrefs;
by('stop-ask').onclick=()=>{stopQuestion();by('response').textContent='已停止';};
by('pick').onclick=by('drop').onclick=()=>by('file').click();
by('drop').onkeydown=e=>{if(e.key==='Enter'||e.key===' ')by('file').click();};
by('file').onchange=e=>loadFile(e.target.files[0]);
by('uncrop').onclick=unselect;by('ocr').onclick=()=>recognize();by('table').onclick=()=>recognize(true);
by('raw-layer').onchange=()=>{if(pdf)void showPage(index);};
by('prev').onclick=()=>showPage(index-1);by('next').onclick=()=>showPage(index+1);
by('reset-file').onclick=clearFile;
by('files').ondragover=e=>e.preventDefault();
by('files').ondrop=e=>{e.preventDefault();loadFile(e.dataTransfer.files[0]);};
document.addEventListener('paste',e=>{
  if(!by('files').hidden&&e.clipboardData.files[0]){e.preventDefault();loadFile(e.clipboardData.files[0],'粘贴的图片');}
});
