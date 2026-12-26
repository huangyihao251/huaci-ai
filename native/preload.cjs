'use strict';
const {ipcRenderer,contextBridge}=require('electron');
const listen=channel=>fn=>ipcRenderer.on(channel,(_event,data)=>fn(data));
contextBridge.exposeInMainWorld('huaci',{
  platform:process.platform,
  request:(id,body)=>ipcRenderer.send('request',id,body),
  cancel:id=>ipcRenderer.send('cancel',id),
  onReply:listen('reply'),onState:listen('storage'),onReceive:listen('receive'),
  web:url=>ipcRenderer.invoke('open-web',url),ready:()=>ipcRenderer.invoke('ready')
});
