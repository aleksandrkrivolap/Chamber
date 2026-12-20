// Server-owned Rapier colliders, no world imports.
import R from '@dimforge/rapier3d-compat';
import {slidingDoor} from '../../packages/protocol/pulse.js';
import {motionStep} from '../../packages/protocol/motion.js';
await R.init();
const vector=(x,y,z)=>({x,y,z});
const rotation=a=>({x:0,y:Math.sin(a/2),z:0,w:Math.cos(a/2)});
const bound=x=>Math.max(-47,Math.min(47,x));
const dt=1/60;
export function motor({rules={},colliders=[],movement}={}){
 const space=()=>new R.World(vector(0,0,0)), physics=space(), actors=new Map();
 const {airAcceleration=12,jetpack,program}=movement??{};
 const respawnFuel=new Map();
 const add=(shape,x,y,z)=>physics.createCollider(shape.setTranslation(x,y,z));
 add(R.ColliderDesc.cuboid(60,0.5,60),0,-0.5,0);
 for(const [type,x,y,z,a,b,c,yaw] of colliders){
   const shape=type==='cylinder'?R.ColliderDesc.cylinder(b,a):R.ColliderDesc.cuboid(a,b,c).setRotation(rotation(yaw));
   add(shape,x,y,z);
 }
 physics.updateSceneQueries();
 let ticks=0;
 function spawn(id,x,z){
   const body=new R.Capsule(.48,.45),q=rotation(0);
   for(let n=0;n<256;n++){
     const r=.6*Math.sqrt(n), a=bound(x+r*Math.cos(n*2.4)),b=bound(z+r*Math.sin(n*2.4));
     if(physics.intersectionWithShape(vector(a,.95,b),q,body))continue;
     const shape=add(R.ColliderDesc.capsule(.48,.45),a,.95,b);
     const mover=physics.createCharacterController(.02);
     mover.enableSnapToGround(.15);
     const p={shape,mover,vx:0,vy:0,vz:0,ground:true};
     if(id>0&&movement){
       p.movement=movement;
       if(program)p.registers=Object.create(null);
       if(jetpack)p.pack={fuel:respawnFuel.get(id)??1,active:false};
       respawnFuel.delete(id);
     }
     actors.set(id,p);
     physics.updateSceneQueries();
     return;
   }
   throw Error('No free spawn');
 }
 function remove(id){
   const p=actors.get(id);
   if(!p)return;
   if(p.pack)respawnFuel.set(id,p.pack.fuel);
   physics.removeCharacterController(p.mover);
   physics.removeCollider(p.shape,false);
   actors.delete(id);
 }
 function simulate(p){
   if(!p.shape.isEnabled())return;
   const {x,y,z}=p.shape.translation();
   const input=!p.to&&ticks<=p.until?p.input:null;
   let dx=0,dz=0,speed=0;
   if(p.to){
     dx=p.to.x-x;dz=p.to.z-z;
     speed=Math.min(rules.walk??6,Math.sqrt(2*(rules.braking??40)*Math.hypot(dx,dz)));
   }else if(input){
     dx=input.x;dz=input.z;speed=input.fast?(rules.sprint??10):(rules.walk??6);
   }
   const norm=Math.hypot(dx,dz)||1;
   const ax=dx*speed/norm-p.vx,az=dz*speed/norm-p.vz;
   const accel=p.movement&&!p.ground?airAcceleration:speed?(rules.acceleration??32):(rules.braking??40);
   const f=Math.min(1,dt*accel/(Math.hypot(ax,az)||1));
   p.vx+=f*ax;p.vz+=f*az;
   const jump=!!p.jump&&p.ground,thrust=input?.thrust===true,height=Math.max(0,y-.95);
   const extra=p.registers&&motionStep(p.movement,{
     grounded:p.ground,fast:!!input?.fast,jump,thrust,fuel:p.pack?.fuel??0,
     vx:p.vx,vy:p.vy,vz:p.vz,y:height
   },p.registers);
   if(jump)p.vy=rules.jump??9;
   p.jump=false;
   if(p.pack){
     const held=thrust&&(jump||!p.ground);
     p.pack.active=held&&p.pack.fuel>0;
     if(p.pack.active){
       p.pack.fuel-=dt/jetpack.fuelSeconds;
       if(p.pack.fuel<1e-10)p.pack.fuel=0;
     }else if(!held){
       p.pack.fuel+=dt/jetpack.rechargeSeconds;
       if(p.pack.fuel>1-1e-10)p.pack.fuel=1;
     }
   }
   // Apply net lift and bounded program output before the same capsule sweep.
   p.vy+=(p.pack?.active?jetpack.thrust:-(rules.gravity??25))*dt;
   if(extra){
     p.vx+=extra.ax*dt;p.vz+=extra.az*dt;
     const scale=Math.min(1,23/(Math.hypot(p.vx,p.vz)||1));
     p.vx*=scale;p.vz*=scale;
     p.vy=Math.min(21,p.vy+extra.ay*dt);
   }
   if(p.movement)p.vy=Math.max(-21,p.vy);
   if(p.pack?.active)p.vy=Math.min(p.vy,jetpack.maxRiseSpeed);
   if((p.pack||extra)&&p.vy>0)p.vy=Math.min(p.vy,Math.max(0,(jetpack?.maxHeight??80)-height)/dt);
   p.mover.computeColliderMovement(p.shape,vector(bound(x+p.vx*dt)-x,p.vy*dt,bound(z+p.vz*dt)-z));
   const d=p.mover.computedMovement();
   p.shape.setTranslation(vector(x+d.x,y+d.y,z+d.z));
   p.ground=p.mover.computedGrounded()&&(!p.movement||p.vy<=0);
   if(p.pack&&(p.ground||!p.pack.fuel))p.pack.active=false;
   if((p.ground&&p.vy<0)||(p.movement&&p.vy>0&&d.y<p.vy*dt-.001))p.vy=0;
 }
 const pos=id=>actors.get(id).shape.translation();
 function clear(a,b){
   const from=pos(a),to=pos(b),ray=new R.Ray(from,vector(to.x-from.x,to.y-from.y,to.z-from.z));
   const hit=physics.castRay(ray,1,true,undefined,undefined,actors.get(a).shape);
   return !hit||hit.collider===actors.get(b).shape;
 }
 return {slidingDoor:(...args)=>slidingDoor(R,physics,...args),grove:true,space,rapier:R,rules,spawn,remove,clear,
   coord:(id,i)=>i?pos(id).z:pos(id).x,
   pose(id){const p=actors.get(id);return [Math.max(0,pos(id).y-.95),p.vx,p.vz,p.vy,p.ground]},
   jetpack(id){const pack=actors.get(id)?.pack;return pack&&{...pack}},
   move(id,x,z){const p=actors.get(id);p.to={x,z};if(p.pack)p.pack.active=false},
   run(id,input){
     const p=actors.get(id);
     p.to=null;p.input=input;p.until=ticks+40;p.jump||=input.jump;
     if(p.pack&&!input.thrust)p.pack.active=false;
   },
   disable(id){
     const p=actors.get(id);
     if(p.pack)p.pack.active=false;
     p.shape.setEnabled(false);
   },
   dash(id,x,z){const p=actors.get(id);p.vx=x*23;p.vz=z*23},
   courier:()=>actors.has(0)?[pos(0).x,pos(0).z]:null,
   courierPose(){return actors.has(0)?this.pose(0):null},
   tick(active){
     // Only a same-tick remove/spawn pair is a respawn, not a later connection.
     respawnFuel.clear();
     if(active&&!actors.has(0))spawn(0,6,0);
     if(!active)remove(0);
     for(let i=0;i<2;i++){
       ticks++;
       if(active)this.move(0,6*Math.cos(ticks/90),6*Math.sin(ticks/90));
       for(const p of actors.values())simulate(p);
       physics.updateSceneQueries();
     }
   },
   dispose:()=>physics.free()
 };
}
