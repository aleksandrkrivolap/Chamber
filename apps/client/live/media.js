import {mediaMap,maxMediaTotal} from '../../../packages/protocol/media.js';
import loader from 'three/examples/jsm/loaders/GLTFLoader.js?raw';
import geometry from 'three/examples/jsm/utils/BufferGeometryUtils.js?raw';
import api from './media-api.js?raw';
import meshopt from 'three/examples/jsm/libs/meshopt_decoder.module.js?raw';

// Resolve bytes in the trusted host. Only blobs cross into the game frame.
export async function gameMedia(project,world,sources){
  const entries=Object.entries(mediaMap(project));
  if(!entries.length)return;
  if(!world)throw Error('Missing world for media');
  let total=0;
  const media={};
  async function fetchNext(){
    while(entries.length){
      const [name,hash]=entries.shift();
      const response=await fetch('/v1/world-media',{method:'POST',redirect:'error',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({world,hash})});
      if(!response.ok)throw Error('Unavailable media: '+name);
      const blob=await response.blob();
      if((total+=blob.size)>maxMediaTotal)throw Error('Media budget exceeded');
      media[name]=blob;
    }
  }
  await Promise.all([fetchNext(),fetchNext(),fetchNext()]);
  if(!sources.three){
    const r=await fetch('/environment-three.js');
    if(!r.ok)throw Error('Three.js unavailable');
    sources.three=await r.text();
  }
  if(Object.keys(media).some(name=>name.endsWith('.glb'))){
    sources['sdk/geometry']=geometry;
    sources['sdk/meshopt']=meshopt;
    sources['sdk/glb']=loader.replace('../utils/BufferGeometryUtils.js','sdk/geometry');
  }
  sources['sdk/media']=api;
  return media;
}
