// Runs inside an opaque-origin frame. No owner source is interpolated in HTML.
function boot() {
  const nonce=document.currentScript.nonce;
  window.addEventListener('message',async function start(event) {
    if (event.source!==parent || !event.ports[0]) return;
    window.removeEventListener('message',start);
    const port=event.ports[0];
    const voice=agentVoice(m=>port.postMessage(m));
    const fail=()=>port.postMessage({type:'failed'});
    window.addEventListener('error',event=>{
      // Resizing the Studio dock may defer a layout notification by one frame.
      if(!event.error && (event.message==='ResizeObserver loop completed with undelivered notifications.' ||
          event.message==='ResizeObserver loop limit exceeded'))return;
      fail();
    });
    window.addEventListener('unhandledrejection',fail);
    try {
      const imports={};
      const {sources,watching}=event.data;
      for (const [id,text] of Object.entries(sources))
        imports[id]=URL.createObjectURL(new Blob([text],{type:'text/javascript'}));
      const map=document.createElement('script');
      map.type='importmap';
      map.nonce=nonce;
      map.textContent=JSON.stringify({imports});
      document.head.append(map);
      if(event.data.media)globalThis.worldMedia=(await import(/* @vite-ignore */ 'sdk/media')).library(event.data.media);
      if(imports['sdk/world'])globalThis.world=(await import(/* @vite-ignore */ 'sdk/world')).default;
      if(imports['sdk/assets'])globalThis.assets=(await import(/* @vite-ignore */ 'sdk/assets')).default;
      const entry=Object.keys(imports).find(name=>name==='game/scene.js');
      const {render}=await import(/* @vite-ignore */ entry);
      const control=(x,z,fast,jump,thrust=false)=>port.postMessage({type:'run',x,z,fast,jump,thrust});
      const action=name=>port.postMessage({type:'action',name});
      const update=render(watching?null:(x,z)=>port.postMessage({type:'move',x,z}),{watching,control,action,canvas:document.querySelector('canvas')});
      let first=true;
      port.onmessage=({data:{msg,id}})=>{
        if(msg.type==='gnt.agent.capture'){
          try{
            const image=!watching&&update.pov?.(msg.label,msg.yaw,msg.pitch,msg.fov);
            if(typeof image==='string'&&image.length<=26000)port.postMessage({type:'gnt.agent.pov',request:msg.request,image});
          }catch{}
          return;
        }
        if(msg.type==='gnt.voice.state'){voice(msg);return}
        if(watching && msg.type==='draw'){
          update.draw?.(performance.now());
          return;
        }
        if (msg.type==='key') {
          window.dispatchEvent(new KeyboardEvent(msg.event,{code:msg.code,key:msg.key}));
          return;
        }
        if (msg.type==='blur') {
          window.dispatchEvent(new Event('blur'));
          return;
        }
        update(msg,id);
        if(watching && msg.type==='frame')update.draw?.(performance.now());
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
