// Runs inside an opaque-origin frame. No owner source is interpolated in HTML.
function boot() {
  const nonce=document.currentScript.nonce;
  window.addEventListener('message',async function start(event) {
    if (event.source!==parent || !event.ports[0]) return;
    window.removeEventListener('message',start);
    const port=event.ports[0];
    const fail=()=>port.postMessage({type:'failed'});
    window.addEventListener('error',fail);
    window.addEventListener('unhandledrejection',fail);
    try {
      const imports={};
      for (const [id,text] of Object.entries(event.data))
        imports[id]=URL.createObjectURL(new Blob([text],{type:'text/javascript'}));
      const map=document.createElement('script');
      map.type='importmap';
      map.nonce=nonce;
      map.textContent=JSON.stringify({imports});
      document.head.append(map);
      const entry=Object.keys(imports).find(name=>name==='game/scene.js');
      const {render}=await import(/* @vite-ignore */ entry);
      const update=render((x,z)=>port.postMessage({type:'move',x,z}),{canvas:document.querySelector('canvas')});
      let first=true;
      port.onmessage=({data:{msg,id}})=>{
        if (msg.type==='key') {
          window.dispatchEvent(new KeyboardEvent(msg.event,{code:msg.code,key:msg.key}));
          return;
        }
        if (msg.type==='blur') {
          window.dispatchEvent(new Event('blur'));
          return;
        }
        update(msg,id);
        if (first && msg.type==='frame') {
          first=false;
          // Use the renderer's own clock. Background tabs may suspend animation frames.
          const ready=()=>port.postMessage({type:'ready'});
          if (document.hidden) ready();
          else requestAnimationFrame(()=>requestAnimationFrame(ready));
        }
      };
      port.postMessage({type:'loaded'});
    } catch {fail();}
  });
}
boot();
