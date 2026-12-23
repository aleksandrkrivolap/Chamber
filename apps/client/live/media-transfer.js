import {mediaMap,maxMediaTotal,maxMediaBytes} from '../../../packages/protocol/media.js';

const cacheName='chamber-public-media-v1';
const key=(world,hash)=>new URL('/.chamber-media/'+encodeURIComponent(world)+'/'+hash,location.origin).href;
const maxCachedFiles=256;

async function publicStore(world,signal){
  if(!globalThis.caches||!globalThis.crypto?.subtle)return null;
  try{
    // Only opt in for live, publicly playable worlds. The current project and
    // its exact hash allowlist have already been authorized by /v1/environment.
    const response=await fetch('/v1/directory',{redirect:'error',cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(3000)])});
    if(!response.ok||!(await response.json()).worlds.some(w=>w.id===world&&w.openPlay))return null;
    return await caches.open(cacheName);
  }catch{return null}
}

async function matches(blob,hash){
  if(!blob.size||blob.size>maxMediaBytes)return false;
  const bytes=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')===hash;
}

async function read(store,url,hash){
  if(!store)return;
  try{
    const hit=await store.match(url);
    if(!hit)return;
    const blob=await hit.blob();
    if(await matches(blob,hash))return blob;
    await store.delete(url);
  }catch{ /* Private browsing and storage eviction must not prevent play. */ }
}

async function trim(store){
  try{
    const entries=await store.keys();
    for(const entry of entries.slice(0,Math.max(0,entries.length-maxCachedFiles)))await store.delete(entry);
  }catch{}
}

async function download(world,hash,signal,advance){
  const response=await fetch('/v1/world-media',{method:'POST',redirect:'error',signal,
    headers:{'Content-Type':'application/json'},body:JSON.stringify({world,hash})});
  if(!response.ok)throw Error('Media unavailable ('+response.status+')');
  const reader=response.body.getReader(),parts=[];
  let size=0;
  while(true){
    const {value,done}=await reader.read();
    if(done)break;
    size+=value.byteLength;
    if(size>maxMediaBytes){await reader.cancel();throw Error('Media budget exceeded')}
    parts.push(value);
    advance(value.byteLength);
  }
  const blob=new Blob(parts,{type:response.headers.get('Content-Type')||''});
  if(!size||globalThis.crypto?.subtle&&!await matches(blob,hash))throw Error('Invalid media content');
  return blob;
}

export async function transferMedia(project,world,{live=false,signal=new AbortController().signal,progress=()=>{}}={}){
  const names=new Map();
  for(const [name,hash] of Object.entries(mediaMap(project))){
    if(!names.has(hash))names.set(hash,[]);
    names.get(hash).push(name);
  }
  if(!names.size)return;
  if(!world)throw Error('Missing world for media');
  const entries=[...names],media={};
  const stop=new AbortController();
  const active=AbortSignal.any([signal,stop.signal]);
  let total=0,done=0,received=0,cached=0,last=-Infinity;
  function report(bytes=0){
    received+=bytes;
    if(active.aborted||bytes&&performance.now()-last<120)return;
    last=performance.now();
    progress({done,count:names.size,received,cached});
  }
  report();
  const store=live?await publicStore(world,active):null;
  async function next(){
    while(entries.length){
      active.throwIfAborted();
      const [hash,aliases]=entries.shift();
      const url=store&&key(world,hash);
      let blob=await read(store,url,hash);
      if(blob)cached++;
      else{
        blob=await download(world,hash,active,report);
        if(store)try{await store.put(url,new Response(blob))}catch{}
      }
      if((total+=blob.size)>maxMediaTotal)throw Error('Media budget exceeded');
      for(const name of aliases)media[name]=blob;
      done++;
      report();
    }
  }
  try{
    await Promise.all(Array.from({length:Math.min(4,names.size)},next));
    if(store&&cached<names.size)void trim(store);
    return media;
  }finally{stop.abort()}
}
