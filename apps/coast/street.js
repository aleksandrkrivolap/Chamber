import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { SIZE, rand } from "./shared.js";

const TAU = Math.PI * 2;
const V = THREE.Vector3;
const up = new V(0, 1, 0);
const color = hex => new THREE.Color(hex);

// Keep the paint and aggregate in one mip chain so markings wear into the road.
function surface(w, h, pixels, paint) {
  const canvas = document.createElement("canvas");
  canvas.width = w * pixels;
  canvas.height = h * pixels;
  const c = canvas.getContext("2d");
  c.scale(pixels, pixels);
  let seed = 734 + h;
  const random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  paint(c, random);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

function grain(c, random, amount, wear = false) {
  const { width, height } = c.canvas;
  const img = c.getImageData(0, 0, width, height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    let a = (random() + random() - 1) * amount;
    if (wear && d[i] > 140) a -= random() ** 9 * 120;
    for (let k = 0; k < 3; k++) d[i + k] += a;
  }
  c.putImageData(img, 0, 0);
}

function line(c, ink, width, ...points) {
  c.strokeStyle = ink;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
  c.stroke();
}

function shade(c, x, z, rx, rz, ink) {
  c.save();
  c.translate(x, z);
  c.scale(rx, rz);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, ink);
  g.addColorStop(1, "transparent");
  c.fillStyle = g;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
}

function cover(c, x, y) {
  shade(c, x, y, .69, .69, "#191527c0");
  for (const [r, ink] of [[.43, "#282636"], [.395, "#90847d"], [.37, "#252431"], [.34, "#58555a"]]) {
    c.fillStyle = ink;
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fill();
  }
  for (let i = -3; i <= 3; i++) {
    const dy = i * .08, dx = Math.sqrt(.085 - dy * dy);
    line(c, "#272631", .04, x - dx, y + dy, x + dx, y + dy);
  }
}

function asphalt(junction) {
  const h = junction ? 20 : SIZE - 20;
  return surface(20, h, 36, (c, r) => {
    c.fillStyle = "#56535d";
    c.fillRect(0, 0, 20, h);
    for (let i = 0; i < h * 9; i++)
      shade(c, r() * 20, r() * h, .4 + r() * 3, .4 + r() * 4,
        r() < .5 ? "#bfa6a319" : "#231e311e");
    for (let i = 0; i < h * .55; i++) {
      let x = r() * 20, y = r() * h;
      const dx = (r() - .5) * .38;
      for (let k = 0; k < 18; k++) {
        const a = x + dx + (r() - .5) * .25, b = y + r() * .19;
        line(c, "#2e283590", .016 + r() * .035, x, y, a, b);
        x = a; y = b;
      }
    }
    const white = "#e3dcd0";
    c.translate(10, h / 2);
    for (let side = 0; side < (junction ? 4 : 2); side++) {
      c.save();
      c.rotate(side * (junction ? Math.PI / 2 : Math.PI));
      for (const x of [1.47, 3.13, 5.45, 7.07]) {
        for (let i = 0; i < 28; i++) {
          const a = x + (r() - .5) * .75;
          line(c, "#1e1c2b09", .16, a, -h / 2, a + r() * .15, h / 2);
        }
      }
      if (junction) {
        for (let k = 0; k < 38; k++) {
          c.beginPath();
          c.arc(10, 10, (k < 19 ? 3.6 : 12.4) + (r() - .5) * 2.3, Math.PI, 1.5 * Math.PI);
          c.strokeStyle = "#2119290d";
          c.lineWidth = .17;
          c.stroke();
        }
        for (let z = 6; z < 10; z += 1.6)
          line(c, "#e7dad395", .11, 4.6, z, 4.6, z + .65);
      } else {
        c.fillStyle = "#edb64c";
        c.fillRect(.085, -25.7, .14, 51.4);
        for (let z = -24; z <= 24; z += 4) {
          c.fillStyle = "#865634";
          c.fillRect(.23, z, .1, .15);
          c.fillStyle = "#ffdc79";
          c.fillRect(.23, z, .1, .08);
        }
        c.fillStyle = white;
        for (let z = -24; z < 25; z += 8) c.fillRect(4.53, z - 1.55, .14, 3.1);
        c.fillRect(7.97, -24, .12, 48);
        for (let z = -21; z <= 21; z += 7) c.fillRect(8, z, 1.85, .09);
        for (let i = 0; i < 16; i++) c.fillRect(-9.5 + i * 1.2, 26.4, .64, 3);
        c.fillRect(.03, 25.3, 9.76, .42);
        c.fillRect(2.12, 16, .34, 3.4);
        c.beginPath();
        c.moveTo(2.29, 14);
        c.lineTo(3.07, 16.6);
        c.lineTo(1.51, 16.6);
        c.fill();
        line(c, white, .34, 6.24, 19.4, 6.24, 16, 7, 16);
        c.beginPath();
        c.moveTo(7.75, 16); c.lineTo(6.83, 15.18); c.lineTo(6.83, 16.82); c.fill();
        c.fillStyle = "#9e939377";
        c.fillRect(9.55, -30, .45, 60);
        for (let k = 0; k < 14; k++)
          line(c, "#16142a18", .05, 9.98 - k * .03, -30, 9.98 - k * .03, 30);
        for (const z of [-23, 16]) {
          c.fillStyle = "#34313b"; c.fillRect(9.54, z, .45, 1);
          for (let n = 0; n < 11; n++)
            line(c, "#766e70", .04, 9.56, z + n * .09, 9.98, z + n * .09);
        }
      }
      c.restore();
    }
    cover(c, 3.8, junction ? 3.1 : -6.4);
    cover(c, -5, junction ? -4.4 : 10.5);
    grain(c, r, 49, true);
  });
}

function paving(corner) {
  const h = corner ? 5 : 10;
  return surface(5, h, 80, (c, r) => {
    c.fillStyle = "#80747a"; c.fillRect(0, 0, 5, h);
    for (let x = 0; x < 2; x++) for (let z = 0; z < h / 2.5; z++) {
      c.fillStyle = r() > .5 ? "#d2beb0" : "#cab6ab";
      c.fillRect(x * 2.5 + .015, z * 2.5 + .015, 2.47, 2.47);
      line(c, "#eedbcb", .022, x * 2.5 + .03, z * 2.5 + .04, x * 2.5 + 2.47, z * 2.5 + .04);
    }
    for (let i = 0; i < 240; i++) shade(c, r() * 5, r() * h, .34, .46, "#6f52561c");
    for (let k = 0; k <= Number(corner); k++) {
      if (k) c.transform(0, 1, 1, 0, 0, 0);
      for (let z = 0; z < h; z += 1.25) {
        c.fillStyle = corner ? "#cf6b5a" : "#e7d8c8"; c.fillRect(0, z, .27, 1.22);
      }
      if (corner) {
        c.fillStyle = "#dc9a59"; c.fillRect(.32, .64, .66, 2.84);
        for (let i = 0; i < 6; i++) for (let j = 0; j < 27; j++) {
          c.fillStyle = "#a96143"; c.fillRect(.36 + .1 * i, .7 + .1 * j, .055, .055);
        }
      }
    }
    grain(c, r, 32);
  });
}

function feather() {
  return surface(512, 1024, 1, (c, r) => {
    for (const s of [-1, 1]) {
      for (let j = 0; j < 68; j++) {
        const t = j / 68, y = 957 - t * 904;
        const x = 256 + s * (172 + r() * 77) * Math.sin(.15 + t * 2.99) ** .54;
        const tip = y - (90 + 108 * r()) * Math.min(1, 1.6 * (1 - t)) - 29;
        const mid = 256 + (x - 256) * .72;
        const lum = 53 + r() * 41;
        c.fillStyle = 'hsl(64, 32%, ' + lum + '%)';
        c.beginPath();
        c.moveTo(256 - s * 3, y + 10);
        c.quadraticCurveTo(mid, y - 26, x, tip);
        c.quadraticCurveTo(mid, y - 60 - r() * 22, 256 - s * 3, y - 12);
        c.fill();
        c.strokeStyle = "#fff8b358"; c.lineWidth = 2;
        c.beginPath(); c.moveTo(256, y);
        c.quadraticCurveTo(mid, y - 51, x, tip); c.stroke();
      }
    }
    line(c, "#f7db92", 9, 256, 1024, 256, 13);
    line(c, "#a59956", 3, 259, 1024, 259, 13);
  });
}

function palm(far, variant) {
  const root = t => new V((.5 + variant * .44) * Math.sin(t * 2.1), t * 10.8, t * t * .45);
  const p = [], uv = [], tint = [], indices = [], bend = [];
  function vertex(v, u, t, col, flex) {
    p.push(v.x, v.y, v.z); uv.push(u, t);
    tint.push(col.r, col.g, col.b); bend.push(flex);
  }
  function join(i, width) {
    indices.push(i, i + width, i + 1, i + 1, i + width, i + width + 1);
  }
  function finish() {
    const g = new THREE.BufferGeometry();
    for (const [key, data, n] of [["position", p, 3], ["uv", uv, 2], ["color", tint, 3], ["flex", bend, 1]]) {
      g.setAttribute(key, new THREE.Float32BufferAttribute(data, n));
      data.length = 0;
    }
    g.setIndex(indices.slice()); indices.length = 0;
    g.computeVertexNormals();
    return g;
  }
  const rings = far ? 8 : 39, sides = far ? 6 : 10;
  for (let j = 0; j <= rings; j++) {
    const t = j / rings;
    const scar = !far && j % 3 === 0;
    const radius = .245 - t * .094 + .19 * (1 - t) ** 24 + .12 * t ** 16 + (scar ? .018 : 0);
    const base = color(t > .95 ? 0x645039 : t > .87 ? 0x949049 : scar ? 0x816050 : 0xb69a82);
    for (let i = 0; i < sides; i++) {
      const a = TAU * i / sides;
      const v = root(t).add(new V(radius * Math.cos(a), .02 * Math.sin(a * 3 + j), radius * Math.sin(a)));
      vertex(v, 0, 0, base.clone().multiplyScalar((.67 + .52 * rand(i, j)) * Math.min(1, t * 7 + .46)), 0);
      if (j < rings) {
        const n = j * sides + i, next = j * sides + (i + 1) % sides;
        indices.push(n, n + sides, next, next, n + sides, next + sides);
      }
    }
  }
  const trunk = finish();
  const steps = far ? 5 : 10, across = far ? 2 : 4;
  // Fibonacci phyllotaxis, hanging older skirts through upright new growth.
  for (let j = 0; j < (far ? 18 : 24); j++) {
    const f = j / (far ? 17 : 23), noise = s => rand(j, variant, s);
    const a = 2.4 * j + noise(3) * .36;
    const dir = new V(Math.cos(a), 0, Math.sin(a));
    const side = new V(-dir.z, 0, dir.x);
    const reach = (2.8 + Math.sin(f * Math.PI) * 2 - 2 * f ** 6) * (.84 + noise(1) * .33);
    const lift = -3.65 + 7.6 * f + noise(2) - .5;
    const hue = color(f < .1 ? 0xa78546 : 0x34634b).lerp(color(0xb8ce56), f * .86);
    const twist = noise(4) - .5;
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const center = root(1).addScaledVector(dir, reach * t * (1.32 - .32 * t))
        .addScaledVector(side, twist * t * t)
        .addScaledVector(up, lift * t + (6.4 - f * 3) * t * (1 - t) + .5 * f - .34);
      for (let b = 0; b <= across; b++) {
        const s = b * 2 / across - 1;
        const width = .73 + noise(6) * .28;
        const v = center.clone().addScaledVector(side, width * s)
          .addScaledVector(up, s * twist * t - .45 * Math.abs(s) ** 1.6);
        const col = hue.clone().multiplyScalar((.59 + .68 * t) * (.8 + .47 * noise(9)));
        if (b < across && k < steps) join(p.length / 3, across + 1);
        vertex(v, b / across, t, col, t * t);
      }
    }
  }
  return [trunk, finish()];
}

function leaves(clock) {
  const mat = new THREE.MeshLambertMaterial({
    map: feather(), vertexColors: true, alphaTest: .34, side: THREE.DoubleSide,
  });
  mat.onBeforeCompile = shader => {
    shader.uniforms.streetTime = clock;
    shader.vertexShader = "uniform float streetTime; attribute float flex;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", `
      #include <begin_vertex>
      float phase = dot(instanceMatrix[3].xz, vec2(.41,.17)) + streetTime * 1.38;
      float gust = sin(phase + position.x * .46) + .38 * sin(phase * 2.3 + position.z);
      transformed += flex * vec3(.28 * gust, .19 * sin(phase + position.z), .13 * gust);
    `);
    shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>",
      "totalEmissiveRadiance += diffuseColor.rgb * vec3(.32,.29,.19);");
  };
  return mat;
}

// Bake each fixture into a single indexed geometry before instancing it.
function fixture(build) {
  const parts = [];
  function add(g, ink) {
    const c = color(ink), values = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < values.length; i += 3) c.toArray(values, i);
    g.setAttribute("color", new THREE.BufferAttribute(values, 3));
    parts.push(g);
  }
  build(
    (x,y,z,w,h,d,ink) => add(new THREE.BoxGeometry(w,h,d).translate(x,y,z), ink),
    (a,b,r,ink,top = r) => {
      const v = new V(...a), delta = new V(...b).sub(v);
      const g = new THREE.CylinderGeometry(top, r, delta.length(), 8);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, delta.normalize()));
      add(g.translate(...v.lerp(new V(...b), .5).toArray()), ink);
    }
  );
  const result = mergeGeometries(parts);
  parts.forEach(g => g.dispose());
  return result;
}

const steel = 0x667076, iron = 0x393549, cream = 0xffecd8;
function lamp(box, pole) {
  pole([0,0,0],[0,7.1,0],.12,steel,.071);
  pole([0,0,0],[0,.68,0],.24,iron,.15);
  pole([0,6.5,0],[-1.38,7.64,0],.055,steel);
  pole([0,7,0],[-1.38,7.64,0],.077,steel);
  pole([-1.38,7.64,0],[-2.6,7.7,0],.075,steel);
  box(-2.92,7.68,0,1,.17,.46,iron);
  box(-2.92,7.57,0,.87,.09,.38,cream);
}

function signal(box, pole) {
  pole([0,0,0],[0,6.45,0],.16,steel,.095);
  pole([0,0,0],[0,.66,0],.26,iron,.19);
  pole([0,6,0],[-9.85,6,0],.112,steel,.06);
  pole([0,5,0],[-3,6,0],.06,steel);
  box(0,2.45,.2,.52,.56,.3,iron);
  box(0,2.45,.37,.21,.23,.04,0xf17855);
  box(-1.6,6.39,0,2.66,.56,.09,0x286e65);
  for (const x of [-5.05,-9.1]) {
    box(x,5.38,0,.59,1.38,.3,0xf3a236);
    box(x,5.38,.16,.47,1.27,.07,0x282536);
    for (const y of [4.98,5.38,5.78]) {
      pole([x,y,.19],[x,y,.25],.166,iron);
      box(x,y+.16,.29,.36,.048,.29,iron);
    }
  }
}

function amenities(box, pole) {
  pole([0,.1,0],[0,.89,0],.34,0x366263);
  for (const y of [.17,.85,.97]) pole([0,y,0],[0,y+.06,0],.365,iron);
  pole([0,.91,0],[0,.97,0],.26,iron);
  pole([0,.1,2],[0,2.75,2],.043,steel);
  box(0,2.35,2,.49,.68,.06,cream);
  box(0,2.43,2,.42,.44,.065,0x4179a0);
  box(0,2.09,2,.32,.056,.07,0xcd6646);
  pole([0,.1,12],[0,.84,12],.14,0xd64d38);
  pole([-.24,.58,12],[.24,.58,12],.09,0xb44433);
  for (const y of [.14,.76]) pole([0,y,12],[0,y+.08,12],.18,0xf78743);
  pole([0,.84,12],[0,.96,12],.14,0xe76034,.06);
}

export function createStreet(scene) {
  const group = new THREE.Group();
  group.name = "Sundown streets";
  scene.add(group);
  const batches = [], dummy = new THREE.Object3D(), clock = { value: 0 };
  function batch(g, mat, capacity, receive = false, cast = false) {
    const mesh = new THREE.InstancedMesh(g, mat, capacity);
    mesh.count = 0;
    mesh.receiveShadow = receive;
    mesh.castShadow = cast;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    batches.push(mesh);
    group.add(mesh);
    return (x,y,z,yaw = 0,scale = 1,height = scale) => {
      dummy.position.set(x,y,z);
      dummy.rotation.y = yaw;
      dummy.scale.set(scale,height,scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(mesh.count++, dummy.matrix);
    };
  }
  function ground(w,d,map,count) {
    const g = new THREE.PlaneGeometry(w,d).rotateX(-Math.PI/2);
    return batch(g, new THREE.MeshLambertMaterial({ map }),count,true);
  }
  const intersection = ground(20,20,asphalt(true),81);
  const street = ground(20,SIZE-20,asphalt(false),162);
  const slab = paving(false);
  slab.wrapT = THREE.RepeatWrapping; slab.repeat.y = 5;
  const walk = ground(5,50,slab,324);
  const corner = ground(5,5,paving(true),324);
  const curbMat = new THREE.MeshLambertMaterial({color:0xc2aaa1});
  const curb = batch(new THREE.BoxGeometry(5,.14,50),curbMat,324);
  const end = batch(new THREE.BoxGeometry(5,.14,5),curbMat,324);
  const solid = new THREE.MeshLambertMaterial({ vertexColors:true });
  const glow = new THREE.MeshBasicMaterial({ vertexColors:true, toneMapped:false });
  const lights = batch(fixture(lamp),solid,324);
  const lamps = batch(fixture(box => box(-2.92,7.51,0,.84,.04,.36,0xffe4ac)),glow,324);
  const signals = batch(fixture(signal),solid,324);
  const farSignals = batch(fixture(box => {
    box(0,3.2,0,.25,6.4,.25,steel);
    box(-4.9,6,0,9.8,.19,.19,steel);
    for (const x of [-5.05,-9.1]) box(x,5.38,0,.59,1.38,.3,iron);
  }),solid,324);
  const farLights = batch(fixture(box => {
    box(0,3.75,0,.17,7.5,.17,steel);
    box(-1.6,7.57,0,3.4,.16,.24,steel);
  }),solid,324);
  const lenses = [0xff3526,0x39ffc1].map((ink,i) => batch(fixture((box,pole) => {
    const y = i ? 4.98 : 5.78;
    for (const x of [-5.05,-9.1]) pole([x,y,.25],[x,y,.27],.127,ink);
  }),glow,324));
  const props = batch(fixture(amenities),solid,324);
  const signs = ["Coral Ave","Sunset Dr"].map(name => {
    const map = surface(5,1,96,c => {
      c.fillStyle = "#196559"; c.fillRect(0,0,5,1);
      c.strokeStyle = "#fffadc"; c.lineWidth = .04; c.strokeRect(.05,.05,4.9,.9);
      c.font = "bold 0.67px sans-serif"; c.textAlign = "center";
      c.fillStyle = "#fffadc"; c.fillText(name,2.5,.74,4.6);
    });
    return batch(new THREE.PlaneGeometry(2.64,.54).translate(-1.6,6.39,.048),
      new THREE.MeshBasicMaterial({map}),324);
  });
  const fronds = leaves(clock);
  const trees = [0,1,2,3].map(n => {
    const [stem,crown] = palm(n === 3,n === 3 ? 1 : n);
    return [batch(stem,solid,972,false,n !== 3),batch(crown,fronds,972,false,n !== 3)];
  });
  const pit = batch(fixture((box,pole) => {
    box(0,0,0,1.55,.035,1.55,0x675555);
    box(0,.02,0,1.36,.03,1.36,0x40363a);
    for (let i = 0; i < 7; i++)
      box(0,.04,i*.19-.57,1.28,.025,.073,0x584d4c);
  }),solid,972);
  const contact = batch(new THREE.PlaneGeometry(4,4).rotateX(-Math.PI/2),
    new THREE.MeshBasicMaterial({
      map: surface(4,4,32,c => shade(c,2,2,2,2,"#25172ce0")),
      transparent: true, depthWrite: false,
    }),972);

  let lastX, lastZ;
  function update(x,z,time) {
    clock.value = time;
    const cx = Math.round(x/20)*20, cz = Math.round(z/20)*20;
    if (cx === lastX && cz === lastZ) return;
    lastX = cx; lastZ = cz;
    for (const mesh of batches) mesh.count = 0;
    const ix = Math.round(cx/SIZE), iz = Math.round(cz/SIZE);
    for (let i = ix-4; i <= ix+4; i++) for (let j = iz-4; j <= iz+4; j++) {
      const X = i*SIZE, Z = j*SIZE;
      const distance = Math.hypot(X-cx,Z-cz);
      if (distance > 314) continue;
      if (distance < 258) intersection(X,0,Z);
      for (let k = 0; k < 4; k++) {
        const yaw = k*Math.PI/2, a = Math.round(Math.cos(yaw)), b = Math.round(Math.sin(yaw));
        const px = (u,v) => X+a*u+b*v, pz = (u,v) => Z-b*u+a*v;
        if (k < 2 && Math.hypot(px(0,40)-cx,pz(0,40)-cz) < 280)
          street(px(0,40),0,pz(0,40),yaw);
        if (distance < 260) {
          const u = px(12.5,12.5), v = pz(12.5,12.5);
          end(u,.069,v,yaw); corner(u,.14,v,yaw);
          const sx = px(11.4,-11.4), sz = pz(11.4,-11.4);
          if (distance < 115) {
            signals(sx,0,sz,yaw);
            lenses[(i+j+k+1)&1](sx,0,sz,yaw);
            signs[k%2](sx,0,sz,yaw);
          } else farSignals(sx,0,sz,yaw);
        }
        const d = Math.hypot(px(12,40)-cx,pz(12,40)-cz);
        if (d > 268) continue;
        curb(px(12.5,40),.069,pz(12.5,40),yaw);
        walk(px(12.5,40),.14,pz(12.5,40),yaw);
        const lampPost = d < 115 ? lights : farLights;
        lampPost(px(10.85,30),0,pz(10.85,30),yaw);
        lamps(px(10.85,30),0,pz(10.85,30),yaw);
        if (d < 98) props(px(11,45),0,pz(11,45),yaw);
        for (const t of [20,40,60]) {
          const tx = px(11.2,t), tz = pz(11.2,t);
          const dist = Math.hypot(tx-cx,tz-cz);
          if (dist > 246) continue;
          const variant = dist < 61 ? Math.floor(rand(i,j,k*80+t)*3) : 3;
          const scale = .86 + rand(i,j,k*80+t+2)*.33;
          const height = .79 + rand(i,j,k*80+t+3)*.51;
          const rotation = TAU*rand(i,j,k*80+t+4);
          for (const place of trees[variant]) place(tx,.14,tz,rotation,scale,height);
          if (dist < 105) {
            pit(tx,.14,tz,yaw);
            contact(tx,.145,tz,yaw);
          }
        }
      }
    }
    for (const mesh of batches) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.boundingSphere = null;
    }
  }
  update.dispose = () => {
    group.removeFromParent();
    for (const mesh of batches) { mesh.dispose(); mesh.geometry.dispose(); }
    for (const mat of new Set(batches.map(mesh => mesh.material))) {
      mat.map?.dispose(); mat.dispose();
    }
  };
  update(0,0,0);
  return update;
}
