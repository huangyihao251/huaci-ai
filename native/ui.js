async function bindDesktop(){
  const mac=bridgeUI.platform==='darwin';
  if(typeof Translator==='undefined')by('service').querySelector('option[value=local]')?.remove();
  const pageKey=mac?'⌘ + Shift + B':'Ctrl + Shift + B';
  by('key-page').textContent=by('web-key').textContent=pageKey;
  const status=by('selection-status'),tip=by('selection-note');
  bridgeUI.onReceive(async data=>{
    if(data.image){
      if(!by('document').hidden&&!confirm('打开截图将替换当前文档并清除翻译进度，是否继续？'))return;
      location.hash='files';
      const bytes=Uint8Array.from(atob(data.image.split(',')[1]),c=>c.charCodeAt(0));
      await loadFile(new Blob([bytes],{type:'image/jpeg'}),'网页截图');
    }else if(data.page==='text'){
      location.hash='text';
      if(data.text)studio.setText(data.text);
      tip.textContent=data.note||'已读取选区。请核对后再点击翻译，或按 Ctrl / ⌘ + Enter。';
      studio.focus();
    }else if(data.page)location.hash=data.page;
  });
  by('open-page').onsubmit=async e=>{
    e.preventDefault();const message=by('web-status');
    message.textContent='正在打开…';
    try{message.textContent=await bridgeUI.web(by('address').value.trim());}
    catch{message.textContent='打开失败，请检查网址和网络。';}
  };
  const hotkey=await bridgeUI.ready();
  by('key-selection').textContent=by('key-selection2').textContent=hotkey||'未注册';
  status.textContent=hotkey?'跨应用划词已就绪 · '+hotkey:'快捷键被占用，请关闭冲突程序或直接粘贴';
  if(mac)tip.textContent='首次使用快捷键时请允许辅助功能访问。也可粘贴。预览后点击翻译才会提交。';
}
