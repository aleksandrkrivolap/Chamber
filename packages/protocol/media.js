import {worldLimits} from './limits.js';
// Only references are part of the editable project, not the binary payload.
export const mediaName=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}\.(glb|png|jpg|jpeg|webp|mp3|wav|ogg)$/;
export const maxMediaBytes=worldLimits.assetBytes;
export const maxMediaTotal=worldLimits.versionBytes;
export function mediaMap(project){
  const map=JSON.parse(project?.['assets.json']??'{}');
  if(!map||typeof map!=='object'||Array.isArray(map)||Object.keys(map).length>worldLimits.assetNames||
    Object.entries(map).some(([name,hash])=>!mediaName.test(name)||typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash)))
    throw Error('Invalid assets.json');
  return map;
}

// Owner SDK for trusted editors. Never pass editor credentials into a game.
export async function uploadAsset(world,name,file,{signal}={}){
  if(!mediaName.test(name)||!file.size||file.size>maxMediaBytes)throw Error('Invalid media name or size ('+maxMediaBytes/1048576+' MiB max)');
  const response=await fetch('/v1/creator/upload_asset?'+new URLSearchParams({world,name}),{method:'POST',signal,redirect:'error',
    headers:{'Content-Type':'application/octet-stream'},body:file});
  const result=await response.json().catch(()=>null);
  if(!response.ok||!result?.hash)throw Error(result?.error||'Upload failed');
  return result;
}
