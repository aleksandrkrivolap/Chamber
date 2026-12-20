// GNT UI v1. The scene can request focus, never microphone access.
export function agentVoice(send){
  let state={};
  const labels=()=>document.querySelectorAll('#labels span');
  const style=document.createElement('style');
  style.textContent=`
  #labels span[data-talk]{pointer-events:auto;cursor:pointer;touch-action:manipulation;border:1px solid #91f5d9;border-radius:20px;background:#0c191df2;color:white!important;padding:7px 12px;box-shadow:0 3px 18px #0006}
  #labels span[data-talk]::after{content:attr(data-talk);color:#82f8d3;margin-left:7px}
  #labels span[data-talk]::before{content:"";position:absolute;top:100%;height:clamp(38px,7vh,68px);width:42px;left:calc(50% - 21px)}
  #labels span[data-talk=Speaking]{box-shadow:0 0 13px #6dfdd9}
  #labels span[data-short]{font-size:0!important;padding:5px 10px;border-radius:16px;box-shadow:0 2px 6px #0004}
  #labels span[data-short]::after{content:attr(data-short);font:bold 12px system-ui;color:#82f8d3;margin:0}
  #labels span[data-talk][data-short]::after{color:white}
  #labels span[data-talk][data-short]{border:1px solid #78f9ce7a}`;
  document.head.append(style);
  function sync(){
    for(const label of labels()){
      if(state.live && label.textContent==='AI · '+state.label)label.dataset.short=state.label.split(' by @')[0];
      else if(state.live && /^You · (Human|Guest)$/.test(label.textContent))label.dataset.short='You';
      else delete label.dataset.short;
      if(state.label && label.textContent==='AI · '+state.label){
        label.dataset.talk=state.phase==='Talk'?'•••':state.phase;
        label.setAttribute('role','button');label.tabIndex=0;
        label.setAttribute('aria-label','Call '+state.label.split(' by @')[0]);
      }else if(label.dataset.talk){
        delete label.dataset.talk;label.removeAttribute('role');label.removeAttribute('aria-label');label.removeAttribute('tabindex');
      }
    }
  }
  const root=document.querySelector('#labels');
  if(root)new MutationObserver(sync).observe(root,{childList:true,subtree:true});
  for(const type of ['pointerdown','click','keydown'])document.addEventListener(type,e=>{
    if(!e.target?.dataset?.talk||!e.isTrusted)return;
    if(type==='keydown'&&!['Enter',' '].includes(e.key))return;
    e.stopImmediatePropagation();
    if(type!=='pointerdown'){e.preventDefault();send({type:'gnt.agent.select',label:state.label})}
  },true);
  // Only coordinates leave the world. Captions stay in the owner's document.
  let tracking=false,previous='',last=0;
  function track(now){
    if(!state.anchor){tracking=false;previous='';return}
    if(now-last>30){
      last=now;
      const el=state.anchor==='agent'?document.querySelector('#labels span[data-talk]'):
        Array.from(labels()).find(e=>/^You · (Human|Guest)$/.test(e.textContent));
      const r=el?.getBoundingClientRect();
      const x=r?.width?Math.round(r.left+r.width/2):-1,y=r?.height?Math.round(r.top):-1;
      const key=state.anchor+','+x+','+y;
      if(key!==previous){
        previous=key;
        send({type:'gnt.voice.position',anchor:state.anchor,x,y});
      }
    }
    requestAnimationFrame(track);
  }
  return msg=>{
    if(state.anchor!==msg.anchor)previous='';
    state=msg;sync();
    if(state.anchor&&!tracking){tracking=true;requestAnimationFrame(track)}
  };
}
