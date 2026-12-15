export * from '@gnt/protocol/coast';
import { lots, SIZE } from '@gnt/protocol/coast';

export const pulseRange=54;
export const doorSeconds=1.12;

// Outward correction against the oriented body shell, including the bumpers.
export function separate(x,z,car,radius){
  const c=Math.cos(car.a),s=Math.sin(car.a);
  const u=(x-car.x)*c+(z-car.z)*s,v=(z-car.z)*c-(x-car.x)*s;
  const side=1.02+radius-Math.abs(u),end=2.29+radius-Math.abs(v);
  if(side<=0||end<=0)return;
  const du=side<end?Math.sign(u||1)*side:0,dv=side<end?0:Math.sign(v||1)*end;
  return {x:x+du*c-dv*s,z:z+du*s+dv*c};
}

export function nameplate(label,kind,account,self=false){
  const role=kind==='agent'?'Agent':kind==='npc'?'NPC':account?'Human':'Guest';
  const name=self?'You':role==='Human'?'@'+label:label;
  return {role,text:name+' · '+role};
}

export function block(i,j){
  const walls=lots(i,j);
  for(const side of [-1,1])for(const d of [20,40,60]){
    walls.push({x:i*SIZE+side*11.2,z:j*SIZE+d,r:.32},
      {x:i*SIZE+d,z:j*SIZE+side*11.2,r:.32});
  }
  return walls;
}

// First overlap with a finite game ray. Same footprints for the reticle
// and server events, including rotated cars and the narrow palm trunks.
export function contact(p,dx,dz,shape,limit){
  const x=shape.x-p.x,z=shape.z-p.z;
  if(shape.r){
    const along=x*dx+z*dz,side=x*dz-z*dx;
    const d=shape.r**2-side**2;
    if(d<0||along<0)return Infinity;
    const t=Math.max(0,along-Math.sqrt(d));
    return t<=limit?t:Infinity;
  }
  const c=Math.cos(shape.a||0),s=Math.sin(shape.a||0);
  let first=0,last=limit;
  for(const [offset,dir,size] of [[x*c+z*s,dx*c+dz*s,shape.w],[z*c-x*s,dz*c-dx*s,shape.d]]){
    if(Math.abs(dir)<1e-7){
      if(Math.abs(offset)>size/2)return Infinity;
    }else{
      const half=size/(2*Math.abs(dir));
      first=Math.max(first,offset/dir-half);
      last=Math.min(last,offset/dir+half);
    }
    if(first>last)return Infinity;
  }
  return first;
}

export const silhouette=(o,car)=>car?{x:o.x,z:o.z,a:o.a,w:1.95,d:4.45}:{x:o.x,z:o.z,r:.48};
