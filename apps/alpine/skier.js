import * as T from 'three';
import {height} from './mountain.js';

export function skier(scene,color=0xff420c){
  const root=new T.Group(),upper=new T.Group();
  scene.add(root);root.add(upper);
  const dark=0x0b1b36,white=0xebfaff,cyan=0x12bce9;
  const sphere=new T.SphereGeometry(1,16,12),cube=new T.BoxGeometry();
  const part=(p,c,x,y,z,w,h,l,g=sphere)=>{
    const m=new T.Mesh(g,new T.MeshStandardMaterial({color:c,roughness:.52}));
    m.scale.set(w,h,l);m.position.set(x,y,z);p.add(m);return m;
  };
  const sides=[-1,1].map(s=>{
    const ski=new T.Group();
    root.add(ski);
    const blade=part(ski,dark,0,.035,-.13,.113,.04,1.77,cube);
    part(ski,cyan,0,.06,-.13,.104,.012,1.76,cube);
    part(ski,color,0,.092,-1.08,.115,.046,.21,cube).rotation.x=.34;
    part(ski,white,0,.115,-.04,.088,.085,.202);
    part(ski,dark,0,.213,0,.084,.147,.096);
    part(ski,color,0,.25,0,.089,.032,.101);
    const shin=part(root,dark,0,0,0,.094,.266,.112);
    const thigh=part(root,dark,0,0,0,.122,.271,.136);
    const arm=part(upper,color,s*.285,.358,.015,.116,.237,.113);
    arm.rotation.z=s*.34;arm.rotation.x=-.22;
    part(upper,dark,s*.347,.19,-.115,.092,.107,.232).rotation.x=-.24;
    part(upper,dark,s*.386,.164,-.337,.095,.098,.112);
    part(upper,white,s*.388,.026,.277,.014,.016,1.45,cube).rotation.x=.24;
    part(upper,dark,s*.388,-.118,.885,.056,.021,.055);
    part(upper,white,s*.27,.449,.022,.125,.04,.113);
    return {s,ski,shin,thigh};
  });
  part(upper,dark,0,0,0,.24,.19,.176);
  part(upper,color,0,.326,0,.272,.382,.199);
  part(upper,white,0,.478,.012,.274,.086,.191);
  part(upper,color,0,.56,0,.263,.12,.184);
  part(upper,dark,0,.34,.164,.156,.217,.065);
  part(upper,cyan,0,.34,.218,.032,.125,.015);
  part(upper,dark,0,.751,-.045,.18,.206,.18);
  part(upper,white,0,.819,-.043,.188,.156,.19);
  part(upper,0x123560,0,.761,-.054,.19,.054,.198);
  part(upper,cyan,0,.756,-.157,.176,.085,.133);
  const shade=new T.Mesh(new T.CircleGeometry(1,28),new T.MeshBasicMaterial({color:0x36598b,transparent:true,opacity:.28}));
  shade.rotation.x=-Math.PI/2;shade.scale.set(.5,1.16,1);shade.position.y=.028;root.add(shade);
  function pose(x,d,turn,t,tuck){
    root.position.set(x,height(x,d)+.02,-d);
    root.rotation.set(Math.atan(height(x,d+.5)-height(x,d-.5)),-turn*.43,-.024*turn,'YXZ');
    const lean=turn*.35;
    const hip=.886-.14*tuck-.109*Math.abs(turn)+.026*Math.sin(t*7);
    upper.position.set(lean,hip,.018);
    upper.rotation.set(-.46-.48*tuck,turn*.15,-lean*.74);
    for(const {s,ski,shin,thigh} of sides){
      const foot=s*(.178+.081*Math.abs(turn)),knee=foot+lean*.68;
      ski.position.set(foot,0,s*turn*.15);ski.rotation.z=-lean*.83;
      shin.position.set((foot+knee)*.5,.376,-.129+s*turn*.13);
      shin.rotation.set(-.57,0,(foot-knee)*2.16);
      thigh.position.set((knee+lean+s*.122)/2,(hip+.528)/2,-.11+s*turn*.055);
      thigh.rotation.set(Math.atan2(.29-s*turn*.13,hip-.528),0,(knee-lean-s*.122)*2.15);
    }
  }
  return {root,pose};
}
