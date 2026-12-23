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
      // Optional matching 16:9 crop. Optical axis depth in centimetres, top row first.
      const sensors=new WeakMap()
      function rgbd(T,renderer,scene,camera,horizontalFov){
        const previous=renderer.getRenderTarget(),override=scene.overrideMaterial,background=scene.background
        const color=renderer.getClearColor(new T.Color()),alpha=renderer.getClearAlpha()
        try{
          if(!sensors.has(renderer)){
            const material=new T.ShaderMaterial({
              side:T.DoubleSide,
              vertexShader:`varying float depthM;
              void main(){
                vec4 p=vec4(position,1.);
                #ifdef USE_INSTANCING
                p=instanceMatrix*p;
                #endif
                vec4 eye=modelViewMatrix*p;
                depthM=-eye.z;
                gl_Position=projectionMatrix*eye;
              }`,
              fragmentShader:`varying float depthM;
              void main(){
                float d=floor(depthM*100.+.5);
                if(d>12000.)discard;
                gl_FragColor=vec4(floor(d/256.),mod(d,256.),0.,255.)/255.;
              }`
            })
            sensors.set(renderer,{material,target:new T.WebGLRenderTarget(64,36),bytes:new Uint8Array(64*36*4)})
          }
          const {material,target,bytes}=sensors.get(renderer)
          const eye=camera.clone()
          eye.aspect=16/9
          eye.fov=360/Math.PI*Math.atan(Math.tan(horizontalFov*Math.PI/360)/eye.aspect)
          eye.updateProjectionMatrix()
          scene.overrideMaterial=material
          scene.background=null
          renderer.setRenderTarget(target)
          renderer.setClearColor(0,0)
          renderer.clear()
          renderer.render(scene,eye)
          renderer.readRenderTargetPixels(target,0,0,64,36,bytes)
          return Array.from({length:2304},(_,i)=>{
            const j=4*((35-Math.floor(i/64))*64+i%64)
            return bytes[j]*256+bytes[j+1]
          })
        }catch{return undefined}
        finally{
          renderer.setRenderTarget(previous)
          renderer.setClearColor(color,alpha)
          scene.overrideMaterial=override
          scene.background=background
        }
      }
      const update=render(watching?null:(x,z)=>port.postMessage({type:'move',x,z}),{watching,control,action,rgbd,canvas:document.querySelector('canvas')});
      let first=true;
      port.onmessage=({data:{msg,id}})=>{
        if(msg.type==='gnt.agent.capture'){
          try{
            const shot=!watching&&update.pov?.(msg.label,msg.yaw,msg.pitch,msg.fov);
            const image=typeof shot==='string'?shot:shot?.image
            const depth=Array.isArray(shot?.depth)&&shot.depth.length===2304&&shot.depth.every(d=>Number.isInteger(d)&&d>=0&&d<=12000)?shot.depth:undefined
            if(typeof image==='string'&&image.length<=26000)port.postMessage({type:'gnt.agent.pov',request:msg.request,image,depth});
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
