// Compare the final composite with a render without text. A foreground path,
// image, clipping mask or opacity can hide ink even if getTextContent sees it.
function changedInk(a,b,box,measure=false) {
  const x=Math.max(0,Math.floor(box.x)),y=Math.max(0,Math.floor(box.y+box.h*.05));
  const w=Math.min(a.width-x,Math.ceil(box.x+box.w)-x),h=Math.min(a.height-y,Math.ceil(box.h*.86));
  if(w<1||h<1)return false;
  const rgb=c=>c.getContext('2d').getImageData(x,y,w,h).data;
  const src=rgb(a),bg=rgb(b);
  const needed=Math.max(2,Math.min(22,Math.ceil(w*h*.0015)));
  let hits=0,rows=0,last=-1;
  for(let i=0;i<src.length;i+=4){
    if(Math.abs(src[i]-bg[i])+Math.abs(src[i+1]-bg[i+1])+Math.abs(src[i+2]-bg[i+2])<=12)continue;
    const row=Math.floor(i/(4*w));
    if(row!==last){rows++;last=row;}
    if(++hits>=needed&&!measure)return true;
  }
  if(measure)box.inkRows=rows;
  return hits>=needed;
}
async function visibleLayer(page,v,image,render){
  const layer=await page.getTextContent(),raw=sourceBoxes(layer,v);
  if(!raw.length)return {boxes:[],background:null};
  const ops=await page.getOperatorList(),k=pdfModule.OPS;
  const textOps=new Set([k.showText,k.showSpacedText,k.nextLineShowText,k.nextLineSetSpacingShowText]);
  const background=await render(i=>!textOps.has(ops.fnArray[i]));
  const boxes=raw.filter(b=>changedInk(image,background,b,true));
  // A different visible string can occupy the same position as a covered one.
  // Resolve those collisions by removing only the candidate's drawing operators.
  const key=s=>s.normalize('NFKC').replace(/\s/g,'');
  const collisions=boxes.filter((b,i)=>boxes.some((c,l)=>i!==l&&overlapRatio(b,c)>.22&&key(b.text)!==key(c.text)));
  const hidden=new Set();
  if(collisions.length){
    const ids=new Map();
    for(let i=0;i<ops.fnArray.length;i++){
      if(!textOps.has(ops.fnArray[i]))continue;
      const glyphs=ops.argsArray[i]?.at(-1);
      if(!Array.isArray(glyphs))continue;
      const str=key(glyphs.map(g=>g?.unicode||'').join(''));
      if(str){if(!ids.has(str))ids.set(str,[]);ids.get(str).push(i);}
    }
    for(const name of new Set(collisions.map(b=>key(b.text)))){
      if(!ids.has(name))continue;
      const skip=new Set(ids.get(name)),without=await render(i=>!skip.has(i));
      for(const b of collisions)if(key(b.text)===name&&!changedInk(image,without,b,true))hidden.add(b);
      without.width=0;
    }
  }
  // Slivers of a covered label can otherwise become full words above the foreground.
  const slivers=boxes.filter(b=>!hidden.has(b)&&!b.tilted&&/[a-zA-Z]{3}/.test(b.text)&&b.inkRows<b.size*.31);
  for(const b of slivers)hidden.add(b);
  return {boxes:boxes.filter(b=>!hidden.has(b)),background,slivers};
}
function imageRegions(coords,W,H){
  const regions=[];
  for(let i=0;i+5<(coords?.length||0);i+=6){
    const [a,b,c,d,e,f]=coords.subarray(i,i+6);
    const xx=[a,c,e,c+e-a],yy=[b,d,f,d+f-b];
    const x=Math.max(0,Math.floor(Math.min(...xx)*W)),y=Math.max(0,Math.floor(Math.min(...yy)*H));
    const w=Math.min(W,Math.ceil(Math.max(...xx)*W))-x,h=Math.min(H,Math.ceil(Math.max(...yy)*H))-y;
    if(w<55||h<16||w*h<3200||(w<95&&h<95))continue;
    let r={x,y,w,h};
    for(let j=regions.length-1;j>=0;j--){
      if(overlapRatio(regions[j],r)>.1){r=unionBox(regions[j],r);regions.splice(j,1);}
    }
    regions.push(r);
  }
  return regions.length>16?[{x:0,y:0,w:W,h:H}]:regions;
}
// Remove long dark grid strokes from the OCR copy only. Keep their positions
// to split adjacent columns even where Tesseract joined them as one line.
function tableSurface(source,r){
  const margin=12,W=r.w+margin*2,H=r.h+margin*2,c=createSurface(W,H);
  const ctx=c.getContext('2d',{willReadFrequently:true});
  ctx.fillStyle='white';ctx.fillRect(0,0,W,H);ctx.drawImage(source,r.x,r.y,r.w,r.h,margin,margin,r.w,r.h);
  const pixels=ctx.getImageData(0,0,W,H),d=pixels.data,vertical=[],horizontal=[];
  const dark=i=>d[i]+d[i+1]+d[i+2]<510;
  const lines=(len,count,step,stride,rules)=>{
    const min=Math.max(45,Math.min(135,len*.28));
    for(let k=0;k<count;k++){
      let start=-1;
      for(let j=0;j<=len;j++){
        if(j<len&&dark(4*(stride*k+step*j))){if(start<0)start=j;continue;}
        if(start>=0&&j-start>=min)rules.push({k,start,end:j});
        start=-1;
      }
    }
  };
  lines(H,W,W,1,vertical);lines(W,H,1,W,horizontal);
  for(const [rules,step,stride] of [[vertical,W,1],[horizontal,1,W]]){
    for(const {k,start,end} of rules){
      for(let j=start;j<end;j++){
        const i=4*(stride*k+step*j);
        d[i]=d[i+1]=d[i+2]=255;
      }
    }
  }
  ctx.putImageData(pixels,0,0);
  return {c,vertical,dx:r.x-margin,dy:r.y-margin};
}
function cellsFrom(data,area){
  const {dx,dy,vertical}=area,rows=[],cells=[];
  for(const block of data.blocks||[])for(const p of block.paragraphs||[])for(const l of p.lines||[]){
    const words=(l.words?.length?l.words:[l]).filter(w=>cleanPdfStr(w.text)&&w.bbox).sort((a,b)=>a.bbox.x0-b.bbox.x0);
    let cell;
    for(const word of words){
      const {x0,y0,x1,y1}=word.bbox,h=y1-y0,cy=(y0+y1)/2;
      if(h<3||x1<=x0)continue;
      const value=cleanPdfStr(word.text),box={x:x0+dx,y:y0+dy,w:x1-x0,h};
      const gap=cell?box.x-cell.x-cell.w:Infinity;
      if(!cell||gap>Math.max(9,h*.91)||vertical.some(v=>v.k>x0-gap&&v.k<x0&&cy>=v.start&&cy<v.end)){
        cell={...box,text:value,ocr:true,order:cells.length,confidence:word.confidence??l.confidence??100};cells.push(cell);
      }else{
        Object.assign(cell,unionBox(cell,box));cell.text+=' '+value;
        cell.confidence=Math.max(cell.confidence,word.confidence||0);
      }
    }
  }
  for(const b of cells.sort((a,b)=>a.y+a.h/2-b.y-b.h/2||a.x-b.x)){
    b.erase={x:b.x,y:b.y,w:b.w,h:b.h};b.size=b.h*1.08;
    const cy=b.y+b.h/2;
    let row=rows.at(-1);
    if(!row||Math.abs(row.cy-cy)>.55*Math.max(b.h,row.h)){row={cy,h:b.h,items:[]};rows.push(row);}
    row.items.push(b);
  }
  for(const row of rows)for(const b of row.items.sort((a,b)=>a.x-b.x))b.cell=row.items.length>1||vertical.length>0;
  return rows.flatMap(r=>r.items);
}
function tableText(cells){
  const columns=[];
  for(const b of [...cells].sort((a,b)=>a.x-b.x)){
    if(!columns.some(x=>Math.abs(x-b.x)<Math.max(14,b.h*1.4)))columns.push(b.x);
  }
  const rows=[];let last;
  for(const b of cells){
    const cy=b.y+b.h/2;
    if(!last||Math.abs(last.cy-cy)>.55*Math.max(last.h,b.h)){
      last={cy,h:b.h,data:Array(columns.length).fill('')};rows.push(last.data);
    }
    const index=columns.reduce((i,x,j)=>Math.abs(x-b.x)<Math.abs(columns[i]-b.x)?j:i,0);
    last.data[index]=(last.data[index]+' '+b.text).trim();
  }
  return rows.map(r=>r.join('\t').trimEnd()).join('\n');
}
async function recognizeRegion(worker,source,region){
  const area=tableSurface(source,region);
  try{
    const {data}=await worker.recognize(area.c,{},{blocks:true,text:true});
    return cellsFrom(data,area);
  }finally{area.c.width=0;}
}
async function visiblePageText(page,provided,viewport,signal){
  const unit=page.getViewport({scale:1});
  const v=viewport||page.getViewport({scale:Math.min(1.55,1800/Math.max(unit.width,unit.height))});
  const render=async filter=>{
    if(signal?.aborted)throw fault('ABORT');
    const c=createSurface(v.width,v.height);
    const task=page.render({canvasContext:c.getContext('2d',{alpha:false,willReadFrequently:true}),viewport:v,operationsFilter:filter||null});
    const cancel=()=>task.cancel();
    signal?.addEventListener('abort',cancel,{once:true});
    try{await task.promise;return c;}finally{signal?.removeEventListener('abort',cancel);}
  };
  const image=provided||await render();
  try{
    const {boxes,background}=await visibleLayer(page,v,image,render);
    if(background)background.width=0;
    return boxes.map(b=>b.text).join('\n');
  }finally{if(!provided)image.width=0;}
}
