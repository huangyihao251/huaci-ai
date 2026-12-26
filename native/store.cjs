// Only the main process can access persistent credentials or make model requests.
const {app,safeStorage}=require('electron');
const fs=require('node:fs'),path=require('node:path');
const db=path.join(app.getPath('userData'),'huaci.json'),temporary=new Map();
let state={config:{service:'ollama',hover:true,rev:'first'}},host;
if(fs.existsSync(db))state=JSON.parse(fs.readFileSync(db,'utf8'));
function bindWindow(callbacks){host=callbacks;}
function persist(next){
  fs.mkdirSync(path.dirname(db),{recursive:true});
  fs.writeFileSync(db+'.tmp',JSON.stringify(next),{mode:0o600});
  fs.renameSync(db+'.tmp',db);state=next;
}
function localVault(id='deepseek',scope=''){
  const slot='key:'+id+scope;
  const status=async()=>({configured:!!(temporary.has(slot)||state[slot]),remember:!!state[slot]});
  return {status,async load(){
    if(temporary.has(slot))return temporary.get(slot);
    if(!state[slot])return '';
    try{return (await safeStorage.decryptStringAsync(Buffer.from(state[slot],'base64'))).result;}catch{throw fault('STORAGE');}
  },async save(raw,remember){
    const value=serviceKey(id,raw);
    try{
      if(remember&&!await safeStorage.isAsyncEncryptionAvailable())throw fault('STORAGE');
      persist({...state,[slot]:remember?(await safeStorage.encryptStringAsync(value)).toString('base64'):undefined});
      if(remember)temporary.delete(slot);else temporary.set(slot,value);
      return status();
    }catch{throw fault('STORAGE');}
  },async forget(){
    persist({...state,[slot]:undefined});temporary.delete(slot);return status();
  }};
}
const storage={
  async setAccessLevel(){},
  async get(k){return {[k]:state[k]};},
  async set(data){persist({...state,...data});host.notify(data);},
  async remove(k){persist({...state,[k]:undefined});host.notify({[k]:null});}
};
const chrome={
  storage:{local:storage},
  runtime:{id:'huaci',getURL:p=>'https://app.huaci.invalid/'+p,getManifest:()=>({permissions:[]}),openOptionsPage:()=>host.show('setup')},
  permissions:{contains:async r=>!r.permissions},
  scripting:{getRegisteredContentScripts:async()=>[],registerContentScripts:async()=>{}},
  tabs:{query:async()=>[],get:async id=>id}
};
const nativeState='独立桌面版',nativePort=null,bridge=async()=>{},capture=id=>host.capture(id);
