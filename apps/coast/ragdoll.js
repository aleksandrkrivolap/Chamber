import * as C from 'cannon-es';
import * as T from 'three';

// The server moves the contact footprint. This short-lived local rig solves
// joint motion relative to the footprint, never authority over the player.
export function ragdoll(hips,chest,head,limbs,fall){
  const world=new C.World({gravity:new C.Vec3(0,-17,0)});
  world.solver.iterations=14;
  const floor=new C.Body({mass:0,shape:new C.Plane()});
  floor.quaternion.setFromEuler(-Math.PI/2,0,0);
  world.addBody(floor);
  const links=[];
  const [, ,side,speed]=fall;
  function link(node,parent,x,y,z,offset,length,width,mass,angle){
    const centre=new C.Vec3(x,y+offset,z);
    const body=new C.Body({mass,shape:new C.Box(new C.Vec3(width,length/2,width*.83)),
      position:centre,linearDamping:.47,angularDamping:.24,collisionFilterGroup:2,collisionFilterMask:1});
    body.velocity.set(0,Math.min(3,speed*.19),0);
    body.angularVelocity.set(3.4+speed*.15,side*1.2,side*(parent?1.8:3.1));
    world.addBody(body);
    if(parent){
      const joint=new C.Vec3(x,y,z);
      world.addConstraint(new C.ConeTwistConstraint(parent,body,{
        pivotA:joint.vsub(parent.position),pivotB:joint.vsub(body.position),
        axisA:new C.Vec3(0,1,0),axisB:new C.Vec3(0,1,0),angle,twistAngle:.45,collideConnected:false
      }));
    }
    links.push({node,body});
    return body;
  }
  const pelvis=link(hips,null,0,.95,0,0,.24,.16,6);
  const torso=link(chest,pelvis,0,.95,0,.31,.59,.185,9,.5);
  link(head,torso,0,1.582,0,.1,.28,.135,3,.45);
  for(const {s,leg,knee,arm,elbow} of limbs){
    const thigh=link(leg,pelvis,s*.099,.95,0,-.218,.436,.09,4,1.1);
    link(knee,thigh,s*.099,.515,0,-.22,.44,.078,3,1.28);
    const upper=link(arm,torso,s*.235,1.443,0,-.156,.312,.069,2,1.6);
    link(elbow,upper,s*.235,1.131,0,-.18,.36,.056,1,1.3);
  }
  let elapsed=0;
  const rot=new T.Quaternion(),parentRotation=new T.Quaternion();
  return age=>{
    // Limit catch-up work for spectators joining in the middle of a fall.
    for(let i=0;i<32&&elapsed<Math.min(1.82,age);i++){
      world.step(1/60);elapsed+=1/60;
    }
    const blend=1-T.MathUtils.smoothstep(age,1.64,2.3);
    hips.position.lerp(new T.Vector3(0,pelvis.position.y,0),blend);
    for(const {body,node} of links){
      rot.copy(body.quaternion);
      if(node!==hips){
        const base=links.find(l=>l.node===node.parent);
        parentRotation.copy(base.body.quaternion).invert();
        rot.premultiply(parentRotation);
      }
      node.quaternion.slerp(rot,blend);
    }
  };
}
