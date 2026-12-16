// A synchronous adapter. No references to a world's objects cross the ABI.
export function coreHealthy(core){
  try{
    const result=core({op:'apply',player:{},shared:{},rule:{xp:1},now:0});
    return result?.player.xp===1;
  }catch{return false}
}

export function rustCore(module){
  const {memory,buffer,invoke}=new WebAssembly.Instance(module).exports;
  const encode=new TextEncoder(),decode=new TextDecoder();
  const ptr=buffer();
  return input=>{
    const data=encode.encode(JSON.stringify(input));
    if(data.length>131072)throw Error('Core request exceeds 128 KiB');
    new Uint8Array(memory.buffer,ptr,data.length).set(data);
    const length=invoke(data.length);
    return length?JSON.parse(decode.decode(new Uint8Array(memory.buffer,ptr,length))):null;
  };
}
