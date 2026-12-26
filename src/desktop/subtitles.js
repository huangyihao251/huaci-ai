// Explicit start and stop. Only visible cues or showing text tracks are read.
function captionReader(request,onClose){
  const host=el(null,'div');
  host.setAttribute('data-huaci-toolbar','subs');
  host.style.cssText='all:initial!important;position:fixed!important;bottom:14%!important;left:50%!important;transform:translateX(-50%)!important;z-index:2147483646!important;width:max-content!important;max-width:85vw!important';
  const root=host.attachShadow({mode:'closed'});
  const ui=el(root,'div');
  ui.style.cssText='background:#0d1428ed;color:white;font:600 18px/1.6 system-ui;border-radius:10px;display:flex;padding:8px 15px;gap:12px;align-items:center;box-shadow:0 3px 20px #0003';
  const label=el(ui,'span','','字幕翻译已开启，请播放视频并打开原字幕');
  const exit=btn(ui,'关闭字幕','',stop,'close',true);
  exit.style.cssText='background:transparent;color:white;border:0;cursor:pointer;padding:5px';
  let ctrl,id=0,previous='',timer,delay,dead=false,lastPage=location.href.split('#')[0];
  const cache=new Map();
  function stop(){
    dead=true;clearInterval(timer);clearTimeout(delay);ctrl?.abort();host.remove();onClose();
  }
  function cue(){
    const videos=Array.from(document.querySelectorAll('video')).filter(v=>v.isConnected&&v.getBoundingClientRect().width>1);
    const v=videos.find(v=>!v.paused)||videos[0];
    if(v){
      for(const tr of Array.from(v.textTracks||[])){
        if(tr.mode!=='showing'||!['captions','subtitles'].includes(tr.kind))continue;
        const text=Array.from(tr.activeCues||[]).map(x=>x.text||'').join(' ').replace(/<[^>]+>/g,'').trim();if(text)return text;
      }
    }
    return [...document.querySelectorAll('.ytp-caption-segment,.bpx-player-subtitle-panel-text,.player-timedtext,.vjs-text-track-display .vjs-text-track-cue,.captions-display--captions-cue-text')]
      .filter(n=>n.getClientRects().length&&!n.closest('[hidden],[aria-hidden=true]')&&(!n.checkVisibility||n.checkVisibility({opacityProperty:true,visibilityProperty:true}))).map(n=>n.innerText).join(' ').replace(/\s+/g,' ').trim();
  }
  function tick(){
    if(dead||!chrome.runtime?.id)return stop();
    const nowPage=location.href.split('#')[0];
    if(nowPage!==lastPage){lastPage=nowPage;previous='';++id;clearTimeout(delay);cache.clear();ctrl?.abort();label.textContent='已切换视频，等待字幕…';return;}
    const parent=document.fullscreenElement||document.documentElement;
    if(host.parentElement!==parent)parent.append(host);
    const text=cue().slice(0,1200);
    if(text===previous)return;
    const extending=previous&&text.startsWith(previous);
    previous=text;clearTimeout(delay);
    const version=++id;
    if(!text){ctrl?.abort();label.textContent='等待字幕…';return;}
    if(cache.has(text)){ctrl?.abort();label.textContent=cache.get(text);return;}
    if(!extending&&label.textContent==='等待字幕…')label.textContent='翻译中…';
    delay=setTimeout(async()=>{
      ctrl?.abort();
      try{
        ctrl=new AbortController();
        const value=await request({kind:'text',action:'translate',text,ephemeral:true},ctrl.signal);
        if(dead||version!==id)return;
        if(cache.size>180)cache.delete(cache.keys().next().value);
        cache.set(text,value);label.textContent=value;
      }catch(e){if(version===id&&!dead&&e.code!=='ABORT')label.textContent=noteOf(e);}
    },extending?540:380);
  }
  timer=setInterval(tick,260);tick();return stop;
}
