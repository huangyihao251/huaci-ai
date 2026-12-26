'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process');
const jszip=require('jszip'),{buildApp}=require('./build.cjs');
const {version,devDependencies:{electron}}=require('../package.json');
const {root}=require('../build.cjs');
const digests={
  'win32-x64':'995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3',
  'darwin-arm64':'4b70082b29acbb746d1a0d4f20290ca7f988f2c07a29a2082b2b3b88bac79b1e',
  'darwin-x64':'5f24b6b10fdc4c40ca1ff4927cc4f7f29a3743f63230a4970d10c282f5b8ab2f'
};
const target=process.argv[2]||process.platform+'-'+process.arch;
const out=path.resolve(process.env.HUACI_OUT||path.join(root,'release'));
const cache=path.resolve(process.env.ELECTRON_ZIPS||path.join(root,'cache'));
async function pack(){
  if(!Object.hasOwn(digests,target))throw Error('Unsupported architecture');
  fs.mkdirSync(out,{recursive:true});fs.mkdirSync(cache,{recursive:true});
  const name='electron-v'+electron+'-'+target+'.zip',archive=path.join(cache,name);
  if(!fs.existsSync(archive)){
    const r=await fetch('https://github.com/electron/electron/releases/download/v'+electron+'/'+name);
    if(!r.ok)throw Error('Electron download '+r.status);
    fs.writeFileSync(archive,Buffer.from(await r.arrayBuffer()));
  }
  const buf=fs.readFileSync(archive);
  if(crypto.createHash('sha256').update(buf).digest('hex')!==digests[target])throw Error('Electron checksum mismatch');
  const dir=buildApp(),mac=target.startsWith('darwin');
  if(!mac&&!fs.existsSync(path.join(dir,'HuaCiSelection.exe')))throw Error('Run windows/build.ps1 first');
  const source=await jszip.loadAsync(buf),zip=new jszip();
  const file=path.join(out,'HuaCi-'+version+'-'+(mac?'macOS-'+target.split('-')[1]:'Windows-x64')+'.zip');
  const prefix=mac?'HuaCi.app/Contents/Resources/app/':'HuaCi/resources/app/';
  for(const [key,item] of Object.entries(source.files)){
    if(item.dir||key.endsWith('/default_app.asar'))continue;
    let dest=mac?key.replace(/^Electron\.app\//,'HuaCi.app/'):'HuaCi/'+(key==='electron.exe'?'HuaCi.exe':key);
    let data=await item.async('nodebuffer');
    if(mac&&dest==='HuaCi.app/Contents/Info.plist'){
      let xml=data.toString('utf8');
      for(const [k,val] of Object.entries({CFBundleDisplayName:'HuaCi',CFBundleIdentifier:'cn.huaci.reader',CFBundleName:'HuaCi',CFBundleVersion:version,CFBundleShortVersionString:version})){
        xml=xml.replace(new RegExp('(<key>'+k+'</key>\\s*<string>)[^<]*'),(_,head)=>head+val);
      }
      xml=xml.replace('</dict>\n</plist>','<key>NSAppleEventsUsageDescription</key>\n<string>按下快捷键后，读取前台应用选中文字供你预览。</string>\n</dict>\n</plist>');
      data=Buffer.from(xml);
    }
    zip.file(dest,data,{unixPermissions:item.unixPermissions||0o100644,createFolders:false});
  }
  for(const f of fs.readdirSync(dir,{recursive:true})){
    const full=path.join(dir,f);
    if(!fs.statSync(full).isFile()||mac&&f.endsWith('.exe')||!mac&&f.endsWith('.applescript'))continue;
    zip.file(prefix+f.split(path.sep).join('/'),fs.readFileSync(full),{unixPermissions:0o100644,createFolders:false});
  }
  zip.file((mac?'':'HuaCi/')+'使用说明.txt',fs.readFileSync(path.join(root,'native/guide.txt')),{createFolders:false});
  const output=await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE',compressionOptions:{level:5},platform:mac?'UNIX':'DOS'});
  fs.writeFileSync(file,output);
  if(mac&&process.platform==='darwin'){
    const tmp=fs.mkdtempSync(path.join(root,'dist','mac-'));
    execFileSync('ditto',['-x','-k',file,tmp]);
    const app=path.join(tmp,'HuaCi.app');
    execFileSync('codesign',['--force','--deep','--sign','-',app]);
    execFileSync('codesign',['--verify','--deep','--strict',app]);
    const signed=path.join(root,'dist',target+'.zip');
    execFileSync('ditto',['-c','-k','--keepParent',app,signed]);
    fs.copyFileSync(signed,file);
  }
  console.log('Packed',file);
}
pack().catch(e=>{console.error(e);process.exitCode=1});
