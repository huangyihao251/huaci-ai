'use strict';
const {app,BrowserWindow,Menu,Tray,session,ipcMain,globalShortcut,systemPreferences,dialog}=require('electron');
const path=require('node:path'),fs=require('node:fs'),{execFile}=require('node:child_process');
const origin='https://app.huaci.invalid',settings=origin+'/settings.html';
const mac=process.platform==='darwin',webWindows=new Map(),pending=new Map();
let main,tray,backend,ready=false,hotkey='',reading=false,quitting=false;
const isWeb=url=>{
  try{const u=new URL(url);return !u.username&&!u.password&&u.hostname!=='app.huaci.invalid'&&
    (u.protocol==='https:'||u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname));}catch{return false;}
};
const isUI=e=>main&&!main.isDestroyed()&&e.sender===main.webContents&&e.senderFrame===e.sender.mainFrame&&e.senderFrame.url.split('#')[0]===settings;
function show(page,data={}){
  if(!main||main.isDestroyed())return;
  if(main.isMinimized())main.restore();
  main.show();main.focus();
  if(ready&&page)main.webContents.send('receive',{page,...data});
}
function notify(data){
  if(ready)main.webContents.send('storage',Object.fromEntries(Object.entries(data).map(([k,v])=>[k,{newValue:v}])));
  if(data.config)for(const win of webWindows.values())win.webContents.send('action',{intent:'huaci-prefs'});
}
async function capture(id){
  const win=webWindows.get(id);if(!win||!win.isFocused())throw Error('unavailable');
  const bitmap=await win.webContents.capturePage();
  if(win.isDestroyed()||!win.isFocused())return;
  show('files',{image:'data:image/jpeg;base64,'+bitmap.toJPEG(92).toString('base64')});
}
function abortRequests(wcId){
  for(const [key,ctrl] of pending)if(key.startsWith(wcId+':')){ctrl.abort();pending.delete(key);}
}
function secureWindow(win,remote){
  const wc=win.webContents,id=wc.id;
  wc.setWindowOpenHandler(()=>({action:'deny'}));
  const guard=(e,url)=>{if(!remote||!isWeb(url))e.preventDefault();};
  wc.on('will-navigate',guard);wc.on('will-redirect',guard);
  wc.on('will-attach-webview',e=>e.preventDefault());
  wc.on('did-start-navigation',(_e,_url,inPlace,top)=>{if(top&&!inPlace)abortRequests(id);});
  wc.on('destroyed',()=>abortRequests(id));
}
function blockPermissions(ses){
  ses.setPermissionRequestHandler((_wc,_p,reply)=>reply(false));
  ses.setPermissionCheckHandler(()=>false);
}
function assets(req){
  const url=new URL(req.url);
  if(url.origin!==origin||req.method!=='GET')return new Response('',{status:403});
  const part=url.pathname.slice(1);
  if(!/^(?:settings\.(?:html|js|css)|(?:lib|icons)\/[a-zA-Z0-9_./-]+)$/.test(part)||part.includes('..'))return new Response('',{status:404});
  const mime={html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',mjs:'text/javascript',png:'image/png',wasm:'application/wasm',ttf:'font/ttf'};
  try{
    return new Response(fs.readFileSync(path.join(__dirname,'ui',part)),{headers:{
      'Content-Type':mime[part.split('.').pop()]||'application/octet-stream',
      'Content-Security-Policy':"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-src 'none'; frame-ancestors 'none'"
    }});
  }catch{return new Response('',{status:404});}
}
function readSelection(){
  if(reading||!ready)return;
  const focused=BrowserWindow.getFocusedWindow();
  if(focused&&webWindows.has(focused.webContents.id)){
    focused.webContents.send('action',{intent:'preview'});return;
  }
  if(mac&&!systemPreferences.isTrustedAccessibilityClient(true)){
    show('text',{note:'请在系统设置的隐私与安全性中允许 HuaCi 使用辅助功能，再试一次。也可手动粘贴。'});return;
  }
  const program=mac?'/usr/bin/osascript':path.join(__dirname,'HuaCiSelection.exe');
  reading=true;
  execFile(program,mac?[path.join(__dirname,'selection.applescript')]:['--selection'],
    {encoding:'utf8',windowsHide:true,timeout:2800,maxBuffer:60000},(error,out)=>{
      reading=false;const value=error?'':out.trim();
      if(value&&value.length<=12000&&!backend.hasSecret(value))show('text',{text:value});
      else show('text',{note:value?'选区过长或含敏感信息，已跳过。':'未读到可用选区，原文框保持不变。请检查权限或重新粘贴。'});
    });
}
function webActions(win){
  const open=mode=>()=>win.webContents.send('action',{intent:'open-reader',mode,shortcut:mac?'⌘ + Shift + B':'Ctrl + Shift + B'});
  return [
    {label:'划词翻译',accelerator:'CmdOrCtrl+Shift+T',click:open('selection')},
    {label:'双语翻译 / 原文',accelerator:'CmdOrCtrl+Shift+B',click:open('page')},
    {label:'截图与提问',click:openCapture},{label:'翻译 / 关闭字幕',click:open('subtitles')},
    {type:'separator'},{label:'返回划词 AI',click:()=>show('text')},{role:'copy'},{role:'paste'},
    {role:'reload'},{role:'close'}
  ];
  function openCapture(){capture(win.webContents.id).catch(()=>{});}
}
async function openWeb(e,url){
  if(!isUI(e)||typeof url!=='string'||url.length>2048||!isWeb(url))return '请使用 HTTPS 网页地址，或本机 HTTP 地址。';
  const ses=session.fromPartition('hc-web');
  if(webWindows.size>=6)return '请先关闭不用的网页窗口。';
  const win=new BrowserWindow({width:1120,height:800,title:'HuaCi · 网页阅读',
    webPreferences:{session:ses,preload:path.join(__dirname,'web.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}});
  secureWindow(win,true);
  const wc=win.webContents,id=wc.id;
  webWindows.set(id,win);win.on('closed',()=>webWindows.delete(id));
  const actions=webActions(win),menu=Menu.buildFromTemplate([{label:'网页翻译',submenu:actions},{role:'editMenu'}]);
  if(!mac)win.setMenu(menu);
  wc.on('context-menu',()=>Menu.buildFromTemplate(actions).popup({window:win}));
  wc.on('before-input-event',(event,input)=>{
    if(input.type==='keyDown'&&(mac?input.meta:input.control)&&input.shift&&['KeyB','KeyT'].includes(input.code)){
      event.preventDefault();if(!input.isAutoRepeat)actions[input.code==='KeyB'?1:0].click();
    }
  });
  try{await win.loadURL(url);return '网页已打开。';}
  catch{if(!win.isDestroyed())win.close();return '无法加载该网页，请检查网址或网络。';}
}
function setupIPC(){
  ipcMain.handle('open-web',openWeb);
  ipcMain.on('preview',(e,text)=>{
    if(!webWindows.has(e.sender.id)||e.senderFrame!==e.sender.mainFrame||typeof text!=='string'||text.length>12000||backend.hasSecret(text))return;
    show('text',{text,note:text?'':'请选中文字或直接粘贴。'});
  });
  ipcMain.handle('ready',e=>{if(!isUI(e))return '';ready=true;return hotkey;});
  ipcMain.on('cancel',(e,id)=>{if(e.senderFrame===e.sender.mainFrame&&typeof id==='string')pending.get(e.sender.id+':'+id)?.abort();});
  ipcMain.on('request',async(e,id,m)=>{
    const wc=e.sender,frame=e.senderFrame,ui=isUI(e);
    if(!frame||frame!==wc.mainFrame||typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))return;
    if(!ui&&(!webWindows.has(wc.id)||!isWeb(frame.url)||!['prefs','text','page','follow','help','capture'].includes(m?.kind)))return;
    if(ui&&(m?.prefs?.bridge||m?.kind==='bridge'))return;
    const key=wc.id+':'+id,ctrl=new AbortController();
    if(pending.has(key))return;
    pending.set(key,ctrl);
    const send=data=>{if(!ctrl.signal.aborted&&!wc.isDestroyed()&&wc.mainFrame===frame)frame.send('reply',{id,data});};
    const sender={id:'huaci',url:frame.url,frameId:0,tab:ui?undefined:{id:wc.id}};
    try{
      const value=await backend.dispatch(m,sender,ctrl.signal,progress=>send({progress}));
      send({ok:true,value});
    }catch(err){send({ok:false,code:backend.safeCode(err)});}
    finally{pending.delete(key);}
  });
}
function createWindow(){
  ready=false;
  main=new BrowserWindow({width:980,height:800,minWidth:580,minHeight:540,show:false,title:'划词 AI · HuaCi',
    icon:path.join(__dirname,'ui/icons/i128.png'),webPreferences:{preload:path.join(__dirname,'preload.cjs'),
      contextIsolation:true,sandbox:true,nodeIntegration:false,backgroundThrottling:false}});
  secureWindow(main,false);
  main.once('ready-to-show',()=>main.show());
  main.on('close',e=>{if(!quitting){e.preventDefault();main.hide();}});
  main.webContents.on('will-prevent-unload',e=>{
    if(dialog.showMessageBoxSync(main,{type:'warning',message:'退出后将失去未下载的 PDF 和翻译进度。',buttons:['继续处理','退出'],cancelId:0})===1)e.preventDefault();
    else quitting=false;
  });
  if(!mac)main.setMenu(Menu.buildFromTemplate([{label:'划词 AI',submenu:[{label:'退出',accelerator:'Ctrl+Q',click:()=>app.quit()}]},{role:'editMenu'},{role:'viewMenu'}]));
  main.loadURL(settings+'#text');
}
if(!app.requestSingleInstanceLock())app.quit();
else{
  app.on('second-instance',()=>show());
  app.on('activate',()=>show());
  app.on('before-quit',()=>{quitting=true;});
  app.on('will-quit',()=>globalShortcut.unregisterAll());
  app.whenReady().then(()=>{
    backend=require('./backend.cjs');backend.bindWindow({show,notify,capture});
    const ui=session.defaultSession,web=session.fromPartition('hc-web');
    blockPermissions(ui);blockPermissions(web);
    web.on('will-download',e=>e.preventDefault());
    ui.protocol.handle('https',assets);
    setupIPC();
    if(globalShortcut.register('CommandOrControl+Alt+H',readSelection))hotkey=mac?'⌘ + ⌥ + H':'Ctrl + Alt + H';
    createWindow();
    tray=new Tray(path.join(__dirname,'ui/icons/i'+(mac?16:32)+'.png'));
    tray.setToolTip('划词 AI · HuaCi');
    tray.setContextMenu(Menu.buildFromTemplate([{label:'打开划词 AI',click:()=>show()},{label:'图片与 PDF',click:()=>show('files')},{label:'设置',click:()=>show('setup')},{type:'separator'},{label:'退出',click:()=>app.quit()}]));
    tray.on('click',()=>show());
  }).catch(()=>{dialog.showErrorBox('划词 AI','启动失败，请检查文件是否完整及本机配置目录是否可写。');app.quit();});
}
