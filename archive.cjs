'use strict';
const JSZip=require('jszip'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {build}=require('./build.cjs');
async function zipOf(items){
  const zip=new JSZip();
  for(const [name,bytes] of Object.entries(items)) {
    assert.ok(!name.startsWith('/')&&!name.includes('\\')&&!name.includes('..'));
    zip.file(name,bytes,{date:new Date('2026-12-25T10:00:00Z'),createFolders:false});
  }
  const archive=await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE',compressionOptions:{level:8},platform:'DOS'});
  const verify=await JSZip.loadAsync(archive,{checkCRC32:true});
  assert.deepEqual(Object.keys(verify.files).sort(),Object.keys(items).sort());
  for(const [name,bytes] of Object.entries(items))assert.deepEqual(await verify.file(name).async('nodebuffer'),Buffer.from(bytes));
  return archive;
}
async function android(buildInfo){
  const info=buildInfo||build();
  const zip=await zipOf({'HuaCi.user.js':info.mobile});
  const file=path.join(info.phone,'HuaCi-Android.zip');
  fs.writeFileSync(file,zip);
  return {file,zip};
}
module.exports={zipOf,android};
if(require.main===module)android().then(info=>console.log('Android zip checked',info.zip.length));
