// Only references are part of the editable project, not the binary payload.
export const mediaName=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}\.(glb|png|jpg|jpeg|webp|mp3|wav|ogg)$/;
export const maxMediaBytes=4*1024*1024;
export const maxMediaTotal=24*1024*1024;
export function mediaMap(project){
  const map=JSON.parse(project?.['assets.json']??'{}');
  if(!map||typeof map!=='object'||Array.isArray(map)||Object.keys(map).length>32||
    Object.entries(map).some(([name,hash])=>!mediaName.test(name)||typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash)))
    throw Error('Invalid assets.json');
  return map;
}

// Owner SDK for trusted editors. Never pass editor credentials into a game.
export async function uploadAsset(world,name,file,{signal}={}){
  if(!mediaName.test(name)||!file.size||file.size>maxMediaBytes)throw Error('Invalid media name or size (4 MiB max)');
  const data=await new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result.split(',')[1]);
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(file);
  });
  const response=await fetch('/v1/creator/upload_asset',{method:'POST',signal,redirect:'error',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({world,name,data})});
  const result=await response.json().catch(()=>null);
  if(!response.ok||!result?.hash)throw Error(result?.error||'Upload failed');
  return result;
}
