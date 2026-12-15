// This schema is data only. Hosts never import modules from a world.
export const ranges = {
  walk:[1,12], sprint:[1,18], jump:[2,15], gravity:[8,45],
  acceleration:[2,80], braking:[1,90], pickupRadius:[.25,3], respawn:[1,300]
};
function number(v,min,max){return Number.isFinite(v)&&v>=min&&v<=max}
function collider(c){
  if(!Array.isArray(c))return false;
  const [shape,x,y,z,a,b,d,yaw]=c;
  if(!number(x,-54,54)||!number(y,-12,40)||!number(z,-54,54)||
    !number(a,.02,15)||!number(b,.02,30))return false;
  return (shape==='cylinder'&&c.length===6)||
    (shape==='box'&&c.length===8&&number(d,.02,15)&&number(yaw,-100,100));
}

export function worldSpec(files){
  if(!Object.hasOwn(files,'world.json'))return null;
  const s=JSON.parse(files['world.json']);
  if(s?.sdk!==2 || !['none','nature','lunar'].includes(s.assets) ||
    !Array.isArray(s.colliders)||s.colliders.length>768||!s.colliders.every(collider)||
    !s.rules || typeof s.rules!=='object'||Array.isArray(s.rules)||
    !Object.entries(s.rules).every(([k,v])=>Object.hasOwn(ranges,k)&&number(v,...ranges[k]))||
    Object.keys(s).some(k=>!['sdk','assets','rules','colliders'].includes(k)))
    throw Error('Invalid world.json. Check SDK.md for shapes, ranges and allowed fields.');
  return s;
}
