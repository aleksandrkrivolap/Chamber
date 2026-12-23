import {transferMedia} from './media-transfer.js';
import loader from 'three/examples/jsm/loaders/GLTFLoader.js?raw';
import geometry from 'three/examples/jsm/utils/BufferGeometryUtils.js?raw';
import api from './media-api.js?raw';
import meshopt from 'three/examples/jsm/libs/meshopt_decoder.module.js?raw';

// Resolve bytes in the trusted host. Only blobs cross into the game frame.
export async function gameMedia(project,world,sources){
  // Editor previews and private projects keep the original no-store path.
  const live=location.pathname==='/play'&&document.body.dataset.id===world&&!!document.getElementById('gate');
  const progress=live?detail=>window.dispatchEvent(new CustomEvent('chamber-media-progress',{detail})):undefined;
  const media=await transferMedia(project,world,{live,progress});
  if(!media)return;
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
