// gnt/1 city extension. A shared city seed keeps the streamed geometry and
// authoritative collision volumes identical, including west of the origin.
export const SIZE = 80;
export function rand(i,j,s=0){
  let n = Math.imul(i,1597334677)^Math.imul(j,3812015801)^Math.imul(s+481,73689319);
  n = Math.imul(n^(n>>>16),0x7feb352d);
  n = Math.imul(n^(n>>>15),0x846ca68b);
  return ((n^(n>>>16))>>>0)/4294967296;
}
export function lots(i,j){
  const result=[];
  for(const side of [-1,1])for(let k=0;k<2;k++){
    const seed=k*10+side*30;
    const h=rand(i,j,seed);
    const core=Math.abs(i+.5)<1 && Math.abs(j+.5)<2;
    result.push({x:i*SIZE+40+side*13,z:j*SIZE+27+26*k,w:24,d:23,
      h:core? 9+Math.floor(h*4)*3 : 8+Math.floor(h**3*18)*3, side});
  }
  return result;
}
export function controls(raw,seq){
  if(typeof raw!=='string'||raw.length>256)return;
  let v;
  try {v=JSON.parse(raw)} catch{return}
  if(v?.type!=='run'||!Number.isSafeInteger(v.seq)||v.seq<=seq)return;
  const {x,z,yaw,buttons}=v;
  if(![x,z,yaw].every(Number.isFinite)||Math.abs(x)>1||Math.abs(z)>1||Math.abs(yaw)>Math.PI+.001||
     !Number.isInteger(buttons)||buttons<0||buttons>127)return;
  const aim=v.aim===undefined?yaw:v.aim;
  if(!Number.isFinite(aim)||Math.abs(aim)>Math.PI+.001)return;
  return {x,z,yaw,aim,buttons,seq:v.seq};
}
export const keys={sprint:1,jump:2,enter:4,fire:8,punch:16,brake:32,reset:64};
export const district=(x,z)=>['Solana Beach','Coral Heights','Mirage Park','Port Lucero','Vista Keys'][Math.floor((Math.abs(Math.floor((x+120)/240)*17+Math.floor((z+120)/240)*7)))%5];
