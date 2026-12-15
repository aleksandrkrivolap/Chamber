import * as THREE from "three";

const ink = 0x151420, rubber = 0x22212b, graphite = 0x383543;
const alloy = 0xd6d5d5, champagne = 0xffce87, white = 0xfff5e6;
const front = -1.365, rear = 1.375, radius = 0.33;
const unitBox = new THREE.BoxGeometry();
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const vec = (p) => new THREE.Vector3(...p);

// One indexed buffer per finish, built once per model. Colors are linear.
class Batch {
  positions = [];
  colors = [];
  normals = [];
  indices = [];

  vertex(p, n, color) {
    this.positions.push(...p);
    this.normals.push(...n);
    this.colors.push(color.r, color.g, color.b);
  }

  quad(a, b, c, d, tint = 0xffffff) {
    const n = vec(b).sub(vec(a)).cross(vec(d).sub(vec(a))).normalize();
    const i = this.positions.length / 3;
    const color = new THREE.Color(tint);
    for (const p of [a,b,c,d]) this.vertex(p, n, color);
    this.indices.push(i,i+1,i+2, i,i+2,i+3);
  }

  box(x,y,z,w,h,l,tint = 0xffffff, rotation) {
    const q = rotation?.isQuaternion ? rotation :
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rotation || [])));
    const center = new THREE.Vector3(x,y,z);
    const size = new THREE.Vector3(w,h,l);
    const i = this.positions.length / 3;
    const { position, normal } = unitBox.attributes;
    const color = new THREE.Color(tint);
    for (let j = 0; j < position.count; j++) {
      const p = new THREE.Vector3().fromBufferAttribute(position,j);
      const n = new THREE.Vector3().fromBufferAttribute(normal,j);
      this.vertex(p.multiply(size).applyQuaternion(q).add(center), n.applyQuaternion(q), color);
    }
    for (const index of unitBox.index.array) this.indices.push(i+index);
  }

  bar(a,b,w,h,tint) {
    const delta = vec(b).sub(vec(a));
    const center = vec(a).lerp(vec(b),0.5);
    const length = delta.length();
    this.box(...center,length,w,h,tint,new THREE.Quaternion().setFromUnitVectors(X,delta.normalize()));
  }

  // Revolve an axial profile around X, smoothing only around the circumference.
  ring(x,y,z,r1,r2,depth,tint,steps = 24) {
    const color = new THREE.Color(tint);
    const i = this.positions.length / 3;
    for (let j=0; j<steps; j++) {
      const a = j*2*Math.PI/steps, c = Math.cos(a), s = Math.sin(a);
      const n = new THREE.Vector3(r1-r2,depth*c,depth*s).normalize();
      this.vertex([x,y+r1*c,z+r1*s],n,color);
      this.vertex([x+depth,y+r2*c,z+r2*s],n,color);
      const k = i+2*j, m = i+2*((j+1)%steps);
      this.indices.push(k,m,m+1, k,m+1,k+1);
    }
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    for (const [key, data] of [["position",this.positions],["normal",this.normals],["color",this.colors]]) {
      g.setAttribute(key,new THREE.Float32BufferAttribute(data,3));
    }
    g.setIndex(this.indices);
    g.computeBoundingSphere();
    return g;
  }
}

function buildWheel(sedan) {
  const b = new Batch();
  const rim = sedan ? .195 : .22;
  b.ring(-.12,0,0,.001,.285,0,rubber);
  b.ring(-.12,0,0,.285,.33,.035,rubber);
  b.ring(-.085,0,0,radius,radius,.17,ink);
  b.ring(.085,0,0,.33,.311,.027,rubber);
  b.ring(.112,0,0,.311,.282,.01,0x2e2b36);
  b.ring(.122,0,0,.282,rim,0,rubber);
  b.ring(.122,0,0,rim,rim-.014,.004,alloy);
  b.ring(.126,0,0,rim-.014,rim-.025,-.027,0x817781);
  b.ring(.099,0,0,rim-.025,.001,0,ink);
  b.ring(.101,0,0,rim-.056,.01,0,0x66616b);
  const count = sedan ? 10 : 5;
  for (let i=0; i<count; i++) {
    const a = i*2*Math.PI/count;
    const spoke = (r,t) => [.118,Math.cos(a)*r-Math.sin(a)*t,Math.sin(a)*r+Math.cos(a)*t];
    const width = sedan ? .014 : .036;
    b.quad(spoke(.04,-.02),spoke(rim-.015,-width),spoke(rim-.015,width),spoke(.04,.02),alloy);
    b.bar(spoke(.045,.014),spoke(rim-.02,width),.009,.009,white);
  }
  b.ring(.119,0,0,.06,.047,.01,alloy,16);
  b.ring(.129,0,0,.047,.001,0,graphite,16);
  b.ring(.13,0,0,.024,.001,0,sedan ? alloy : champagne,12);
  return b.geometry();
}

function hull({paint,trim,doors}, sedan, police) {
  // Cross-sections follow the wheel openings instead of clipping tires into a box.
  const stations = [-2.23,-2.075,-1.86,-.86,0,.87,1.86,2.08,2.23];
  for (const axle of [front,rear]) {
    stations.push(axle-.39,axle+.39);
    for (let i=0; i<=12; i++) stations.push(axle+.375*Math.cos(i*Math.PI/12));
  }
  stations.sort((a,b)=>a-b);
  trim.box(0,.222,0,1.45,.12,4.29,ink);
  const sections = stations.map(z => {
    const dz = Math.min(Math.abs(z-front), Math.abs(z-rear));
    const arch = dz<=.37501;
    const low = arch ? .33+Math.sqrt(Math.max(0,.375**2-dz**2)) : .185;
    const flare = Math.max(0,1-dz/.83);
    const end = Math.max(0,Math.abs(z)-2.075);
    const w = .954 + flare*.045 - end*.48;
    const top = (sedan ? .915+.018*z : .835+.053*z) + .075*flare - end*.35;
    const shoulder = top - .075;
    return {arch, low, w, z, top, path:[
      [w-.035,low,z],[w,Math.max(low+.012,shoulder-.145),z],
      [w,shoulder,z],[w-.052,top-.024,z],[w-.17,top,z],
      [.52,top-.018*flare,z],[0,top-.018*flare+.014,z],
    ]};
  });
  for (const s of [-1,1]) {
    const side = ([x,y,z]) => [s*x,y,z];
    const door=doors[s];
    for (let i=1; i<sections.length; i++) {
      const a = sections[i-1], b = sections[i];
      for (let j=0; j<6; j++) {
        if(a.z>=-.86&&b.z<=.87){
          if(j>=4)continue;
          (police?door.trim:door.paint).quad(side(a.path[j]),side(b.path[j]),side(b.path[j+1]),side(a.path[j+1]),
            police?white:j===0?0xcac6d9:0xffffff);
          continue;
        }
        const panel = police && j<3 && a.z>=-.86 && b.z<=.87;
        (panel ? trim : paint).quad(side(a.path[j]),side(b.path[j]),side(b.path[j+1]),side(a.path[j+1]),
          panel ? white : [0xbab6c4,0xf5eff5,0xffffff,0xfaf8ff,0xfffafb,0xffffff][j]);
      }
      const lip = (p,dx,dy) => [s*(p.w-.034+dx),p.low+dy,p.z];
      trim.quad(lip(a,0,0),lip(b,0,0),lip(b,-.22,.01),lip(a,-.22,.01),ink);
      if (a.arch || b.arch) {
        paint.quad(lip(a,.005,0),lip(b,.005,0),lip(b,.016,.018),lip(a,.016,.018));
      }
    }
    for (const end of [sections[0],sections.at(-1)]) {
      const {z,w,top} = end;
      paint.quad([0,.185,z],[s*(w-.035),.185,z],[s*(w-.052),top-.024,z],[0,top+.014,z]);
    }
    trim.box(s*.934,.192,0,.082,.09,1.945,ink);
    paint.box(s*.95,.246,0,.071,.077,1.94);
    trim.bar([s*.963,.32,-.95],[s*.962,.32,.962],.025,.021,graphite);
    door.trim.box(s*.957,.69,.56,.022,.038,.165,ink);
    door.trim.box(s*.97,.697,.56,.008,.012,.139,alloy);
    door.trim.box(s*.909,.51,0,.055,.48,1.68,ink);
    door.trim.box(s*.86,.53,.12,.085,.047,.67,graphite);
    for(const z of [-.86,.87])door.trim.bar([s*.946,.278,z],[s*.958,.712,z],.011,.013,ink);
    if (sedan) {
      door.trim.box(s*.957,police ? .423 : .535,0,.016,.012,1.72,graphite);
    } else {
      door.trim.quad([s*.96,.352,.285],[s*.99,.352,.86],[s*.99,.677,.86],[s*.965,.591,.60],ink);
      for (let i=0; i<4; i++) {
        door.paint.bar([s*.973,.38+i*.064,.33+i*.085],[s*.993,.425+i*.067,.86],.022,.014);
      }
      for(const [y,w,tint] of [[.363,.037,ink],[.413,.015,champagne]]){
        door.trim.bar([s*.959,y,-.86],[s*.965,y,.28],w,.014,tint);
      }
    }
  }
}

function cabin({paint,trim,glass,doors}, sedan) {
  const h = sedan ? 1.395 : 1.155;
  const a = sedan ? -.52 : -.27, b = sedan ? .68 : .49;
  const nose = sedan ? -1.096 : -1.16, tail = sedan ? 1.238 : 1.49;
  const base = sedan ? .899 : .79, back = sedan ? .953 : .911;
  const waist = sedan ? .827 : .847, roof = sedan ? .704 : .663;
  const bottom = s => [s*waist,base,nose], top = s => [s*roof,h,a];
  const aft = s => [s*waist,back,tail], crown = s => [s*roof,h,b];
  glass.quad(bottom(-1),bottom(1),top(1),top(-1),0x302f4b);
  glass.quad(aft(1),aft(-1),crown(-1),crown(1),0x23243a);
  paint.box(0,h+.01,(a+b)/2,roof*2,.05,b-a+.028);
  trim.box(0,.68,-.755,1.66,.19,.29,ink);
  trim.box(0,.752,-.605,1.56,.014,.035,champagne);
  trim.box(0,.36,.02,.22,.27,1.65,graphite);
  trim.box(0,.59,.82,1.72,.54,.13,ink);
  trim.ring(-.49,.78,-.43,.172,.172,.028,ink,24);
  trim.bar([-.63,.78,-.41],[-.27,.78,-.41],.034,.054,graphite);
  trim.bar(bottom(-1),bottom(1),.036,.041,ink);
  trim.bar(top(-1),top(1),.024,.046,ink);
  trim.bar(crown(-1),crown(1),.04,.046,ink);
  for (const s of [-1,1]) {
    const A = bottom(s), B = top(s), C = crown(s), D = aft(s);
    const door=doors[s];
    const split=[s*waist,base+(back-base)*(.74-nose)/(tail-nose),.74];
    const toeA=[s*waist,base+.012,-.86];
    glass.quad(A,B,toeA,A,0x302f4b);
    door.glass.quad(toeA,B,C,split,0x4d4b6c);
    glass.quad(C,D,split,C,0x302f4b);
    trim.box(s*.435,.378,.14,.59,.154,.60,ink);
    trim.box(s*.435,.617,.391,.56,.53,.14,graphite,[.18,0,0]);
    trim.box(s*.435,.927,.46,.318,.181,.13,ink);
    for(let i=-2;i<=2;i++)trim.box(s*.435+i*.08,.627,.313,.012,.35,.018,0x575568,[.18,0,0]);
    for(const dx of [-.24,.24])trim.box(s*.435+dx,.622,.325,.048,.465,.072,0x8b4836,[.18,0,0]);
    trim.bar(A,B,.079,.067,ink);
    paint.bar([A[0]+s*.022,A[1]+.013,nose],[B[0]+s*.019,h+.016,a],.056,.055);
    paint.bar(B,C,.071,.072);
    door.trim.bar(toeA,split,.05,.05,ink);
    door.trim.bar(split,C,.048,.055,ink);
    const toe = [s*(waist+.01),back-.035,tail-(sedan ? .31 : .79)];
    paint.quad(C,D,[s*.924,back-.07,tail],toe);
    paint.bar(C,D,.085,.085);
    paint.bar(C,toe,.053,.053);
    door.trim.bar([s*.845,base+.027,-.71],[s*.993,base+.094,-.79],.035,.042,ink);
    door.paint.box(s*1.006,base+.119,-.79,.154,.083,.112,0xffffff,[0,-s*.21,0]);
    door.glass.box(s*1.016,base+.119,-.73,.124,.06,.014,0x55536a,[0,-s*.21,0]);
  }
  if (!sedan) {
    for (let i=1; i<=9; i++) {
      const t = i/10;
      const y = h+(back-h)*t+.028, z = b+(tail-b)*t;
      const w = (roof+(waist-roof)*t)*2;
      trim.box(0,y,z,w,.029,.089,graphite,[.085,0,0]);
      trim.box(0,y-.012,z+.042,w,.026,.014,ink);
    }
    for (const s of [-1,1]) {
      trim.box(s*.608,1.028,1.97,.061,.239,.158,ink,[.32,0,0]);
      paint.box(s*.873,1.151,2.004,.052,.113,.279);
    }
    paint.box(0,1.157,2.001,1.757,.065,.237,0xffffff,[-.093,0,0]);
    trim.box(0,1.134,2.109,1.72,.025,.025,ink);
  }
}

// Small solid glyphs stay crisp at chase-camera distance without canvas textures.
const letters = {
  S:[7,4,7,1,7], U:[5,5,5,5,7], N:[5,7,7,7,5], 8:[7,5,7,5,7], 6:[7,4,7,5,7],
  P:[7,5,7,4,4], O:[7,5,5,5,7], L:[4,4,4,4,7], I:[7,2,2,2,7],
  C:[7,4,4,4,7], E:[7,4,7,4,7], 1:[2,6,2,2,7], 2:[7,1,7,4,7],
};
function text(b,word,size,y,z,side=0) {
  for (let j=0;j<word.length;j++) {
    letters[word[j]].forEach((row,r) => {
      for (let c=0;c<3;c++) {
        if (!(row & (4>>c))) continue;
        const u = (j*4+c-2*word.length+1)*size;
        b.box(side ? .967*side : u,y+(2-r)*size,side ? z-side*u : z,
          side ? .005 : size*1.02,size*1.02,side ? size*1.02 : .004,0x191931);
      }
    });
  }
}

function fascia({paint,trim,lamps}, sedan, police) {
  const y = sedan ? .687 : .663;
  trim.box(0,y,2.229,1.736,.273,.047,ink);
  trim.box(0,y+.127,2.254,1.695,.012,.01,graphite);
  paint.box(0,.447,2.216,1.774,.157,.117);
  trim.box(0,.295,2.202,1.69,.153,.119,ink);
  trim.box(0,.19,2.188,1.73,.065,.143,graphite);
  trim.box(0,y,2.255,.454,.204,.019,graphite);
  trim.box(0,y,2.266,.413,.176,.006,white);
  trim.box(0,y+.069,2.27,.409,.023,.004,0xff854e);
  text(trim,police ? "P128" : sedan ? "C86" : "SUN86",.018,y-.008,2.272);
  for (let i=-3;i<=3;i++) trim.box(.138*i,.237,2.222,.023,.126,.077,ink,[.25,0,0]);

  const fy = sedan ? .641 : .516;
  trim.box(0,fy,-2.223,1.712,.204,.058,ink);
  paint.box(0,fy-.16,-2.207,1.763,.121,.119);
  trim.box(0,.185,-2.191,1.796,.072,.167,ink);
  trim.box(0,.309,-2.24,.978,.167,.051,ink);
  for (let i=0;i<3;i++) trim.box(0,.263+i*.048,-2.266,.917,.01,.01,graphite);
  for (let i=0;i<(sedan?5:2);i++) trim.box(0,fy-.06+i*.03,-2.255,.768,.012,.012,graphite);
  for (const s of [-1,1]) {
    // Banked jewel lenses with dark separators, brighter cores and amber edges.
    trim.box(s*.542,y,2.253,.592,.186,.019,0x740d25);
    for (let j=0;j<4;j++) {
      const x = s*(.32+.144*j);
      const amber = j===3;
      lamps.box(x,y,2.264,.131,.144,.009,amber ? 0xff5710 : 0xe00023);
      for (let k=-1;k<=1;k++) {
        lamps.box(x,y+k*.043,2.271,.126,.022,.005,amber ? 0xffb13a : 0xff3943);
      }
    }
    lamps.box(s*.284,y-.043,2.272,.059,.039,.004,white);
    trim.box(s*.661,.445,2.273,.232,.038,.004,0x9e1424);
    for (let j=0;j<(sedan ? 1 : 2);j++) {
      const x = s*(.605+j*.123);
      trim.box(x,.291,2.245,.108,.092,.058,alloy);
      trim.box(x,.291,2.274,.088,.071,.002,ink);
    }
    for (let k=0;k<2;k++) {
      const x = s*(.496+k*.178);
      trim.box(x,fy,-2.251,.172,.145,.019,alloy);
      lamps.box(x,fy,-2.263,.149,.115,.011,0xffebbd);
      lamps.box(x,fy,-2.27,.132,.053,.006,0xfffbea);
    }
    lamps.box(s*.802,fy,-2.255,.065,.113,.016,0xff922c);
    trim.box(s*.69,.32,-2.264,.227,.088,.013,ink);
    lamps.box(s*.69,.32,-2.272,.193,.054,.005,0xffb651);
    if (!sedan) {
      for (let i=0;i<5;i++) {
        const z = -1.719+i*.066;
        const hood = .835+.053*z+.057*(1-Math.abs(z-front)/.83)+.009;
        trim.box(s*.355,hood,z,.247,.014,.034,graphite,[-.12,0,0]);
      }
    }
  }
}

function patrol({trim,red,blue,doors}) {
  trim.box(0,1.457,.026,1.267,.053,.258,ink);
  trim.box(0,1.544,.026,1.225,.019,.216,alloy);
  trim.box(0,1.507,.026,.198,.081,.211,white);
  for (const s of [-1,1]) {
    text(doors[s].trim,"POLICE",.032,.565,-.06,s);
    const lens = s<0 ? red : blue;
    lens.box(s*.359,1.51,.026,.516,.097,.223,0xffffff);
    for (const d of [-1,1]) {
      for (let i=0;i<3;i++) {
        lens.box(s*(.19+i*.166),1.51,.026+d*.116,.112,.061,.015,new THREE.Color(3,3,3));
      }
    }
    lens.box(s*.234,.663,-2.264,.189,.069,.019,0xffffff);
    trim.box(s*.307,.414,-2.26,.049,.439,.03,graphite);
  }
}

const cache = new Map();
function model(type) {
  if (cache.has(type)) return cache.get(type);
  const sedan = type!==0, police = type===2;
  const batches = {paint:new Batch(),trim:new Batch(),glass:new Batch(),lamps:new Batch()};
  batches.doors={};
  for(const s of [-1,1])batches.doors[s]={paint:new Batch(),trim:new Batch(),glass:new Batch()};
  hull(batches,sedan,police);
  cabin(batches,sedan);
  fascia(batches,sedan,police);
  if (police) {
    batches.red = new Batch();
    batches.blue = new Batch();
    patrol(batches);
  }
  const mesh = {wheel:buildWheel(sedan),doors:{}};
  for (const [key,batch] of Object.entries(batches))if(key!=='doors')mesh[key]=batch.geometry();
  for(const s of [-1,1]){
    mesh.doors[s]={};
    for(const [key,batch] of Object.entries(batches.doors[s]))
      mesh.doors[s][key]=batch.geometry().translate(-s*.94,0,.86);
  }
  cache.set(type,mesh);
  return mesh;
}

const surface = {side:THREE.DoubleSide,vertexColors:true};
const trimMaterial = new THREE.MeshStandardMaterial({...surface,metalness:.28,roughness:.48});
const lampsMaterial = new THREE.MeshBasicMaterial({...surface,toneMapped:false});

// A reflected sunset horizon also gives the glazing shape without an environment map.
function sunset(shader) {
  shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>",`
    vec3 ray = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
    float rim = pow(1.0 - clamp(dot(normalize(vViewPosition),normal),0.,1.), 3.);
    float skyline = smoothstep(-0.14,0.15,ray.y);
    vec3 sky = mix(vec3(1.,.47,.29), vec3(.21,.22,.51),smoothstep(.05,.65,ray.y));
    outgoingLight += sky * skyline * (.075 + .31*rim);
    outgoingLight += vec3(1.,.81,.59)*pow(max(0.,dot(ray,normalize(vec3(-.7,.25,-.61)))),90.)*.65;
    #include <opaque_fragment>
  `);
}
const glassMaterial = new THREE.MeshStandardMaterial({...surface,roughness:.14,metalness:.41,
  transparent:true,opacity:.48,depthWrite:false,forceSinglePass:true});
glassMaterial.onBeforeCompile = sunset;

function enamel(shader) {
  sunset(shader);
  shader.vertexShader = 'varying vec3 panel;\n'+shader.vertexShader.replace(
    '#include <begin_vertex>', '#include <begin_vertex>\npanel = position;');
  shader.fragmentShader = 'varying vec3 panel;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
    // Panel-space flake fades out before it can sparkle at distance.
    vec3 grain = fract(floor(panel * 165.) * vec3(.1031,.103, .0973));
    grain += dot(grain,grain.yzx + 33.33);
    float glint = fract((grain.x + grain.y) * grain.z);
    float detail = 1. - smoothstep(.004,.022,length(fwidth(panel)));
    outgoingLight += detail * (glint - .45) * (.035 + .09 * rim);
    #ifdef SPORT
      float d = abs(abs(panel.x) - .13);
      float edge = max(.001, fwidth(panel.x)*.55);
      float band = 1. - smoothstep(.079-edge,.079+edge,d);
      float pin = 1. - smoothstep(.009-edge,.009+edge,abs(d-.101));
      float horizontal = smoothstep(.6,.72,panel.y);
      outgoingLight = mix(outgoingLight, vec3(.92,.72,.46) + sky*.13,
        horizontal * (.78*band + .87*pin) * (1.-smoothstep(.08,.16,edge)));
    #endif
    #include <opaque_fragment>
  `);
}

/** Root origin is road level, +Y up, -Z forward. Geometries are shared by type. */
export function makeCar(color,type=0) {
  const root = new THREE.Group();
  const geo = model(type);
  const base = new THREE.Color(type===2 ? 0x1b2034 : color);
  const finish = new THREE.MeshStandardMaterial({...surface,color:base,metalness:.32,roughness:.23});
  if(type===0)finish.defines={...finish.defines,SPORT:1};
  finish.onBeforeCompile = enamel;
  function add(key,material,shadow=true) {
    const mesh = new THREE.Mesh(geo[key],material);
    mesh.name = key;
    mesh.castShadow = mesh.receiveShadow = shadow;
    root.add(mesh);
    return mesh;
  }
  add("paint",finish);
  add("trim",trimMaterial);
  add("glass",glassMaterial);
  add("lamps",lampsMaterial,false);
  const doors={};
  for(const s of [-1,1]){
    const door=doors[s]=new THREE.Group();
    door.position.set(s*.94,0,-.86);
    for(const [key,mat] of [['paint',finish],['trim',trimMaterial],['glass',glassMaterial]]){
      const part=new THREE.Mesh(geo.doors[s][key],mat);
      part.castShadow=key!=='glass';door.add(part);
    }
    root.add(door);
  }
  const wheels = new THREE.InstancedMesh(geo.wheel,trimMaterial,4);
  wheels.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  wheels.castShadow = wheels.receiveShadow = true;
  wheels.boundingSphere = new THREE.Sphere(new THREE.Vector3(0,radius,0),2.04);
  // Avoid the below-ground bounds of rotating tire AABBs.
  wheels.boundingBox = new THREE.Box3(new THREE.Vector3(-1.075,0,-1.73),new THREE.Vector3(1.075,2*radius,1.73));
  root.add(wheels);
  const beacons = type===2 ? ["red","blue"].map(key => {
    const material = new THREE.MeshBasicMaterial({...surface,toneMapped:false});
    add(key,material,false);
    return material;
  }) : null;
  const spin = new THREE.Quaternion(), hub = new THREE.Object3D();
  let angle = 0,lastSpeed=0,roll=0,pitch=0;
  function update(dt,{speed=0,steer=0,hp=100,time=0,doorSide=0,opening=0}={}) {
    for(const s of [-1,1])doors[s].rotation.y=s===doorSide?s*opening*1.18:0;
    const accel=dt?THREE.MathUtils.clamp((speed-lastSpeed)/dt,-20,20):0;
    lastSpeed=speed;
    pitch=THREE.MathUtils.damp(pitch,accel*.0017,7,dt);
    roll=THREE.MathUtils.damp(roll,steer*Math.min(.06,Math.abs(speed)*.004),9,dt);
    for(const part of root.children)if(part!==wheels){
      part.rotation.x=pitch;part.rotation.z=roll;
    }
    angle = (angle-speed*dt/radius)%(Math.PI*2);
    for (let i=0;i<4;i++) {
      const s = i%2 ? 1 : -1;
      hub.position.set(s*.855,radius,i<2 ? front : rear);
      hub.quaternion.setFromAxisAngle(Y,(s<0 ? Math.PI : 0)-(i<2 ? steer*.43 : 0));
      hub.quaternion.multiply(spin.setFromAxisAngle(X,s*angle));
      hub.updateMatrix();
      wheels.setMatrixAt(i,hub.matrix);
    }
    wheels.instanceMatrix.needsUpdate = true;
    const damage = 1-THREE.MathUtils.clamp(hp*.01,0,1);
    finish.color.copy(base).multiplyScalar(1-.57*damage);
    finish.roughness = .23+.45*damage;
    if (beacons) {
      const phase = Math.floor(time*10)%6;
      beacons[0].color.setHex(phase===0 || phase===2 ? 0xff5962 : 0x74051b);
      beacons[1].color.setHex(phase===3 || phase===5 ? 0x469eff : 0x0b185f);
    }
  }
  update(0);
  return {root,update};
}
