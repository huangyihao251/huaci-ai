'use strict';
const fs=require('fs'),assert=require('node:assert/strict'),path=require('path'),crypto=require('crypto'),jszip=require('jszip');
const {release,collect}=require('../package.cjs');
const {version}=require('../package.json');
const {build}=require('../build.cjs');
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
async function verify(){
 const result=build();
 for(const file of fs.readdirSync(release).filter(n=>n.startsWith('HuaCi-'+version)&&n.endsWith('.zip'))){
   const bytes=fs.readFileSync(path.join(release,file));
   const archive=await jszip.loadAsync(bytes,{checkCRC32:true});
   const get=async k=>{assert(archive.file(k),k);return archive.file(k).async('nodebuffer');};
   const names=Object.keys(archive.files);
   for(const name of names)assert(!/(?:^|\/)(?:checks|\.git|isolated-[^/]+|node_modules)(?:\/|$)|\.pdf$|\.env$|huaci\.json$|\.log$/i.test(name),name);
   if(file.includes('-source')){
     for(const [k,b] of Object.entries(collect(true)))assert.equal(digest(await get(k)),digest(b),k);
   }else if(file.includes('Windows')||file.includes('macOS')){
     const win=file.includes('Windows'),prefix=win?'HuaCi/resources/app/':'HuaCi.app/Contents/Resources/app/';
     assert.equal(JSON.parse(await get(prefix+'package.json')).version,version);
     assert((await get(prefix+'ui/settings.js')).toString().includes('visibleLayer'));
     if(win){
       assert.equal((await get('HuaCi/HuaCi.exe')).readUInt16LE(0),0x5a4d);
       assert.equal((await get(prefix+'HuaCiSelection.exe')).readUInt16LE(0),0x5a4d);
     }else{
       const name='HuaCi.app/Contents/MacOS/Electron',bin=await get(name);
       assert.equal(bin.readUInt32LE(4),file.includes('arm64')?0x100000c:0x1000007);
       assert(archive.file(name).unixPermissions&0o111);
       assert(names.some(n=>(archive.files[n].unixPermissions&0o170000)===0o120000));
       assert((await get('HuaCi.app/Contents/Info.plist')).toString().includes('cn.huaci.reader'));
     }
   }else{
     const local=file.includes('local-extension'),prefix=local?'':'电脑扩展/';
     for(const [k,b] of Object.entries(result.files)){
       if(local&&k==='manifest.json'){assert(JSON.parse(await get(k)).key);continue;}
       assert.equal(digest(await get(prefix+k)),digest(b),k);
     }
     if(!local)assert.equal((await get('手机/HuaCi.user.js')).toString(),result.mobile);
   }
   console.log(file,bytes.length,names.length,digest(bytes));
 }
}
verify().catch(e=>{console.error(e);process.exitCode=1;});
