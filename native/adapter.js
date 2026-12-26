const bridgeUI=window.huaci,channels=new Map(),onChange=[];
bridgeUI.onReply(({id,data})=>channels.get(id)?.(data));
bridgeUI.onState(changes=>onChange.forEach(fn=>fn(changes,'local')));
const chrome={
  runtime:{id:'huaci',getURL:p=>new URL('/'+p,location.origin).href,connect(){
    const id=crypto.randomUUID();
    return {onMessage:{addListener:fn=>channels.set(id,fn)},onDisconnect:{addListener(){}},
      postMessage:job=>bridgeUI.request(id,job),disconnect(){channels.delete(id);bridgeUI.cancel(id);}};
  }},
  permissions:{request:async()=>true},commands:{getAll:async()=>[]},
  storage:{onChanged:{addListener:fn=>onChange.push(fn)},session:{get:async()=>({}),remove:async()=>{}}}
};
