'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {build,root}=require('../build.cjs');
const read=p=>fs.readFileSync(path.join(root,p),'utf8').replace(/\r\n/g,'\n');
const version=require('../package.json').version;
function buildApp(){
  const {desktop,files}=build(),dest=path.join(root,'dist/app');
  const put=(file,s)=>{if(/\.c?js$/.test(file))new vm.Script(s,{filename:file});
    fs.mkdirSync(path.dirname(path.join(dest,file)),{recursive:true});fs.writeFileSync(path.join(dest,file),s);};
  put('package.json',JSON.stringify({name:'huaci',productName:'HuaCi',version,main:'main.cjs'},null,2));
  for(const group of ['lib','icons'])fs.cpSync(path.join(desktop,group),path.join(dest,'ui',group),{recursive:true});
  for(const f of ['main.cjs','preload.cjs','selection.applescript'])put(f,read('native/'+f));
  const worker=read('src/desktop/worker.js').split('chrome.runtime.onConnect.addListener')[0];
  const services=['contract','deepseek','services'].map(n=>read('src/shared/'+n+'.js')).join('\n');
  put('backend.cjs',"'use strict';\n"+services+'\n'+read('native/store.cjs')+'\n'+worker+'\nmodule.exports={dispatch,safeCode,hasSecret,bindWindow};\n');
  put('web.cjs',read('native/web.cjs')+'\nwindow.addEventListener("DOMContentLoaded",()=>{\n'+files['reader.js']+'\n},{once:true});\n');
  let html=files['settings.html']
    .replace('<title>HuaCi · 划词 AI</title>','<title>划词 AI · HuaCi</title>')
    .replace('<a href="#files">','<a href="#web">网页</a><a href="#files">')
    .replace('<section id="files"',read('native/web.html')+'\n<section id="files"')
    .replace('划词小窗</h1><p>选中网页文字，按','划词翻译</h1><p>在其他应用选中文字，按')
    .replace('即可翻译。','预览选区。')
    .replace(/<div class="hintbox">.*?<\/div>/,'<div class="hintbox"><strong id="selection-status">正在注册系统快捷键…</strong><p id="selection-note">读取后先预览，点击翻译才会提交。也可以直接粘贴文字。</p><a href="#setup">选择翻译服务 →</a></div>')
    .replace('截图快捷键 <kbd id="key-capture">Alt + Shift + S</kbd>','支持直接粘贴截图。')
    .replace('Windows 小窗与当前浏览器共用记录。','仅保存在此桌面应用内。')
    .replace('默认只在本机处理。','默认使用本机 Ollama，在线服务需自行选择。')
    .replace('加密保存在此浏览器，关闭后保留','用系统密钥加密保存，退出后保留')
    .replace(/开启需授权普通网页.*?选中文字不会自动发送。/,'只在应用内打开的网页显示工具条。选中文字不会自动发送。')
    .replace(/<div class="shortcut">.*?<\/div>/,'<div class="shortcut"><b>跨应用预览</b><kbd id="key-selection2"></kbd><b>网页双语 / 原文</b><kbd id="key-page"></kbd></div>')
    .replace('右键点击扩展图标，可翻译正在播放的视频字幕。请先开启原字幕。','网页窗口支持右键菜单。可切换字幕翻译、双语对照或把网页截图交给本机 OCR。')
    .replace('<div class="card extra">','<div class="card extra" hidden>');
  put('ui/settings.html',html);
  put('ui/settings.css',files['settings.css']+'\n'+read('native/styles.css'));
  const js=files['settings.js'].replace("'use strict';","'use strict';\n"+read('native/adapter.js'))
    .replace("['text','files','setup','history']","['text','files','setup','history','web']")
    .replace('已保存。已打开的网页请刷新后再试。','已保存。')
    .replace('如遇 403，请只授权当前扩展的来源。','请先启动 Ollama，或在设置中选择其他服务。')
    .replace('请检查扩展的 lib 目录或换用更小的图片','请检查应用文件是否完整，或换用更小的图片')
    .replace('view();init().catch','view();init().then(bindDesktop).catch')
    .replace('function selectService(){',read('native/ui.js')+'\nfunction selectService(){');
  put('ui/settings.js',js);
  if(fs.existsSync(path.join(root,'windows/HuaCiSelection.exe')))fs.copyFileSync(path.join(root,'windows/HuaCiSelection.exe'),path.join(dest,'HuaCiSelection.exe'));
  return dest;
}
module.exports={buildApp};if(require.main===module)console.log(buildApp());
