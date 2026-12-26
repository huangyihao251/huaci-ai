'use strict';
const {root,build}=require('./build.cjs'),{zipOf,android}=require('./archive.cjs');
const fs=require('node:fs'),path=require('node:path');
const {version}=require('./package.json');
const release=path.resolve(process.env.HUACI_OUT||path.join(root,'release'));
const read=p=>fs.readFileSync(path.join(root,p));
function collect(vendor=false){
  const list=['package.json','archive.cjs','build.cjs','restore.cjs','package.cjs','vendor-hashes.json','README.md','.gitignore',
    'docs/guide.html','docs/quickstart.txt','docs/privacy.md','docs/verification.md','docs/BUILD.md',
    'windows/Import.cs','windows/build.ps1','windows/Selection.cs','windows/TestSelection.cs',
    'tests/app.cjs','tests/desktop.cjs','tests/fixture.cjs','tests/manager-bidi.cjs','tests/mobile.cjs','tests/pdf.cjs','tests/unit.cjs','tests/release.cjs'];
  if(fs.existsSync(path.join(root,'.github/workflows/release.yml')))list.push('.github/workflows/release.yml');
  for(const dir of ['native','src',...(vendor?['vendor']:[])]){
    for(const rel of fs.readdirSync(path.join(root,dir),{recursive:true})){
      const name=dir+'/'+rel.replaceAll('\\','/');
      if(fs.statSync(path.join(root,name)).isFile())list.push(name);
    }
  }
  return Object.fromEntries(list.sort().map(f=>[f,read(f)]));
}
async function pack(){
  const result=build(),mobile=await android(result);
  const full={'使用说明.txt':read('docs/quickstart.txt'),'隐私说明.txt':read('docs/privacy.md'),'安装指南.html':read('docs/guide.html'),
    '手机/HuaCi.user.js':result.mobile,'手机/HuaCi-Android.zip':mobile.zip,'Windows助手/HuaCiSelection.exe':read('windows/HuaCiSelection.exe')};
  for(const [k,b] of Object.entries(result.files))full['电脑扩展/'+k]=b;
  fs.mkdirSync(release,{recursive:true});
  const save=async(tag,items)=>{
    const file=path.join(release,'HuaCi-'+version+tag+'.zip');
    fs.writeFileSync(file,await zipOf(items));console.log(path.basename(file),Object.keys(items).length,'files verified');
  };
  await save('',full);
  await save('-source',collect(true));
  if(process.argv.includes('--local')){
    const local=build(true);await save('-local-extension',local.files);
    build();
  }
}
module.exports={collect,release};
if(require.main===module)pack().catch(e=>{console.error(e);process.exitCode=1;});
