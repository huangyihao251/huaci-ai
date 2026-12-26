// Each job is scoped to one explicitly opened file. No document data is written to extension storage.
let bookJob=null;
const bookNote=(text,bad=false)=>{by('pdf-note').textContent=text;by('pdf-note').classList.toggle('bad',bad);};
function resetBook(){
  const job=bookJob;bookJob=null;
  if(job){
    job.ctrl?.abort();job.renderer?.cancel();job.ocr?.terminate();
    if(job.url)URL.revokeObjectURL(job.url);
  }
  for(const id of ['download-pdf','pause-pdf','pdf-progress','restart-pdf'])by(id).hidden=true;
  by('download-pdf').removeAttribute('href');
  by('translate-pdf').hidden=false;
  by('ocr-lang').disabled=false;by('scan-all').disabled=false;by('scan-all').checked=false;
  bookNote('');
}
function guardBook(j){
  if(bookJob!==j||j.ctrl.signal.aborted||pdf!==j.input)throw fault('ABORT');
}
function cleanPdfStr(str){
  if(typeof str!=='string')return '';
  const cleaned=str.replace(/[\u200B-\u200D\uFEFF\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').trim();
  if(!cleaned)return '';
  // Skip standalone PUA / symbol bullets so original crisp vector bullets remain untouched.
  if(/^[\uE000-\uF8FF\u2022\u25A0-\u25FF\u2600-\u27BF]+$/.test(cleaned))return '';
  return cleaned.replace(/^[\uE000-\uF8FF]+\s*/,'• ').replace(/[\uE000-\uF8FF]+/g,' ').replace(/\s{2,}/g,' ').trim();
}
function humanText(value){
  return !!value.trim()&&/[\p{L}]/u.test(value)&&/[^\p{Script=Han}\p{P}\p{S}\p{Z}\p{N}\s]/u.test(value)&&
    !/^(https?:\/\/|www\.|mailto:|\S+@\S+\.\S+$)/i.test(value.trim())&&!hasSecret(value);
}
function overlapRatio(a,b){
  const ix=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x),iy=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);
  if(ix<=0||iy<=0)return 0;
  const minArea=Math.min(a.w*a.h,b.w*b.h);
  return minArea>0?(ix*iy)/minArea:0;
}
function unionBox(a,b){
  const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y);
  return {x,y,w:Math.max(a.x+a.w,b.x+b.w)-x,h:Math.max(a.y+a.h,b.y+b.h)-y};
}
function sourceBoxes(layer,v){
  const items=[];
  let order=0;
  for(const i of layer.items){
    const text=cleanPdfStr(i.str);
    if(!text)continue;
    const t=pdfModule.Util.transform(v.transform,i.transform),h=Math.hypot(t[2],t[3])||Math.hypot(t[0],t[1]);
    const w=Math.abs(i.width*v.scale);
    if(!(w>0&&h>.4))continue;
    const asc=Math.max(.68,Math.min(1.15,layer.styles[i.fontName]?.ascent||.88));
    const rad=Math.atan2(t[1],t[0]),u=Math.cos(rad),s=Math.sin(rad);
    const pts=[];
    for(const x of [0,w])for(const y of [-h*asc,h*.28])pts.push([t[4]+u*x-s*y,t[5]+s*x+u*y]);
    const x=Math.min(...pts.map(a=>a[0])),y=Math.min(...pts.map(a=>a[1]));
    const bw=Math.max(...pts.map(a=>a[0]))-x,bh=Math.max(...pts.map(a=>a[1]))-y;
    items.push({x,y,w:bw,h:bh,erase:{x,y,w:bw,h:bh},size:h,text,tilted:Math.abs(s)>.3,order:order++});
  }
  return dedupeBoxes(items);
}
// Deduplicate PPT shadow / fake-bold double-painted text layers while keeping union erase boxes.
function dedupeBoxes(items){
  const out=[];
  for(const item of items){
    const norm=item.text.replace(/\s+/g,' ');
    let dup=null;
    for(let i=out.length-1;i>=0;i--){
      const prev=out[i];
      if(prev.text.replace(/\s+/g,' ')!==norm)continue;
      const near=Math.abs(prev.x-item.x)<Math.max(prev.size,item.size)*.55&&Math.abs(prev.y-item.y)<Math.max(prev.h,item.h)*.6;
      if(near||overlapRatio(prev,item)>.35){dup=prev;break;}
    }
    if(dup){dup.erase=unionBox(dup.erase,item.erase);continue;}
    out.push(item);
  }
  return out;
}
const isListStart=t=>/^(?:[A-F][.)]|[0-9]+[.)]|•|◆|▪|■|►|-\s+\S|Example\s*:|e\.g\.|例如|示例)/i.test(t.trim());
const isEquation=t=>/^(?:[A-Za-z]\s*=\s*.+|=\s*.+)$/.test(t.trim());
const isLabelLine=t=>/^[A-Za-z][A-Za-z\s/]{0,24}:\s*\S/.test(t.trim());
function paragraphs(raw){
  const lines=[];
  for(const item of raw.slice().sort((a,b)=>Math.abs(a.y-b.y)<Math.min(a.size,b.size)*.17?a.x-b.x:a.y-b.y)){
    let best=null;
    for(let i=lines.length-1;i>=0;i--){
      const l=lines[i];
      if(item.y-l.y>Math.max(item.h,l.h)*2)break;
      if(item.cell||l.cell||item.ocr!==l.ocr||item.tilted||l.tilted||Math.abs((l.y+l.h/2)-(item.y+item.h/2))>.34*Math.max(l.h,item.h))continue;
      const gap=Math.max(item.x-l.x-l.w,l.x-item.x-item.w);
      if(gap>=Math.min(item.size,l.size)*.85||gap<=-.35*item.size)continue;
      if(item.size>0&&/[\p{Script=Han}]/u.test(item.text+l.text)&&Math.abs(item.y-l.y)<item.size*.17){best=l;break;}
      if((item.text==='='||l.text==='=')&&gap>item.size*.45)continue;
      if(gap>item.size*.38&&(isListStart(item.text)||isEquation(item.text)))continue;
      best=l;break;
    }
    if(!best)lines.push({...item,erase:{...(item.erase||item)},pieces:[item]});
    else{
      Object.assign(best,unionBox(best,item));
      best.erase=unionBox(best.erase,item.erase||item);
      best.order=Math.min(best.order??0,item.order??0);
      best.pieces.push(item);
    }
  }
  // Deduplicate identical overlapping assembled lines (e.g. PPT animated / shadow duplicate lines).
  const cleanLines=[];
  for(const line of lines){
    line.text=line.pieces.sort((a,b)=>a.x-b.x).map(p=>p.text).join(' ').replace(/\s{2,}/g,' ').trim();
    if(!humanText(line.text)||isEquation(line.text)||/^[a-zA-Z]$/.test(line.text))continue;
    let dup=null;
    for(let i=cleanLines.length-1;i>=0;i--){
      const prev=cleanLines[i];
      if(prev.text===line.text&&(overlapRatio(prev,line)>.4||(Math.abs(prev.x-line.x)<line.size*.6&&Math.abs(prev.y-line.y)<line.h*.6))){dup=prev;break;}
    }
    if(dup){dup.erase=unionBox(dup.erase,line.erase);continue;}
    cleanLines.push(line);
  }
  const groups=[];
  for(const line of cleanLines){
    const lcx=line.x+line.w/2,lrx=line.x+line.w;
    const last=groups.slice(-30).reverse().find(g=>{
      const l=g.lines.at(-1),gap=line.y-(l.y+l.h);
      if(line.cell||g.cell||line.ocr!==g.ocr||line.tilted||g.tilted)return false;
      if(Math.abs(g.size-line.size)>.105*Math.max(g.size,line.size))return false;
      if(gap<-.24*line.size||gap>.29*line.size)return false;
      if(/[.?!:。？！：]$/.test(l.text)&&/^[A-Z0-9]/.test(line.text))return false;
      const narrowTitle=(gap<line.size*.20||Math.abs(l.x-line.x)>.14*line.size)&&/^[A-Z][a-z]+$/.test(l.text)&&/^[A-Z][a-z]+$/.test(line.text)&&Math.abs(l.x+l.w/2-lcx)<line.size*.35;
      if(!narrowTitle&&gap>.12*line.size&&/^[A-Z0-9]/.test(line.text))return false;
      if(Math.abs(line.order-l.order)>6&&line.order<l.order)return false;
      if(g.text.length+line.text.length>=1400)return false;
      if(isListStart(line.text)||isEquation(line.text)||isEquation(l.text))return false;
      if(isLabelLine(l.text)&&isLabelLine(line.text))return false;
      const horizOverlap=Math.min(g.x+g.w,lrx)-Math.max(g.x,line.x);
      if(horizOverlap<-line.size*.35)return false;
      const gcx=g.x+g.w/2,grx=g.x+g.w;
      const leftMatch=Math.abs(g.x-line.x)<line.size*.9;
      const centerMatch=Math.abs(gcx-lcx)<line.size*1.15&&Math.max(g.w,line.w)<Math.min(g.w,line.w)*6.4;
      const rightMatch=Math.abs(grx-lrx)<line.size*.9;
      const wrapMatch=Math.abs(g.x-line.x)<line.size*2.2&&!/[.?!:。？！：]$/.test(l.text)&&l.w>line.size*5.5;
      return leftMatch||centerMatch||rightMatch||wrapMatch;
    });
    if(!last)groups.push({...line,lines:[line],leftHits:0,centerHits:0,rightHits:0});
    else{
      const gcx=last.x+last.w/2,grx=last.x+last.w;
      const dL=Math.abs(last.x-line.x),dC=Math.abs(gcx-lcx),dR=Math.abs(grx-lrx);
      if(dC<=dL&&dC<=dR&&dC<line.size*1.15)last.centerHits++;
      else if(dR<dL&&dR<line.size*.9)last.rightHits++;
      else last.leftHits++;
      Object.assign(last,unionBox(last,line));
      last.erase=unionBox(last.erase,line.erase);
      last.text=last.text.endsWith('-')?last.text.slice(0,-1)+line.text:last.text+' '+line.text;
      last.lines.push(line);
    }
  }
  // Deduplicate overlapping identical groups and assign alignment.
  const finalGroups=[];
  for(const g of groups){
    let dup=null;
    for(let i=finalGroups.length-1;i>=0;i--){
      const prev=finalGroups[i];
      if(prev.text===g.text&&overlapRatio(prev,g)>.45){dup=prev;break;}
    }
    if(dup){dup.erase=unionBox(dup.erase,g.erase);dup.lines.push(...g.lines);continue;}
    if(g.lines.length>1){
      g.align=g.centerHits>g.leftHits&&g.centerHits>=g.rightHits?'center':g.rightHits>g.leftHits?'right':'left';
    }else{
      const aligned=cleanLines.some(l=>l!==g.lines[0]&&Math.abs(l.x-g.x)<g.size*.22&&Math.abs(l.y-g.y)<g.size*4.5&&Math.abs(l.size-g.size)<g.size*.21);
      const stacked=cleanLines.some(l=>l!==g.lines[0]&&Math.abs(l.x+l.w/2-g.x-g.w/2)<g.size*.38&&Math.abs(l.y-g.y)<g.size*2.3);
      g.align=!aligned&&(stacked||g.text.length<=28)&&!/[.:：]$/.test(g.text)&&!isListStart(g.text)?'center':'left';
    }
    if(g.ocr&&g.align==='left'){
      const neighbour=raw.filter(b=>b.x>g.x+g.w&&Math.abs((b.y+b.h/2)-(g.y+g.h/2))<g.h*.6).sort((a,b)=>a.x-b.x)[0];
      if(neighbour)g.w=Math.max(g.w,Math.min(g.w+g.h*2.5,neighbour.x-g.x-g.h*.7));
    }
    if(g.lines.length>1&&g.align==='left')g.topAligned=true;
    if(!g.ocr&&g.lines.length===1&&raw.some(b=>b!==g.lines[0]&&b.y>=g.y+g.h*.65&&b.y<=g.y+g.h*1.6&&b.x>g.x&&b.x<g.x+g.w*.48&&b.w>g.w*.6))g.align='left';
    finalGroups.push(g);
  }
  return finalGroups.sort((a,b)=>(a.order??0)-(b.order??0));
}
function createSurface(width,height){
  const c=document.createElement('canvas');c.width=Math.ceil(width);c.height=Math.ceil(height);return c;
}
async function renderBookPage(j,page,v,filter){
  const c=createSurface(v.width,v.height),render=page.render({canvasContext:c.getContext('2d',{alpha:false,willReadFrequently:true}),viewport:v,recordImages:!filter,operationsFilter:filter||null});
  j.renderer=render;await render.promise;guardBook(j);j.renderer=null;return c;
}
async function scanBook(j,source,n,regions){
  bookNote('第 '+n+' 页 · 正在本机识别扫描件…');
  if(!j.ocr){
    const o=await Tesseract.createWorker(j.lang,1,{workerPath:lib('worker.min.js'),workerBlobURL:false,langPath:lib(''),
      corePath:lib('tesseract-core-lstm.js'),cacheMethod:'none',gzip:false,errorHandler:()=>{}});
    if(bookJob!==j){o.terminate();throw fault('ABORT');}
    j.ocr=o;
  }
  guardBook(j);
  const boxes=[];
  await j.ocr.setParameters({tessedit_pageseg_mode:'11'});
  for(const r of regions){
    guardBook(j);
    const found=await recognizeRegion(j.ocr,source,r);
    guardBook(j);boxes.push(...found);
  }
  return boxes;
}
async function translateBlocks(j,groups,n){
  const unique=new Set();
  for(const group of groups){
    group.chunks=[];
    let chunk='';
    for(const c of group.text){
      if(chunk.length+c.length>LIMIT.item){group.chunks.push(chunk);chunk='';}
      chunk+=c;
    }
    if(chunk)group.chunks.push(chunk);
    for(const s of group.chunks)if(!j.cache.has(s))unique.add(s);
  }
  const isMemory=j.pref.service==='memory';
  const maxBatch=isMemory?6:16,maxChars=isMemory?850:1900;
  async function runBatch(items){
    guardBook(j);bookNote('正在翻译第 '+n+' / '+j.input.numPages+' 页 · 本页还剩 '+unique.size+' 段');
    try{
      const out=await j.request({kind:'page',texts:items,splitAtClient:true},j.ctrl.signal);
      guardBook(j);
      if(!Array.isArray(out)||out.length!==items.length||out.some(x=>typeof x!=='string'||!x.trim()))throw fault('PARTIAL');
      items.forEach((key,i)=>{j.cache.set(key,out[i].trim());unique.delete(key);});
    }catch(e){
      if(e.code==='PARTIAL'&&items.length>1){
        const mid=Math.ceil(items.length/2);
        await runBatch(items.slice(0,mid));
        await runBatch(items.slice(mid));
        return;
      }
      throw e;
    }
  }
  let batch=[],chars=0;
  for(const text of Array.from(unique)){
    if(batch.length&&(batch.length>=maxBatch||chars+text.length>maxChars)){await runBatch(batch);batch=[];chars=0;}
    batch.push(text);chars+=text.length;
  }
  if(batch.length)await runBatch(batch);
  for(const g of groups)g.value=g.chunks.map(s=>j.cache.get(s)).join('');
}
function sampleRingBg(ctx,W,H,x,y,w,h){
  const pts=[];
  const push=(px,py)=>{
    if(px<0||py<0||px>=W||py>=H)return;
    const d=ctx.getImageData(px,py,1,1).data;
    pts.push([d[0],d[1],d[2]]);
  };
  const stepX=Math.max(1,Math.floor(w/14)),stepY=Math.max(1,Math.floor(h/6));
  const ty=Math.max(0,y-2),by2=Math.min(H-1,y+h+1),lx=Math.max(0,x-2),rx=Math.min(W-1,x+w+1);
  for(let px=x;px<x+w;px+=stepX){push(px,ty);push(px,by2);}
  for(let py=y;py<y+h;py+=stepY){push(lx,py);push(rx,py);}
  if(!pts.length)return {rgb:[255,255,255],uniformity:1};
  const buckets=new Map();
  for(const p of pts){
    const k=(p[0]>>4)+','+(p[1]>>4)+','+(p[2]>>4);
    let b=buckets.get(k);
    if(!b){b={count:0,r:0,g:0,b:0};buckets.set(k,b);}
    b.count++;b.r+=p[0];b.g+=p[1];b.b+=p[2];
  }
  let best=null;
  for(const b of buckets.values())if(!best||b.count>best.count)best=b;
  const rgb=[Math.round(best.r/best.count),Math.round(best.g/best.count),Math.round(best.b/best.count)];
  let near=0;
  for(const p of pts)if(Math.abs(p[0]-rgb[0])+Math.abs(p[1]-rgb[1])+Math.abs(p[2]-rgb[2])<55)near++;
  return {rgb,uniformity:near/pts.length};
}
function cleanUnderlines(ctx,g,ink){
  if(g.ocr||g.tilted||!ink||g.size<10)return;
  const x=Math.max(0,Math.floor(g.x)),y=Math.max(0,Math.floor(g.y));
  const w=Math.min(ctx.canvas.width-x,Math.ceil(g.w)),h=Math.min(ctx.canvas.height-y,Math.ceil(g.h));
  if(w<16||h<10)return;
  const patch=ctx.getImageData(x,y,w,h),d=patch.data,dy=Math.max(2,Math.ceil(g.size*.13));
  const diff=(a,b)=>Math.abs(d[a]-d[b])+Math.abs(d[a+1]-d[b+1])+Math.abs(d[a+2]-d[b+2]);
  for(let row=dy;row<h-dy;row++){
    let start=-1;
    for(let col=0;col<=w;col++){
      const i=(row*w+col)*4,above=i-4*w*dy,below=i+4*w*dy;
      if(col<w&&diff(above,below)<40&&diff(i,above)>56&&Math.abs(d[i]-ink[0])+Math.abs(d[i+1]-ink[1])+Math.abs(d[i+2]-ink[2])<145){
        if(start<0)start=col;continue;
      }
      if(start>=0&&col-start>g.size*.52){
        for(let k=start;k<col;k++){
          const offset=(row*w+k)*4;
          d.copyWithin(offset,offset-4*w*dy,offset-4*w*dy+4);
        }
      }
      start=-1;
    }
  }
  ctx.putImageData(patch,x,y);
}
function clearInk(image,base,v,groups){
  const ctx=image.getContext('2d',{willReadFrequently:true});
  const baseCtx=base?base.getContext('2d',{willReadFrequently:true}):null;
  const W=image.width,H=image.height;
  for(const g of groups){
    let bgLumSum=0,bgNum=0,inkLumSum=0,inkNum=0;
    const palette=new Map();
    for(const line of g.lines){
      const box=line.erase||line;
      const padX=line.ocr?2:Math.max(1,Math.min(3,box.h*.08)),padTop=line.ocr?2:Math.max(1,Math.min(3,box.h*.08)),padBot=line.ocr?2:Math.max(1,Math.min(4,box.h*.1));
      const x=Math.max(0,Math.floor(box.x-padX)),y=Math.max(0,Math.floor(box.y-padTop));
      const w=Math.min(W-x,Math.ceil(box.x+box.w+padX)-x),h=Math.min(H-y,Math.ceil(box.y+box.h+padBot)-y);
      if(w<1||h<1)continue;
      const {rgb,uniformity}=sampleRingBg(ctx,W,H,x,y,w,h);
      const bgLum=rgb[0]*.299+rgb[1]*.587+rgb[2]*.114;
      bgLumSum+=bgLum;bgNum++;
      const imgData=ctx.getImageData(x,y,w,h).data;
      const clean=baseCtx&&!line.ocr?baseCtx.getImageData(x,y,w,h).data:null;
      // Estimate original ink luminance from pixels diverging strongly from background.
      for(let i=0;i<imgData.length;i+=16){
        const dr=Math.abs(imgData[i]-rgb[0])+Math.abs(imgData[i+1]-rgb[1])+Math.abs(imgData[i+2]-rgb[2]);
        const delta=clean?Math.abs(imgData[i]-clean[i])+Math.abs(imgData[i+1]-clean[i+1])+Math.abs(imgData[i+2]-clean[i+2]):dr;
        if(delta>110){
          const key=(imgData[i]>>4)*256+(imgData[i+1]>>4)*16+(imgData[i+2]>>4);
          const color=palette.get(key)||{count:0,rgb:[imgData[i],imgData[i+1],imgData[i+2]]};
          color.count++;palette.set(key,color);
        }
        if(delta>60){inkLumSum+=imgData[i]*.299+imgData[i+1]*.587+imgData[i+2]*.114;inkNum++;}
      }
      let useBase=false;
      if(baseCtx&&!line.ocr){
        const bData=clean;
        let diff=0,cnt=0;
        for(let i=0;i<imgData.length;i+=16){
          diff+=Math.abs(imgData[i]-bData[i])+Math.abs(imgData[i+1]-bData[i+1])+Math.abs(imgData[i+2]-bData[i+2]);
          cnt++;
        }
        // Only trust base layer if text-op filter actually erased text here (not Form XObject).
        if(cnt&&diff>0)useBase=true;
      }
      if(useBase&&box.h>=12&&!line.tilted){
        // Remove thin underline runs even when their length differs from the
        // surrounding line. Both sides must be the same background.
        const restored=baseCtx.getImageData(x,y,w,h),d=restored.data;
        const delta=(i,j)=>Math.abs(d[i]-d[j])+Math.abs(d[i+1]-d[j+1])+Math.abs(d[i+2]-d[j+2]);
        const band=Math.ceil(box.h*.095);
        for(let yy=Math.floor(h*.57);yy<h-band-1;yy++){
          let start=-1;
          for(let xx=0;xx<=w;xx++){
            const i=(yy*w+xx)*4,up=i-4*w*band,down=i+4*w*band;
            if(xx<w&&delta(up,down)<45&&delta(i,up)>85){
              if(start<0)start=xx;
              continue;
            }
            if(start>=0&&xx-start>Math.max(10,box.h*.50)&&xx-start<w*.99){
              for(let u=start;u<xx;u++){
                const offset=(yy*w+u)*4;
                d.copyWithin(offset,offset-4*w*band,offset-4*w*band+4);
              }
            }
            start=-1;
          }
        }
        ctx.putImageData(restored,x,y);
      }else if(useBase)ctx.drawImage(base,x,y,w,h,x,y,w,h);
      if(useBase&&uniformity>.53){
        // A PPT shadow can be raster ink behind live glyphs. If most pixels in
        // the clean layer match the perimeter, remove residual ink within the run.
        let near=0,changed=0;
        for(let i=0;i<clean.length;i+=16){
          if(Math.abs(clean[i]-rgb[0])+Math.abs(clean[i+1]-rgb[1])+Math.abs(clean[i+2]-rgb[2])<55)near++;
          else changed++;
        }
        // Keep borders and arrows that cross the perimeter. Only remove an
        // interior residue (shadow or isolated underline) on flat backgrounds.
        let residue=0;
        for(let row=Math.floor(h*.15);row<h*.88;row++){
          let run=0;
          for(let col=0;col<w;col++){
            const i=(row*w+col)*4;
            const far=Math.abs(clean[i]-rgb[0])+Math.abs(clean[i+1]-rgb[1])+Math.abs(clean[i+2]-rgb[2])>85;
            if(far){residue++;run++;}
            else run=0;
            if(run>w*.065&&row>h*.62&&run>10)residue+=2;
          }
        }
        if(near>changed*1.4&&residue>w*h*.024){
          ctx.fillStyle='rgb('+rgb.join(',')+')';
          const inset=Math.max(0,Math.floor(box.h*.04));
          ctx.fillRect(Math.floor(box.x)-1,Math.floor(box.y)+inset,Math.ceil(box.w)+4,Math.ceil(box.h)-2*inset);
          continue;
        }
      }
      if(!useBase){ctx.fillStyle='rgb('+rgb[0]+','+rgb[1]+','+rgb[2]+')';ctx.fillRect(x,y,w,h);}
    }
    const avgBg=bgNum?bgLumSum/bgNum:255;
    if(inkNum>3){
      const avgInk=inkLumSum/inkNum;
      g.light=avgInk>165&&avgBg<150;
    }else g.light=avgBg<115;
    const color=[...palette.values()].sort((a,b)=>b.count-a.count)[0]?.rgb;
    if(color){
      cleanUnderlines(ctx,g,color);
      const [r,gc,b]=color,lum=.299*r+.587*gc+.114*b;
      if(Math.abs(lum-avgBg)>75||Math.max(...color)-Math.min(...color)>105)g.ink='rgb('+color.join(',')+')';
    }
  }
}
const NO_START=/^[，。！？、；：）》】」』”’.,!?;:)\]}]$/;
const NO_END=/^[（《【「『“‘(\[{]$/;
function safeFontText(value,font){
  const raw=String(value||'').replace(/[\uE000-\uF8FF]/g,'•').replace(/[\r\n\t]+/g,' ').replace(/\s{2,}/g,' ').trim();
  let out='';
  for(const c of Array.from(raw)){
    try{font.widthOfTextAtSize(c,1);out+=c;}catch{}
  }
  return out;
}
function tokenizeText(value){
  const tokens=[],chars=Array.from(value);
  let word='';
  for(let i=0;i<chars.length;i++){
    const c=chars[i];
    if(/[A-Za-z0-9._%+-]/.test(c)){word+=c;continue;}
    if(word){tokens.push(word);word='';}
    if((c==='—'&&chars[i+1]==='—')||(c==='…'&&chars[i+1]==='…')){tokens.push(c+chars[++i]);continue;}
    tokens.push(c);
  }
  if(word)tokens.push(word);
  return tokens;
}
const CANVAS_FONT='"Microsoft YaHei UI","PingFang SC","Noto Sans CJK SC","Noto Sans SC",sans-serif';
function fitted(g,scale,font,ctx){
  const W=Math.max(8,g.w/scale),H=Math.max(8,g.h/scale);
  const value=safeFontText(g.value,font);
  if(!value)return {size:10,lines:[],widths:[]};
  const useCanvas=!!ctx;
  const widths=new Map();
  const charW=c=>{if(!widths.has(c))widths.set(c,font.widthOfTextAtSize(c,1));return widths.get(c);};
  const strW=(s,sz)=>{
    if(useCanvas){ctx.font='400 '+(sz*scale).toFixed(2)+'px '+CANVAS_FONT;return ctx.measureText(s).width/scale;}
    let sum=0;for(const c of Array.from(s))sum+=charW(c)*sz;return sum;
  };
  const tokens=tokenizeText(value);
  // A short label should fit on one line if a small size adjustment suffices.
  let size=Math.min(g.size/scale,H*.94),lines=[];
  if(strW(value,size)<=W*1.16)size=Math.min(size,W*size/Math.max(1,strW(value,size))*.998);
  for(let i=0;i<75;i++){
    lines=[];
    let cur='',used=0;
    const maxW=W;
    for(const tok of tokens){
      const tw=strW(tok,size);
      if(!cur&&tok===' ')continue;
      if((cur||tok.length>1)&&used+tw>maxW){
        if(tok.length===1&&NO_START.test(tok)){
          if(used+tw<=W*1.08){cur+=tok;used+=tw;continue;}
          const arr=Array.from(cur);
          if(arr.length>1&&!NO_END.test(arr[arr.length-1])){
            const pulled=arr.pop();
            lines.push(arr.join('').trimEnd());
            cur=pulled+tok;used=strW(cur,size);continue;
          }
        }
        const arr=Array.from(cur);
        if(arr.length>1&&NO_END.test(arr[arr.length-1])){
          const pulled=arr.pop();
          lines.push(arr.join('').trimEnd());
          cur=pulled+(tok===' '?'':tok);used=strW(cur,size);continue;
        }
        if(cur.trim())lines.push(cur.trimEnd());
        if(tok===' '){cur='';used=0;continue;}
        if(tw>maxW&&tok.length>1){
          cur='';used=0;
          for(const c of Array.from(tok)){
            const cw=strW(c,size);
            if(cur&&used+cw>maxW){lines.push(cur);cur='';used=0;}
            cur+=c;used+=cw;
          }
        }else{cur=tok;used=tw;}
      }else{cur+=tok;used+=tw;}
    }
    if(cur.trim())lines.push(cur.trimEnd());
    const lineH=lines.length>1?1.24:1.08;
    if(size*(lines.length*lineH-(lineH-1))<=H&&lines.every(l=>strW(l,size)<=W*1.01))break;
    size*=.925;
  }
  // Balance Chinese lines so the last character or punctuation isn't stranded.
  if(lines.length>1&&lines.length<40){
    for(let i=lines.length-1;i>0;i--){
      let a=Array.from(lines[i-1]),b=lines[i];
      while(a.length>=3&&strW(a.join(''),size)>strW(b,size)+size*1.35){
        let n=1;
        while(n<a.length&&(NO_START.test(a.at(-n))||NO_END.test(a.at(-n-1))))n++;
        const tail=a.slice(-n).join('');
        if(n>=a.length||/[a-zA-Z0-9%—…]/.test(tail)||strW(tail+b,size)>W)break;
        b=tail+b;a.length-=n;
      }
      lines[i-1]=a.join('');lines[i]=b;
    }
  }
  return {size,lines,widths:lines.map(l=>strW(l,size))};
}
function paintCanvasText(image,scale,pageSize,drawing){
  const ctx=image.getContext('2d');
  ctx.save();
  ctx.textAlign='left';ctx.textBaseline='alphabetic';
  const placements=[];
  for(const item of drawing){
    const {g,size:pt,lines,widths:lws}=item;
    if(!lines.length)continue;
    const W=Math.max(8,g.w/scale),H=Math.max(8,g.h/scale);
    const lineStep=pt*1.24,blockH=pt*(lines.length*1.24-.24);
    const baseX=Math.max(4,g.x/scale),top=Math.max(4,g.y/scale+(g.topAligned?Math.min(pt*.08,Math.max(0,(H-blockH)/2)):Math.max(0,(H-blockH)/2)));
    ctx.fillStyle=g.ink||(g.light?'#ffffff':'#131720');
    ctx.font='400 '+(pt*scale).toFixed(2)+'px '+CANVAS_FONT;
    lines.forEach((text,i)=>{
      const lw=lws[i]||0;
      let lx=baseX;
      if(g.align==='center')lx=baseX+Math.max(0,(W-lw)/2);
      else if(g.align==='right')lx=baseX+Math.max(0,W-lw);
      lx=Math.max(4,Math.min(pageSize.width-Math.min(lw,pageSize.width-8)-4,lx));
      const baselineTop=top+pt*.86+lineStep*i;
      ctx.fillText(text,lx*scale,baselineTop*scale,W*scale);
      const ly=Math.max(4,pageSize.height-baselineTop);
      placements.push({text,pt,lx,ly});
    });
  }
  ctx.restore();
  return placements;
}
async function exportPage(j,n){
  const page=await j.input.getPage(n);
  guardBook(j);
  const size=page.getViewport({scale:1}),scale=Math.min(2.65,2450/Math.max(size.width,size.height));
  const v=page.getViewport({scale});
  bookNote('正在读取第 '+n+' / '+j.input.numPages+' 页…');
  const image=await renderBookPage(j,page,v);
  const {boxes:raw,background,slivers=[]}=await visibleLayer(page,v,image,filter=>renderBookPage(j,page,v,filter));
  guardBook(j);
  const regions=j.scan||!raw.some(b=>/\p{L}/u.test(b.text))?[{x:0,y:0,w:image.width,h:image.height}]:
    imageRegions(page.imageCoordinates,image.width,image.height);
  const scanned=regions.length>0;
  const extra=scanned?await scanBook(j,background||image,n,regions):[];
  for(const b of slivers)image.getContext('2d').drawImage(background,b.x,b.y,b.w,b.h,b.x,b.y,b.w,b.h);
  const combined=raw.slice();
  for(const b of extra){
    if(b.confidence<52||b.text.length<3&&b.confidence<88||/^[|~]/.test(b.text)&&b.confidence<85||
       /^[a-zA-Z ]+$/.test(b.text)&&b.w<b.h*.27*b.text.replace(/ /g,'').length)continue;
    if(!raw.some(a=>overlapRatio(a,b)>.42))combined.push({...b,order:combined.length});
  }
  const groups=paragraphs(dedupeBoxes(combined));
  await translateBlocks(j,groups,n);
  guardBook(j);
  if(groups.length)clearInk(image,background,v,groups);
  if(background)background.width=0;
  const imgCtx=image.getContext('2d');
  const drawing=groups.map(g=>({g,...fitted(g,scale,j.font,imgCtx)}));
  const placements=paintCanvasText(image,scale,size,drawing);
  const jpg=await new Promise((ok,fail)=>image.toBlob(blob=>blob?ok(blob):fail(fault('INVALID')),'image/jpeg',.945));
  image.width=0;
  guardBook(j);
  const picture=await j.out.embedJpg(await jpg.arrayBuffer());
  guardBook(j);
  // Finish building this page before appending it, so pause/retry cannot duplicate pages.
  const dest=j.out.addPage([size.width,size.height]);
  try{
    dest.drawImage(picture,{x:0,y:0,width:size.width,height:size.height});
    if(placements.length){
      // Add an invisible searchable/copyable text layer aligned with the crisp canvas typography.
      dest.pushOperators(PDFLib.pushGraphicsState(),PDFLib.setTextRenderingMode(3));
      for(const {text,pt,lx,ly} of placements){
        dest.drawText(text,{font:j.font,size:pt,x:lx,y:ly});
      }
      dest.pushOperators(PDFLib.popGraphicsState());
    }
  }catch(e){j.out.removePage(j.out.getPageCount()-1);throw e;}
  if(!groups.length)j.unchanged.push(n);
  if(scanned)j.scanned++;
  j.blocks+=groups.length;j.done=n;
  by('pdf-progress').value=n;
  page.cleanup();
}
async function translateBook(){
  if(!pdf||bookJob?.running||bookJob?.url)return;
  const signature=p=>JSON.stringify([p.service,p.models[p.service],p.service==='custom'?p.base:'',p.source]);
  if(bookJob&&signature(bookJob.pref)!==signature(active)){
    bookNote('服务、模型或源语言已改变。请切回原设置继续，或点「重新翻译」。',true);return;
  }
  if(active.source==='zh'&&!active.models[active.service]){bookNote('中文输出需要外语原文，请将来源语言设为自动或指定外语。',true);return;}
  if(!window.confirm('将'+(bookJob?'继续':'开始')+'翻译整份 PDF（共 '+pdf.numPages+' 页）。使用 '+SERVICES[active.service].label+' 处理可识别的文字，不上传原图。在线引擎可能收费或限流。导出的新文件保留页面背景，复杂排版和扫描内容请核对。'))return;
  if(!bookJob)bookJob={input:pdf,pref:{...active},scan:by('scan-all').checked,lang:by('ocr-lang').value,cache:new Map(),unchanged:[],done:0,blocks:0,scanned:0};
  const j=bookJob;
  j.running=true;j.ctrl=new AbortController();j.request=desktopRequest({...active},true);by('ocr-lang').disabled=by('restart-pdf').hidden=true;
  by('scan-all').disabled=true;by('pause-pdf').hidden=false;by('translate-pdf').hidden=true;
  const progress=by('pdf-progress');progress.hidden=false;progress.max=pdf.numPages;progress.value=j.done;
  try{
    if(!j.font){
      bookNote('正在准备中文字体…');
      const binary=await (await fetch(lib('NotoSansSC.ttf'))).arrayBuffer();
      guardBook(j);j.out=await PDFLib.PDFDocument.create();j.out.registerFontkit(fontkit);
      j.out.setTitle('中文译本 · '+by('filename').textContent);j.out.setCreator('HuaCi 3.1.0');
      j.font=await j.out.embedFont(binary,{subset:true,customName:'HuaCiSC'});
    }
    for(let n=j.done+1;n<=j.input.numPages;n++){
      guardBook(j);await exportPage(j,n);
    }
    guardBook(j);by('pause-pdf').hidden=true;bookNote('正在嵌入中文字体并生成文件…');
    const data=await j.out.save({useObjectStreams:false,objectsPerTick:12});
    guardBook(j);
    j.url=URL.createObjectURL(new Blob([data],{type:'application/pdf'}));
    const link=by('download-pdf');link.href=j.url;
    link.download=by('filename').textContent.replace(/\.pdf$/i,'')+'-中文译本.pdf';
    link.hidden=false;
    bookNote('已生成 '+j.done+' 页 · 处理 '+j.blocks+' 段 · OCR '+j.scanned+' 页。'+(j.unchanged.length?'第 '+j.unchanged.slice(0,15).join('、')+(j.unchanged.length>15?' 等':'')+' 页未发现可翻译外文，按原样保留。':'请下载并核对排版。'));
    j.ocr?.terminate();j.ocr=null;
    j.font=null;j.out=null;j.cache.clear();
  }catch(e){
    if(bookJob!==j)return;
    const reason=j.ctrl.signal.aborted?'已暂停':e.code==='BUSY'?'服务限流或今日额度已用完':Object.hasOwn(FAULTS,e.code)?noteOf(e):'处理失败，请确认文档与服务可用';
    bookNote(reason+'。已完成 '+j.done+' 页，保持当前窗口可继续。',!j.ctrl.signal.aborted);
    by('translate-pdf').textContent='继续翻译';by('translate-pdf').hidden=false;
  }finally{j.running=false;if(bookJob===j){by('pause-pdf').hidden=true;by('restart-pdf').hidden=false;by('ocr-lang').disabled=false;}}
}
by('pause-pdf').onclick=()=>{bookJob?.ctrl?.abort();bookJob?.renderer?.cancel();bookNote('正在暂停…');};
by('translate-pdf').onclick=translateBook;

by('restart-pdf').onclick=()=>{if(pdf&&!bookJob?.running&&confirm('放弃当前译本和进度，重新选择识别选项？')){resetBook();by('translate-pdf').textContent='翻译全部 '+pdf.numPages+' 页';}};

