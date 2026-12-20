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
  #labels span[data-talk=Recording]::after{color:#ff926e}`;
  document.head.append(style);
  function sync(){
    for(const label of labels()){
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
  return msg=>{state=msg;sync()};
}
