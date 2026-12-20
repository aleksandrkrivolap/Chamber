import * as THREE from 'three';

export function library(files){
  const urls=new Map();
  function blob(name){
    if(!Object.hasOwn(files,name))throw Error('Unknown asset: '+name);
    return files[name];
  }
  function url(name){
    if(!urls.has(name))urls.set(name,URL.createObjectURL(blob(name)));
    return urls.get(name);
  }
  return Object.freeze({
    names:Object.freeze(Object.keys(files)),blob,url,
    async model(name){
      if(!name.endsWith('.glb'))throw Error('GLB required');
      const {GLTFLoader}=await import('sdk/glb');
      const {MeshoptDecoder}=await import('sdk/meshopt');
      return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(await blob(name).arrayBuffer(),'');
    },
    async texture(name){
      const texture=await new THREE.TextureLoader().loadAsync(url(name));
      texture.colorSpace=THREE.SRGBColorSpace;
      return texture;
    },
    sound:name=>new Audio(url(name))
  });
}
