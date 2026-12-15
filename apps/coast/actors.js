import * as THREE from "three";
import {ragdoll} from './ragdoll.js';

const { sin, cos, PI, abs, max, min } = Math;
const TAU = PI * 2;
const { lerp, clamp, smoothstep, damp } = THREE.MathUtils;
const geometryCache = new Map();
const materialCache = new Map();

// One fabric atlas per color. The bottom strip doubles as two solid swatches
// so that skin, trim and printed cloth can all share a draw per joint.
function wardrobe(color, hero) {
  const dye = new THREE.Color(color);
  if (hero) dye.lerp(new THREE.Color(0x00ded2), .78);
  const key = (hero ? "sunset" : "street") + dye.getHexString();
  if (materialCache.has(key)) return materialCache.get(key);
  const canvas = document.createElement("canvas");
  const scale = hero ? 1 : 1/8;
  canvas.width = 1536 * scale;
  canvas.height = 1024 * scale;
  const c = canvas.getContext("2d");
  c.scale(scale, scale);
  const ink = "#211633", cream = "#fff2bf", pink = "#ff4781";
  const rect = (x,y,w,h,fill) => {
    c.fillStyle = fill;
    c.fillRect(x,y,w,h);
  };
  function path(d,fill,stroke,width) {
    const p = new Path2D(d);
    if (fill) { c.fillStyle = fill; c.fill(p); }
    if (stroke) { c.lineWidth = width; c.strokeStyle = stroke; c.stroke(p); }
  }
  function palm(x,y,size,angle) {
    c.save();
    c.translate(x,y);
    c.rotate(angle);
    c.scale(size,size);
    path("M -8 0 Q -33 -94 0 -184 Q -20 -91 10 0Z",ink);
    c.translate(0,-182);
    for (const a of [-1.92,-1.28,-.63,.15,.88,1.49,2.1]) {
      c.save();
      c.rotate(a);
      path("M0 0 Q27 -84 89 -65 Q60 -64 48 -49 L48 -59 L39 -39 L38 -48 L23 -25 L25 -36Z",ink);
      c.restore();
    }
    c.restore();
  }
  rect(0,0,1536,1024,"#" + dye.getHexString());
  c.lineJoin = c.lineCap = "round";
  c.globalAlpha = .13;
  for (let j=0;j<7;j++) for (let i=-1;i<10;i++) {
    palm(i*170+j%2*85,170*j,.57,(i+j)%2 ? -.6 : .55);
  }
  c.globalAlpha = 1;
  rect(0,908,768,116,"#" + dye.getHexString());
  rect(768,908,768,116,"white");
  // Yoke, hem stitching and the two edges of the open camp shirt.
  path("M0 120 Q768 197 1536 120",null,"#14535e80",7);
  path("M0 114 Q768 191 1536 114",null,"#ffffff80",3);
  rect(0,852,1536,10,ink);
  rect(0,866,1536,5,cream);
  for (const x of [0,1536]) {
    c.save();
    c.translate(x,0);
    c.scale(x ? -1 : 1,1);
    path("M-20 0H210 Q54 276 63 570 L109 900 H-20Z","#fff6e5",ink,19);
    path("M221 0 Q63 276 76 570 L122 900",null,cream,5);
    path("M0 0 H183 Q82 234 0 228Z","#b86546","#f8dab6",6);
    c.restore();
  }
  if (hero) {
    c.translate(768,400);
    const sky = c.createLinearGradient(0,-201,0,170);
    ["#fff998","#ffb12a","#ff5865","#fa238b","#753ed2"].forEach((v,i)=>sky.addColorStop(i/4,v));
    c.beginPath();
    c.arc(0,0,207,0,TAU);
    c.fillStyle = sky;
    c.fill();
    c.lineWidth = 29;
    c.strokeStyle = ink;
    c.stroke();
    c.lineWidth = 8;
    c.strokeStyle = cream;
    c.stroke();
    c.save();
    c.clip();
    for(let i=0;i<9;i++) rect(-220,-63+22*i,440,2+i,ink);
    path("M-224 67 L-125 26 -94 37 -45 19 33 55 129 7 224 40V91H-224Z",ink);
    for(let i=0;i<8;i++) rect(-64+i*6,84+i*12,138-i*13,6,cream);
    c.restore();
    palm(-111,119,1.17,.12);
    palm(142,118,.85,-.27);
    for(const [x,y] of [[33,-128],[70,-97],[-8,-91]]) {
      c.save();
      c.translate(x,y);
      path("M-20 -5 Q-4 -6 0 4 Q5 -9 21 -10",null,ink,6);
      c.restore();
    }
    c.rotate(-.105);
    c.font = "italic 900 112px Georgia, serif";
    c.textAlign = "center";
    c.strokeStyle = ink;
    c.lineWidth = 20;
    c.strokeText("Sundown",0,224,496);
    c.fillStyle = pink;
    c.fillText("Sundown",0,225,496);
    c.fillStyle = cream;
    c.fillText("Sundown",0,217,496);
    path("M-207 268 Q-46 226 206 250 Q-14 251 -207 283Z",pink,ink,7);
    for (const [x,y] of [[-213,-106],[209,-128],[231,78],[-202,102]]) {
      c.save();
      c.translate(x,y);
      path("M0 -29 Q3 -3 21 0 Q3 3 0 29 Q-3 3 -21 0 Q-3 -3 0 -29",cream,ink,4);
      c.restore();
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = hero ? 4 : 1;
  const mat = new THREE.MeshStandardMaterial({map,vertexColors:true,roughness:.76});
  materialCache.set(key,mat);
  return mat;
}

const skin = 0xc57b54, shade = 0x9e543e, hair = 0x201820;
const denim = 0x25304a, seam = 0x46516a, sole = 0xfff1d6, gold = 0xffbf53;
const cloth = 0xffffff;

// Cross sections are [height, half-width, half-depth, z, x, brightness].
// Angles run from front seam to front seam, with the print centered on +Z.
function sculpt(hero, build) {
  const xyz = [], rgb = [], uv = [], indices = [];
  const tint = new THREE.Color();
  function vertex(x,y,z,light,u= .75,v= .055) {
    xyz.push(x,y,z);
    rgb.push(tint.r*light,tint.g*light,tint.b*light);
    uv.push(u,v);
  }
  function loft(color, rows, fabric=false, deform, sides=hero ? 20 : 12) {
    tint.setHex(color);
    const start = xyz.length/3;
    for (const [j,[y,w,d,z=0,x=0,light=1]] of rows.entries()) {
      for(let i=0;i<=sides;i++) {
        const u=i/sides, a=TAU*(u-.5);
        const r=deform ? deform(a,y) : 1;
        vertex(x+w*r*sin(a),y,z+d*r*cos(a),light,
          fabric==="print" ? u : fabric ? .25 : .75,
          fabric==="print" ? .125+(y+.078)*1.31 : .055);
        const b=start+j*(sides+1)+i;
        if(j && i) indices.push(b-sides-2,b-sides-1,b, b-sides-2,b,b-1);
      }
    }
    const top=start+(rows.length-1)*(sides+1);
    for(let i=1;i<sides-1;i++) indices.push(start,start+i+1,start+i,top,top+i,top+i+1);
  }
  function oval(color,x,y,z,w,h,d,tilt=0,turn=0) {
    const rows=[], n=hero ? 8 : 5;
    for(let i=0;i<=n;i++) {
      const a=PI*(i/n-.5), r=cos(a);
      rows.push([y+h*sin(a),w*r,d*r,z+tilt*sin(a),x+turn*sin(a)]);
    }
    loft(color,rows,false,null,hero ? 12 : 8);
  }
  function line(color,r,...points) {
    tint.setHex(color);
    const curve = new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
    const g = new THREE.TubeGeometry(curve,points.length*2,r,5);
    const offset = xyz.length/3;
    const p = g.attributes.position;
    for(let i=0;i<p.count;i++) vertex(p.getX(i),p.getY(i),p.getZ(i),1);
    for(const i of g.index.array) indices.push(offset+i);
    g.dispose();
  }
  build(loft,oval,line);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(xyz,3));
  geo.setAttribute("color",new THREE.Float32BufferAttribute(rgb,3));
  geo.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function torso(loft,oval,line) {
  loft(skin,[[.501,.082,.085],[.57,.075,.075],[.62,.065,.069,-.008],[.71,.069,.073,-.018]]);
  loft(cloth,[
    [-.078,.219,.165,.008,0,.76],[-.06,.221,.168,.009],[-.027,.211,.161,.008],
    [.016,.201,.15,0,0,.84],[.045,.195,.142],[.084,.179,.125,0,0,.78],
    [.106,.181,.129],[.133,.172,.122,0,0,.89],[.18,.169,.123],
    [.24,.175,.13],[.32,.198,.147,-.006],[.391,.222,.157,-.012],
    [.445,.235,.148,-.008],[.491,.248,.13],[.526,.239,.114],
    [.548,.204,.105],[.568,.136,.092],[.583,.079,.078]
  ],"print",(a,y)=>1+.096*(1-smoothstep(y,0,.13))*sin(2*a)**2+(.011+.033*smoothstep(abs(a),.7,1.7))*
    (sin(12*a+4*y)+.43*sin(21*a-9*y)+.5*cos(6*a+48*y)),48);
  loft(0xe0f5f1,[[.54,.114,.103],[.559,.121,.105],[.6,.092,.086]],true);
  for (const s of [-1,1]) {
    loft(cloth,[[.424,.006,.006,-.148,s*.124],[.492,.055,.017,-.12,s*.11],
      [.55,.047,.019,-.089,s*.096],[.594,.024,.022,-.063,s*.066]],true);
    line(sole,.003,[s*.124,.427,-.154],[s*.065,.497,-.136],[s*.048,.568,-.091]);
  }
  line(gold,.004,[-.073,.575,-.08],[-.046,.493,-.14],[0,.461,-.164],[.046,.493,-.14],[.073,.575,-.08]);
  oval(gold,0,.452,-.165,.012,.017,.004);
}

function head(loft,oval,line) {
  loft(skin,[[.001,.037,.04,-.053],[.013,.061,.068,-.035],[.046,.081,.086,-.014],
    [.079,.088,.095,-.009],[.107,.093,.098,-.004],[.128,.092,.099],
    [.172,.091,.098],[.204,.077,.088],[.23,.034,.046]]);
  loft(shade,[[.049,.023,.004,-.105],[.053,.026,.005,-.105],[.057,.017,.004,-.105]]);
  loft(skin,[[.067,.016,.01,-.1],[.077,.018,.016,-.108],[.088,.012,.015,-.109],[.129,.009,.006,-.099]]);
  // Close fade with a swept, ridged crown.
  loft(0x36242a,[[.04,.062,.031,.058],[.061,.082,.05,.052],[.111,.096,.068,.04],
    [.142,.098,.095,.012],[.175,.096,.105],[.205,.078,.093]]);
  loft(hair,[[.105,.074,.046,.064],[.128,.092,.083,.033],[.166,.104,.111,.008],
    [.208,.105,.114,.001,.007],[.243,.091,.097,-.014,.012],[.267,.048,.053,-.031,.021],
    [.271,.013,.023,-.038,.021]],false,(a,y)=>1+.038*cos(15*a+37*y)+.016*sin(28*a+51*y),48);
  for(let i=-3;i<=3;i++) {
    oval(i%2 ? 0x2c1e25 : hair,i*.025,.207-.004*abs(i),-.071,.029,.061-.005*abs(i),.055,.012,.026);
    line(0x3b282b,.0027,[i*.022,.112,.11-.003*i*i],[i*.027,.177,.122-.005*i*i],
      [i*.027+.009,.226,.106-.005*i*i],[i*.023+.019,.251,.052-.003*i*i]);
  }
  for(const s of [-1,1]) {
    oval(skin,s*.092,.093,.005,.015,.033,.021);
    oval(shade,s*.104,.095,.003,.005,.021,.011);
    oval(gold,s*.1,.072,.001,.006,.007,.006);
    oval(0x171528,s*.045,.111,-.099,.047,.032,.012,0,s*.004);
    line(gold,.0035,[s*.009,.131,-.108],[s*.05,.141,-.104],[s*.088,.131,-.094],[s*.101,.12,.012]);
    line(0x765068,.003,[s*.023,.12,-.111],[s*.054,.124,-.111],[s*.073,.123,-.109]);
  }
  line(gold,.004,[-.019,.123,-.107],[0,.127,-.11],[.019,.123,-.107]);
}

function thigh(loft,oval,line,s) {
  loft(denim,[[-.49,.041,.044],[-.462,.068,.071],[-.425,.075,.078],[-.4,.081,.079],
    [-.376,.078,.077,0,0,.71],[-.353,.086,.085],[-.297,.088,.094],
    [-.206,.094,.108],[-.117,.101,.12,.004],[-.056,.099,.114,.006],[.034,.082,.097],[.08,.061,.069]]);
  line(seam,.003,[s*.108,-.06,0],[s*.092,-.225,0],[s*.079,-.4,0]);
  line(seam,.003,[-.054,-.086,.107],[-.049,-.151,.106],[0,-.178,.119],[.049,-.151,.106],[.054,-.086,.107]);
}
function shin(loft,oval,line,s) {
  loft(denim,[[-.452,.053,.061],[-.404,.064,.073],[-.389,.068,.077],[-.377,.063,.07,0,0,.64],
    [-.354,.067,.072],[-.33,.059,.066,0,0,.8],[-.302,.064,.068],[-.23,.065,.076,.008],
    [-.155,.074,.086,.012],[-.1,.074,.081,.009],[-.069,.071,.074,0,0,.69],
    [-.049,.078,.078],[-.02,.074,.074],[.017,.073,.073],[.052,.058,.051]],
    false,(a,y)=>1+.032*sin(7*a+30*y));
  loft(seam,[[-.429,.068,.075],[-.396,.069,.077]]);
  line(seam,.003,[s*.074,-.013,0],[s*.072,-.162,.01],[s*.063,-.372,0]);
}
function shoe(loft,oval,line,s) {
  loft(0x332b40,[[-.095,.071,.144,-.057],[-.083,.076,.15,-.057]]);
  loft(sole,[[-.084,.077,.151,-.057],[-.055,.079,.152,-.057],[-.047,.076,.147,-.056]]);
  loft(0xf2e3ce,[[-.049,.075,.147,-.057],[-.02,.074,.139,-.05],[.001,.071,.104,-.02],
    [.047,.068,.076,.005],[.065,.063,.069,.005]]);
  oval(0x139d9e,0,-.004,.074,.054,.041,.018,-.009);
  line(0xf55848,.011,[s*.074,-.032,-.078],[s*.073,-.02,-.021],[s*.06,.009,.036]);
  for(let i=0;i<4;i++) line(sole,.004,[-.038,i*.012,-.12+i*.016],[0,.006+i*.012,-.126+i*.016],[.038,i*.012,-.12+i*.016]);
}

function upper(loft,oval) {
  oval(skin,0,-.211,0,.067,.151,.071);
  loft(cloth,[[-.216,.08,.086],[-.201,.086,.092],[-.17,.087,.092],
    [-.137,.082,.088,0,0,.83],[-.11,.09,.102],[-.052,.096,.111],[.004,.094,.11],
    [.044,.078,.094],[.069,.052,.068],[.079,.027,.045]],true,(a,y)=>1+.034*cos(9*a+y*23));
  loft(0x183246,[[-.219,.084,.09],[-.196,.089,.095]]);
  loft(sole,[[-.21,.087,.093],[-.205,.088,.094]]);
}
function lower(loft,oval,line,s) {
  loft(skin,[[-.292,.034,.043],[-.245,.038,.044],[-.181,.041,.049],[-.113,.054,.063],
    [-.068,.06,.066],[-.026,.057,.059],[.013,.053,.054],[.048,.033,.04]]);
  loft(s<0 ? gold : hair,[[-.257,.043,.049],[-.231,.044,.051]]);
  oval(s<0 ? hair : gold,s*.041,-.243,0,.009,.021,.021);
  oval(skin,0,-.32,0,.042,.065,.051);
  for(let i=0;i<4;i++) oval(skin,0,-.362+i*.004,-.032+i*.022,.033,.037,.014,0,s*.009);
  oval(skin,-s*.027,-.333,-.034,.021,.043,.021,.017);
}
function blaster(loft,oval) {
  // High-contrast silhouette for the fictional Pulse sidearm.
  loft(0x20213e,[[-.66,.052,.048,.078],[-.62,.064,.06,.078],[-.35,.068,.067,.078],[-.27,.052,.056,.078]]);
  loft(0xff6041,[[-.62,.056,.044,.104],[-.6,.067,.05,.104],[-.33,.068,.053,.104],[-.3,.054,.048,.104]]);
  oval(0x202238,0,-.348,.012,.053,.064,.119);
  loft(0xffbf65,[[-.352,.068,.066,.08],[-.295,.069,.064,.08],[-.265,.054,.054,.08]]);
  oval(0x84fff5,0,-.263,.088,.04,.012,.022);
  oval(0x89fff8,0,-.675,.078,.046,.027,.046);
  for(const s of [-1,1])oval(0x37e8ff,s*.068,-.49,.088,.006,.09,.012);
}

export function makeActor(color,hero=false) {
  const root = new THREE.Group();
  const hips = new THREE.Group();
  const model=new THREE.Group();
  root.add(model);model.add(hips);
  const material = wardrobe(color,hero);
  function joint(parent,build,x,y,z,s=0) {
    const key = build.name + ":" + hero + ":" + s;
    if (!geometryCache.has(key)) {
      geometryCache.set(key,sculpt(hero,(...args)=>build(...args,s)));
    }
    const part = new THREE.Mesh(geometryCache.get(key),material);
    part.position.set(x,y,z);
    part.castShadow = true;
    part.receiveShadow = hero;
    parent.add(part);
    return part;
  }
  const chest = joint(hips,torso,0,0,0);
  const face = joint(chest,head,0,.632,-.022);
  const limbs = [-1,1].map(s=>{
    const leg = joint(hips,thigh,s*.099,0,0,s);
    const knee = joint(leg,shin,0,-.435,0,s);
    const foot = joint(knee,shoe,0,-.438,0,s);
    const arm = joint(chest,upper,s*.235,.493,0);
    const elbow = joint(arm,lower,0,-.312,0,s);
    const pulse = s===1 ? joint(elbow,blaster,0,0,0) : null;
    return {s,leg,knee,foot,arm,elbow,pulse};
  });
  let phase=0, speed=0, jump=0, hold=0, clock=0, last="", elapsed=0,rig;
  function update(dt,state={}) {
    dt = clamp(dt,0,.1);
    clock = state.time ?? clock+dt;
    const action = state.action ?? "idle";
    hips.rotation.set(0,0,0);
    hips.scale.setScalar(1);
    for(const {knee,elbow} of limbs){knee.rotation.set(0,0,0);elbow.rotation.set(0,0,0)}
    elapsed = action===last ? elapsed+dt : 0;
    last = action;
    const fire = action==="fire";
    const armed = (!!state.armed || fire)&&!state.fall&&!state.seat;
    speed = damp(speed,abs(state.speed || 0),14,dt);
    jump = damp(jump,state.air ? 1 : 0,19,dt);
    hold = damp(hold,armed && action!=="punch" ? 1 : 0,20,dt);
    const walk = smoothstep(speed,0,.85);
    const run = smoothstep(speed,1.95,4.9);
    const cadence = min(1.92,.64+.18*speed+.22*run);
    phase = (phase+dt*cadence*walk*(1-jump))%1;
    const cycle = phase*TAU;
    const stride = min(.85,speed*(.61-.26*run)/cadence);
    const breath = sin(clock*2.75);
    const motion = walk*(1-jump);
    const punch = action==="punch" ? smoothstep(elapsed,0,.085)*(1-smoothstep(elapsed,.13,.31)) : 0;
    const kick = fire ? Math.exp(-18*(elapsed%.165)) : 0;
    const sway = sin(cycle+.28)*motion;
    const bob = -cos(cycle*2-.36)*(.018+.026*run)*motion;
    hips.position.set(.026*sway+.008*sin(clock*1.3)*(1-walk),
      .947+(.003*breath)*(1-walk)+bob-(.014+.051*run)*motion-.027*jump,0);
    const lean = -.022-.084*motion-.19*run*motion-.135*jump-.096*punch;
    const twist = -cos(cycle)*(.11+.14*run)*motion+.42*punch+.17*hold;
    chest.rotation.set(lean,twist,-.045*sway+.011*breath,"YXZ");
    chest.scale.z = 1+.01*breath;
    face.rotation.set(-lean*.77+.015*breath,-twist*.89+.065*sin(clock*1.17)*(1-walk),.035*sway);

    for(const {s,leg,knee,foot,arm,elbow,pulse} of limbs) {
      // Stance travels backwards at ground speed. Solve the two rigid links
      // to the ankle target; recover the heel first on the swing half.
      const p = (phase+(s<0 ? .5 : 0))%1;
      const duty = .61-.26*run;
      const t = max(0,(p-duty)/(1-duty));
      const reach = stride*(p<duty ? .5-p/duty : -.5*cos(PI*t));
      const lift = walk*(.105+.29*run)*sin(t*PI)**2*(1+.47*cos(t*PI));
      const drop = hips.position.y-.0972-lift;
      const half = Math.acos(clamp(Math.hypot(reach,drop)/.873,0,1));
      const flex = lerp(-2*half,s>0 ? -1.04 : -1.58,jump);
      const swing = lerp(Math.atan2(reach,drop)+half,s>0 ? 1.18 : .16,jump);
      leg.rotation.set(swing,0,s*(.048+.033*(1-walk))-.029*sway,"ZXY");
      knee.rotation.x = flex;
      foot.rotation.x = lerp(walk*sin(PI*t)*(.16-.7*cos(PI*t)-.38*run),-.52,jump)-swing-flex;
      foot.rotation.y = -s*.095;

      let shoulder = -.144-s*cos(cycle-.23)*motion*(.48+.38*run)-.38*run*motion+.018*breath;
      let bend = .24+motion*(.32+run*.78)-.16*s*sin(cycle)*motion;
      let spread = .115+.055*motion;
      shoulder = lerp(shoulder,s>0 ? -.96 : .63,jump);
      bend = lerp(bend,1.08,jump);
      spread += .64*jump;
      if(s>0) {
        const ready=fire||state.aiming;
        shoulder = lerp(shoulder,(ready?1.25:.52)+kick*.11,hold);
        bend = lerp(bend,(ready ? .34 : 1.87)+kick*.07,hold);
        shoulder = lerp(shoulder,1.59,punch);
        bend = lerp(bend,.045,punch);
        spread = lerp(spread,ready||punch ? .04 : .34,max(hold,punch));
        pulse.visible = armed && action!=="punch";
      } else {
        bend += .54*hold+.69*punch;
        shoulder -= .44*punch;
      }
      arm.rotation.set(shoulder,s>0 ? -.13*hold-.28*punch : 0,s*spread,"YZX");
      elbow.rotation.x = bend;
    }
    const sit=state.seat||0;
    if(sit){
      hips.position.set(0,lerp(hips.position.y,state.sedan?.52:.45,sit),0);
      hips.scale.setScalar(1-sit*(state.sedan?.1:.2));
      chest.rotation.set(.16*sit,0,0);face.rotation.set(-.16*sit,0,0);
      for(const {s,leg,knee,foot,arm,elbow} of limbs){
        leg.rotation.x=lerp(leg.rotation.x,1.44,sit);
        knee.rotation.x=lerp(knee.rotation.x,-.98,sit);
        foot.rotation.x=lerp(foot.rotation.x,-.44,sit);
        arm.rotation.set(lerp(arm.rotation.x,1.04,sit),0,s*.09);
        elbow.rotation.x=lerp(elbow.rotation.x,.92,sit);
      }
    }
    if(state.reach){
      const {arm,elbow}=limbs[state.side>0?1:0];
      arm.rotation.set(1.13,0,state.side*1.15*state.reach);
      elbow.rotation.x=.6;
      chest.rotation.y+=state.side*.53*state.reach;
    }
    if(state.fall){
      rig??=ragdoll(hips,chest,face,limbs,state.fall);
      rig(state.fall[0]);
    }else rig=null;
  }
  update(0);
  return {root,model,update,pulse:limbs[1].pulse};
}
