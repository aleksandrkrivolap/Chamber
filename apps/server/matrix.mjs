import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('.',import.meta.url));
const folder=mkdtempSync(join(tmpdir(),'chamber-load-'));
const duration=process.argv[2]??'30';
try{
 for(const layout of ['cluster','spread'])for(const count of [2,16,32,64,128]){
  const host=spawn(join(root,'../../target/release/chamber-host'),[],{
    cwd:folder,env:{PATH:'',CHAMBER_DATA:join(folder,layout+count),CHAMBER_BIND:'127.0.0.1:0'},
    stdio:['ignore','pipe','inherit']});
  try{
   const [line]=await once(host.stdout,'data',{signal:AbortSignal.timeout(10000)});
   const port=new URL(line.toString().trim().split(' ').at(-1)).port;
   const test=spawn(process.execPath,[join(root,'load.mjs'),port,'lobby',String(count),duration,layout],{stdio:'inherit'});
   assert.equal((await once(test,'exit'))[0],0);
  }finally{
   if(host.exitCode===null){host.kill();await once(host,'exit')}
  }
 }
}finally{rmSync(folder,{recursive:true,force:true})}
