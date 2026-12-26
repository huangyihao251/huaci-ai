// The content script never receives credentials. Persistent mode is opt-in.
// A non-exportable CryptoKey in this extension's IndexedDB is not an OS account lock.
function localVault(service='deepseek',scope='') {
  const slot=service==='deepseek'?'active':'service:'+service+scope;
  async function record(mode,value) {
    const db=await new Promise((ok,fail)=>{
      const op=indexedDB.open('huaci-v2-secrets',1);
      op.onupgradeneeded=()=>op.result.createObjectStore('keys');
      op.onerror=op.onblocked=()=>fail(fault('STORAGE'));
      op.onsuccess=()=>ok(op.result);
    });
    try{
      return await new Promise((ok,fail)=>{
        const tx=db.transaction('keys',mode==='get'?'readonly':'readwrite');
        const store=tx.objectStore('keys');
        const op=mode==='set'?store.put(value,slot):mode==='del'?store.delete(slot):store.get(slot);
        tx.oncomplete=()=>ok(op.result);
        tx.onerror=tx.onabort=()=>fail(fault('STORAGE'));
      });
    }finally{db.close();}
  }
  const SESSION='huaciTemporaryKeyV2'+(service==='deepseek'?'':service+scope);
  async function status() {
    try{
      const session=await chrome.storage.session.get(SESSION);
      if(session[SESSION])return {configured:true,remember:false};
      const saved=await record('get');
      return {configured:!!saved,remember:!!saved};
    }catch{throw fault('STORAGE');}
  }
  async function load() {
    try{
      const session=await chrome.storage.session.get(SESSION);
      if(session[SESSION])return session[SESSION];
      const saved=await record('get');
      if(!saved)return '';
      const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:saved.iv},saved.wrappingKey,saved.box);
      try{return new TextDecoder().decode(raw);}finally{new Uint8Array(raw).fill(0);}
    }catch{throw fault('STORAGE');}
  }
  async function save(value,remember) {
    const key=serviceKey(service,value);
    try{
      if(remember) {
        const wrappingKey=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
        const iv=crypto.getRandomValues(new Uint8Array(12)),raw=new TextEncoder().encode(key);
        try{
          const box=await crypto.subtle.encrypt({name:'AES-GCM',iv},wrappingKey,raw);
          await record('set',{wrappingKey,iv,box});
        }finally{raw.fill(0);}
        await chrome.storage.session.remove(SESSION);
      }else{
        await record('del');
        await chrome.storage.session.set({[SESSION]:key});
      }
      return await status();
    }catch{throw fault('STORAGE');}
  }
  async function forget() {
    try{
      await chrome.storage.session.remove(SESSION);
      await record('del');
      return await status();
    }catch{throw fault('STORAGE');}
  }
  return {status,load,save,forget};
}
