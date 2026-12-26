function requestWorker(job,signal,emit) {
  return new Promise((ok,fail)=>{
    if(signal?.aborted){fail(fault('ABORT'));return;}
    let port,ended=false,timer;
    const abort=()=>finish(fault('ABORT'));
    function finish(err,value) {
      if(ended)return;
      ended=true;clearTimeout(timer);
      signal?.removeEventListener('abort',abort);
      try{port?.disconnect();}catch{}
      if(err)fail(err);else ok(value);
    }
    try{
      port=chrome.runtime.connect({name:PORT});
      timer=setTimeout(()=>finish(fault('TIMEOUT')),104000);
      signal?.addEventListener('abort',abort,{once:true});
      port.onDisconnect.addListener(()=>{void chrome.runtime.lastError;finish(fault('UPDATED'));});
      port.onMessage.addListener(reply=>{
        if(typeof reply?.progress==='string'){if(!ended)emit?.(reply.progress);return;}
        if(reply?.ok)finish(null,reply.value);
        else finish(fault(reply?.code||'NETWORK'));
      });
      port.postMessage(job);
    }catch{finish(fault('UPDATED'));}
  });
}

function desktopRequest(pref,locked=false){
  async function exec(job,signal,emit,retried=false){
    try{
      if(job.kind==='follow'){
        if(pref.service==='local'||pref.service==='memory')throw fault('AIONLY');
        return await requestWorker({...job,rev:pref.rev},signal,emit);
      }
      checkJob(job);
      if(pref.service!=='local')return await requestWorker({...job,service:pref.service,rev:pref.rev},signal,emit);
      const answer=await localTranslate(job,pref,signal,emit);
      if(job.kind==='text'&&pref.history&&!job.ephemeral&&!signal?.aborted)
        await requestWorker({kind:'rememberLocal',job,answer}).catch(()=>{});
      return answer;
    }catch(e){
      if(!locked&&!retried&&e.code==='CHANGED'&&!signal?.aborted){
        const fresh=await requestWorker({kind:location.protocol==='chrome-extension:'||location.hostname==='app.huaci.invalid'?'status':'prefs'},signal).catch(()=>null);
        if(fresh&&fresh.rev){Object.assign(pref,fresh);return exec(job,signal,emit,true);}
      }
      throw e;
    }
  }
  return (job,signal,emit)=>exec(job,signal,emit,false);
}
