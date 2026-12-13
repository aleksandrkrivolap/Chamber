// Loaded as a module inside the opaque game frame. Assets have no external URLs.
import * as T from 'three';

export async function catalog(data){
  const images=new Map(),geometries=new Map(),materials=new Map();
  await Promise.all(Object.entries(data).map(async ([key,value])=>{
    if(typeof value!=='string'||!value.startsWith('data:image/'))return;
    const image=new Image();
    image.src=value;
    await image.decode();
    images.set(key,image);
  }));
  function texture(key,repeat=1){
    if(!images.has(key))throw Error('Unknown texture '+key);
    const t=new T.Texture(images.get(key));
    t.flipY=!/(?:_1k|-alpha)$/.test(key);
    if(!/(?:-n|alpha)$/.test(key))t.colorSpace=T.SRGBColorSpace;
    t.wrapS=t.wrapT=T.RepeatWrapping;
    t.repeat.set(repeat,repeat);
    // The diffuse and opacity maps share a packed atlas. Sample the central
    // spray only; the opaque left and bottom strips are bark and stem UVs.
    if(key==='twig_diff'||key==='twig_alpha'){
      t.offset.set(.329,.223);
      t.repeat.set(.326,.367);
    }
    t.anisotropy=4;
    t.needsUpdate=true;
    return t;
  }
  function material(name){
    if(!materials.has(name)){
      const mat=new T.MeshStandardMaterial({map:texture(name+'_diff_1k'),roughness:1});
      if(images.has(name+'-alpha')){
        mat.alphaMap=texture(name+'-alpha');
        mat.alphaTest=.4;
        mat.side=T.DoubleSide;
      }
      materials.set(name,mat);
    }
    return materials.get(name);
  }
  // The catalog uses indexed, tightly packed glTF primitives with external buffers.
  function geometry(name,index=0){
    const key=name+':'+index;
    if(geometries.has(key))return geometries.get(key);
    const file=data[name],primitive=file.meshes[index].primitives[0];
    file.buffer??=Uint8Array.from(atob(data[name+'.bin']),c=>c.charCodeAt(0)).buffer;
    function attribute(id){
      const a=file.accessors[id],view=file.bufferViews[a.bufferView];
      const type=({5123:Uint16Array,5125:Uint32Array,5126:Float32Array})[a.componentType];
      const size=({SCALAR:1,VEC2:2,VEC3:3})[a.type];
      return new T.BufferAttribute(new type(file.buffer,(view.byteOffset||0)+(a.byteOffset||0),size*a.count),size);
    }
    const g=new T.BufferGeometry();
    for(const semantic of ['POSITION','NORMAL','TEXCOORD_0']){
      const key=semantic==='TEXCOORD_0'?'uv':semantic.toLowerCase();
      g.setAttribute(key,attribute(primitive.attributes[semantic]));
    }
    g.setIndex(attribute(primitive.indices));
    geometries.set(key,g);
    return g;
  }
  return {texture,geometry,material};
}
