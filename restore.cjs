'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),JSZip=require('jszip');
const vendor=path.join(__dirname,'vendor'),hashes=require('./vendor-hashes.json');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
async function restore(){
  if(Object.entries(hashes).every(([n,h])=>fs.existsSync(path.join(vendor,n))&&hash(fs.readFileSync(path.join(vendor,n)))===h))return;
  const asset='https://github.com/huangyihao251/huaci-ai/releases/download/v3.0.1/HuaCi-3.0.1.zip';
  const bytes=process.argv[2]?fs.readFileSync(process.argv[2]):Buffer.from(await (await fetch(asset)).arrayBuffer());
  if(hash(bytes)!=='c85d148dca47eb578b71682f1308d6db90a9c0a612ac34340da1e8c19446601a')throw Error('Invalid HuaCi 3.0.1 release digest');
  const zip=await JSZip.loadAsync(bytes,{checkCRC32:true});
  for(const [n,digest] of Object.entries(hashes)){
    const entry=Object.keys(zip.files).find(f=>f.replaceAll('\\','/')==='电脑扩展/lib/'+n);
    const value=await zip.file(entry).async('nodebuffer');
    if(hash(value)!==digest)throw Error('Invalid asset: '+n);
    fs.mkdirSync(path.dirname(path.join(vendor,n)),{recursive:true});
    fs.writeFileSync(path.join(vendor,n),value);
  }
  console.log('Verified',Object.keys(hashes).length,'offline dependencies');
}
restore().catch(e=>{console.error(e);process.exitCode=1;});
