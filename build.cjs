'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=__dirname,src=path.join(root,'src'),out=path.join(root,'dist');
const desktop=path.join(out,'desktop'),phone=path.join(out,'phone');
const read=name=>fs.readFileSync(path.join(src,name),'utf8').replace(/^\uFEFF/,'').replace(/\r\n/g,'\n');
const write=(dir,file,data)=>{fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,file),data);};
function bundle(names,pre='') {
  return "(()=>{\n'use strict';\n"+pre+names.map(file=>'\n// '+file+'\n'+read(file)).join('\n')+'\n})();\n';
}
function build(local=false) {
  const contract='shared/contract.js',api='shared/deepseek.js',widgets='shared/widgets.js',rpc='desktop/rpc.js';
  const services='shared/services.js';
  const reader=['shared/page.js',widgets,'shared/reader.js'];
  const css=read('shared/components.css')+'\n'+read('shared/reader.css');
  const styles=extra=>'const READER_STYLE='+JSON.stringify(css+extra)+';\n';
  const files={
    'manifest.json':read(local?'desktop/local-manifest.json':'desktop/manifest.json'),
    'worker.js':bundle([contract,api,services,'desktop/vault.js','desktop/worker.js']),
    'reader.js':bundle([contract,services,rpc,...reader,'desktop/subtitles.js','desktop/reader-entry.js'],styles('')),
    'settings.html':read('desktop/settings.html'),
    'settings.css':read('shared/components.css')+'\n'+read('desktop/settings.css'),
    'settings.js':bundle([contract,services,rpc,widgets,'desktop/settings.js','desktop/files.js','desktop/vision.js','desktop/pdf-export.js'])
  };
  const mobile=read('mobile/header.txt').trimEnd()+'\n\n'+bundle([contract,api,services,...reader,'mobile/entry.js'],styles(read('mobile/mobile.css')));
  const manifest=JSON.parse(files['manifest.json']);
  if(!mobile.includes('// @version      '+manifest.version))throw Error('Mismatched versions');
  for(const file of Object.values(manifest.icons)) {
    files[file]=fs.readFileSync(path.join(src,'assets',file));
  }
  files['guide.html']=read('desktop/guide.html');
  const vendor=path.join(root,'vendor');
  for(const f of fs.readdirSync(vendor,{recursive:true})){
    const full=path.join(vendor,f);
    if(fs.statSync(full).isFile())files['lib/'+f.split(path.sep).join('/')]=fs.readFileSync(full);
  }
  for(const [file,value] of Object.entries(files)){
    if(file.endsWith('.js')&&!file.startsWith('lib/'))new vm.Script(value,{filename:file});
    write(path.join(desktop,path.dirname(file)),path.basename(file),value);
  }
  new vm.Script(mobile,{filename:'HuaCi.user.js'});write(phone,'HuaCi.user.js',mobile);
  return {desktop,phone,out,mobile,files,manifest};
}
module.exports={build,desktop,phone,out,root};
if(require.main===module){
  const result=build(process.argv.includes('--local'));console.log('Built',result.manifest.version,Object.keys(result.files).length,'desktop files and one mobile userscript.');
}
