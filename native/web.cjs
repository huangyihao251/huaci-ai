'use strict';
// A sandboxed, isolated world only. Do not expose any APIs to the remote page.
const {ipcRenderer}=require('electron');
const ports=new Map(),listeners=[];
const chrome={runtime:{id:'huaci',
  onMessage:{addListener:fn=>listeners.push(fn)},
  connect(){
    const id=crypto.randomUUID();
    return {postMessage:m=>ipcRenderer.send('request',id,m),
      disconnect(){ports.delete(id);ipcRenderer.send('cancel',id);},
      onMessage:{addListener:fn=>ports.set(id,fn)},onDisconnect:{addListener(){}}};
  }
}};
ipcRenderer.on('reply',(_e,{id,data})=>ports.get(id)?.(data));
ipcRenderer.on('action',(_e,msg)=>{for(const fn of listeners)fn(msg,{id:'huaci'},()=>{});});
