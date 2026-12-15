import * as THREE from "three";
import { SIZE, lots, rand } from "./shared.js";

const names = [
  "SUNLACE", "PALM TIDE", "ROSEWAVE", "SKY REEF",
  "CORAL RAY", "MOON KEY", "SEA VELVET", "DAYSTAR",
  "BAY GLOW", "SUNDRIFT", "PINK CAPE", "BLUE HOUR",
];
// Stucco, glazed tile, secondary trim, neon.
const finishes = [
  [0xffead9, 0xe48186, 0x974e69, 0xff3974],
  [0xe7f6ea, 0x60c6be, 0x287d91, 0x32fff3],
  [0xffdfbc, 0xf6a65c, 0xb45350, 0xffab37],
  [0xfbe1ec, 0xd390bf, 0x814f85, 0xff58bd],
  [0xfdf4e0, 0x87b8db, 0x49678f, 0x5ceaff],
  [0xffc4b5, 0xfff0ce, 0xbc5962, 0xff584c],
];
const white = 0xfff6e4, metal = 0x48405b;
const plain = [1920, 1280, 64, 64];
const sign = n => [n % 4 * 512, Math.floor(n / 4) * 128, 512, 128];
const blade = n => [128 * n, 512, 128, 512];
const windowTile = n => [256 * n, 1024, 256, 256];
const shade = n => [256 * n, 1280, 256, 128];
const distant = n => [512 * n, 1536, 512, 512];

function makeAtlas() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 2048;
  const c = canvas.getContext("2d");
  function rect(x, y, w, h, color) {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  }
  function tile([x, y, w, h], draw) {
    c.save();
    c.translate(x, y);
    c.beginPath();
    c.rect(0, 0, w, h);
    c.clip();
    draw(w, h);
    c.restore();
  }
  rect(0, 0, 2048, 2048, "#fff");
  names.forEach((name, n) => {
    const glow = "#" + new THREE.Color(finishes[n % 6][3]).getHexString();
    for (const vertical of [false, true]) {
      tile(vertical ? blade(n) : sign(n), (w, h) => {
        rect(0, 0, w, h, "#36243e");
        c.shadowColor = glow;
        c.shadowBlur = 13;
        c.strokeStyle = glow;
        c.lineWidth = 4;
        c.strokeRect(9, 9, w - 18, h - 18);
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.font = vertical ? "bold 82px sans-serif" : n % 3 === 0
          ? "italic 900 86px sans-serif" : "bold 80px sans-serif";
        const letters = vertical ? name.replace(" ", "").split("") : [name];
        c.lineJoin = "round";
        c.lineWidth = 5;
        c.fillStyle = "#fff6de";
        letters.forEach((letter, i) => {
          const y = 20 + (i + 0.5) * (h - 40) / letters.length + 3;
          c.strokeText(letter, w / 2, y, w - 52);
          c.strokeText(letter, w / 2, y, w - 52);
          c.fillText(letter, w / 2, y, w - 52);
        });
      });
    }
  });
  for (let n = 0; n < 8; n++) {
    tile(windowTile(n), () => {
      const sky = c.createLinearGradient(0, 0, 50, 260);
      const colors = [
        ["#295674", "#82bdc8", "#efbeb4", "#594e72"],
        ["#584869", "#ca92ac", "#ffd29d", "#615175"],
        ["#263e63", "#587f9a", "#a5c5ca", "#363455"],
        ["#88445b", "#ffad74", "#ffdc96", "#ab5e53"],
      ][n % 4];
      colors.forEach((v, k) => sky.addColorStop([0, .47, .72, 1][k], v));
      rect(0, 0, 256, 256, sky);
      for (let k = 0; k < 12; k++) {
        rect(k * 23, 200 - rand(n, k, 41) * 55, 23, 110, "#2f23444a");
      }
      c.save();
      c.transform(1, 0, -.48, 1, 0, 0);
      rect(145, 0, 39, 256, "#ffecee20");
      rect(189, 0, 9, 256, "#fff4ec24");
      c.restore();
      if (n >= 4) {
        for (let k = 0; k < 256; k += 5) {
          if (k < 44 || k > 195) rect(k, 0, 4, 256, "#ffebde61");
        }
        rect(0, 0, 256, 32, "#f9d8c673");
      }
      rect(0, 0, 256, 16, "#32294360");
      for (const x of [0, 126, 252]) {
        rect(x, 0, 5, 256, "#372f4a");
        rect(x + 4, 0, 1, 256, "#efd2b5");
      }
      for (const y of [0, 55, 251]) rect(0, y, 256, 5, "#443851");
    });
    if (n < 6) tile(shade(n), () => {
      for (let x = 0; x < 256; x += 64) {
        rect(x, 0, 32, 128, "#" + finishes[n][2].toString(16));
      }
    });
  }
  for (let n = 0; n < 4; n++) tile(distant(n), () => {
    const tower = n > 1, step = tower ? 32 : 64;
    for (let y = 0; y < 512; y += step) {
      for (let x = 0; x < 512; x += 64) {
        const [u, v] = windowTile(Math.floor(rand(x, y, n + 51) * 8));
        c.drawImage(canvas, u, v, 256, 256, x + (tower ? 1 : 8), y + 3,
          tower ? 62 : 48, step * (tower ? .86 : .66));
      }
      rect(0, y, 512, 4, "#5739566b");
    }
  });
  const map = new THREE.CanvasTexture(canvas);
  map.flipY = false;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function cityMaterial() {
  const mat = new THREE.MeshLambertMaterial({ map: makeAtlas(), vertexColors: true });
  // Opaque geometry: pack a surface selector into vertex alpha so luminous
  // tubing, reflective curtain walls and shadowed masonry share a single draw.
  mat.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
      if (vColor.a < 0.25) {
        outgoingLight = diffuseColor.rgb * 1.65;
      } else if (vColor.a < 0.75) {
        vec3 eye = normalize(vViewPosition);
        vec3 reflected = inverseTransformDirection(reflect(-eye, normal), viewMatrix);
        float rim = pow(1.0 - clamp(dot(eye, normal), 0.0, 1.0), 3.0);
        vec3 sunset = mix(vec3(1.0, .49, .32), vec3(.29, .53, .74),
                          smoothstep(.02, .58, reflected.y));
        outgoingLight = mix(outgoingLight, diffuseColor.rgb, .67)
                      + sunset * (.055 + .27 * rim);
      }
      #include <opaque_fragment>
    `);
  };
  return mat;
}

function blockGeometry(i, j, near) {
  const positions = [], normals = [], colors = [], uvs = [], indices = [];
  const color = new THREE.Color();
  // A face starts at bottom left and runs along U then V. Tint the lower
  // edge independently for contact shadows and reflected color at street level.
  function face(x, y, z, ux, uy, uz, vx, vy, vz, nx, ny, nz,
                tint, tile = plain, surface = 1, low = 1, high = 1) {
    const base = positions.length / 3;
    positions.push(x,y,z, x+ux,y+uy,z+uz, x+ux+vx,y+uy+vy,z+uz+vz, x+vx,y+vy,z+vz);
    indices.push(base, base+1, base+2, base, base+2, base+3);
    color.setHex(tint);
    for (let v = 0; v < 4; v++) {
      normals.push(nx, ny, nz);
      const k = v < 2 ? low : high;
      colors.push(color.r * k, color.g * k, color.b * k, surface);
    }
    const [a,b,w,h] = tile;
    const l = (a+3)/2048, r = (a+w-3)/2048, t = (b+3)/2048, f = (b+h-3)/2048;
    uvs.push(l,f, r,f, r,t, l,t);
  }

  for (const [k, lot] of lots(i, j).entries()) {
    const {x,z,w,d,h,side} = lot;
    const pick = s => rand(i, j, 100 + 17*k + s);
    const hero = j === -1 && (i === 0 || i === -1) && side === (i === 0 ? -1 : 1);
    const name = hero ? ((i === 0 ? 0 : 1) + 2*k) % names.length
      : Math.floor(pick(1) * names.length);
    const palette = name % 6;
    const [stucco, tile, trim, neon] = finishes[palette];
    const tower = h > 27, glass = tower && pick(2) < .63;
    const balcony = !glass && pick(3) < .65;
    const inset = Math.min(1.55, w * .14, d * .14);
    const width = w - 2*inset, depth = d - 2*inset;
    const lobby = Math.min(4.35, h * .43);
    const cap = Math.min(2.3, .2*h);
    const levels = Math.max(1, Math.round((h - lobby - cap)/3.23));
    const pitch = (h - lobby - cap)/levels;
    const roof = h - cap;

    function slab(y, height, a, b, tint, surface = 1, cx = x, cz = z) {
      const left = cx-a/2, right = cx+a/2, back = cz-b/2, front = cz+b/2;
      face(left,y,front, a,0,0, 0,height,0, 0,0,1, tint,plain,surface,.76);
      face(right,y,back, -a,0,0, 0,height,0, 0,0,-1, tint,plain,surface,.76);
      face(right,y,front, 0,0,-b, 0,height,0, 1,0,0, tint,plain,surface,.76);
      face(left,y,back, 0,0,b, 0,height,0, -1,0,0, tint,plain,surface,.76);
      face(left,y+height,front, a,0,0, 0,0,-b, 0,1,0, tint,plain,surface);
      if (near) face(left,y,back, a,0,0, 0,0,b, 0,-1,0, tint,plain,surface,.68,.68);
    }
    slab(h-.13, .25, width+.42, depth+.42, white);
    slab(h+.12, tower ? 2.8 : 1.3, width*.53, depth*.47, stucco);
    if (near) {
      slab(h+(tower ? 2.92 : 1.42), .17, width*.56, depth*.5, trim);
      for (let a = -1; a <= 1; a++) {
        const cx = x + width*.16*a, cz = z + depth*.35;
        slab(h+.12, .8, width*.12, depth*.13, metal, 1, cx, cz);
        slab(h+.92, .1, width*.13, depth*.14, white, 1, cx, cz);
      }
      if (tower) {
        slab(h+3.09, 3.6, .12, .12, metal);
        slab(h+6.69, .25, .17, .17, 0xff2f47, 0);
      }
      slab(roof-.08, .22, width+.6, depth+.6, tile);
      slab(h-.34, .09, width+.44, depth+.44, neon, 0);
      slab(lobby-.21, .27, width+.8, depth+.8, white);
    }

    for (const [nx,nz] of [[side,0],[0,1],[0,-1],[-side,0]]) {
      const front = nx === side, rear = nx === -side;
      const span = nx ? depth : width;
      const radius = (nx ? width : depth)/2;
      const ox = x + nx*radius, oz = z + nz*radius;
      // u runs to the viewer's right, p projects out toward the street.
      function panel(u,y,p,a,b,tint,tex,mode,low,high) {
        face(ox+nz*(u-a/2)+nx*p,y,oz-nx*(u-a/2)+nz*p,
          nz*a,0,-nx*a, 0,b,0, nx,0,nz, tint,tex,mode,low,high);
      }
      function ledge(u,y,p,a,b,tint,mode = 1, start = 0) {
        const m = (start+p)/2;
        slab(y,b,nx ? p-start : a,nx ? a : p-start,tint,mode,
          ox+nz*u+nx*m,oz-nx*u+nz*m);
      }
      if (!near || rear) {
        panel(0,0,0,span,h,stucco,distant((tower ? 2 : 0) + name%2),1,.46,1.16);
        continue;
      }
      panel(0,0,0,span,h,glass ? metal : stucco,plain,1,.55,1.1);
      const bays = Math.max(2, Math.round(span/(glass ? 4.5 : 3.65)));
      const step = span/bays;
      for (let b = 0; b < bays; b++) {
        const u = (b+.5)*step - span/2;
        const door = front && b === Math.floor(bays/2);
        panel(u,.19,.035,step-.22,lobby-.47,white,windowTile(door ? 3 : 2),.5,.57,.91);
        ledge(u-step/2+.1,.16,.22,.24,lobby-.38,stucco);
        if (door) {
          for (const s of [-1,1]) ledge(u+s*.13,1,.16,.045,.75,white,1,.035);
        }
        for (let level = 0; level < levels; level++) {
          const y = lobby + level*pitch;
          const light = rand(i*97+k*11+b,j*53+level,43+nz);
          const pane = light < .13 ? 3 : light < .32 ? 2 : light < .56 ? 1 : 0;
          const a = step * (glass ? .992 : balcony ? .82 : .71);
          const base = y + pitch * (glass ? .04 : balcony ? .105 : .245);
          const height = pitch * (glass ? .9 : balcony ? .77 : .61);
          const gain = .6 + .46*(level+1)/levels;
          panel(u,base,.045,a,height,white,windowTile(pane+(glass ? 0 : 4)),.5,gain,gain*.88);
          if (!glass && !balcony) {
            panel(u,base-.12,.06,a+.16,.14,tile);
            panel(u,base+height,.06,a,.085,trim);
          }
        }
      }

      for (let l = 0; l < levels; l++) {
        const y = lobby + l*pitch;
        if (balcony) {
          const a = span-.33;
          ledge(0,y+.045,1.13,a,.17,white);
          panel(0,y+.22,1.04,a,.77,0x79a5b9,plain,.5,.48,1);
          ledge(0,y+.99,1.11,a,.065,white,1,.99);
          for (let b = 0; b <= bays; b++) {
            panel((b/bays-.5)*a,y+.21,1.052,.055,.78,metal);
          }
          for (const s of [-1,1]) ledge(s*(a/2-.06),y+.21,1.065,.12,.8,stucco);
        } else {
          ledge(0,y+.055,.2,span,.12,glass ? white : tile);
        }
      }
      // Projecting lobby canopy and alternating canvas shop shades.
      if (front || glass) {
        ledge(0,lobby-.67,inset-.04,span,.29,trim);
        panel(0,lobby-.57,inset-.015,span-.06,.085,neon,plain,0);
        for (const s of [-1,1]) ledge(s*(span/2-.32),.1,inset*.8,.24,lobby-.77,white,1,inset*.8-.24);
      } else {
        for (let b = 0; b < bays; b++) {
          const a = step-.16, u = step*(b+.5)-span/2, y = lobby-1.15;
          face(ox+nz*(u-a/2)+nx*inset,y,oz-nx*(u-a/2)+nz*inset,
            nz*a,0,-nx*a, -nx*inset,.78,-nz*inset, nx*.5,.86,nz*.5, white,shade(palette));
          panel(u,y-.23,inset,a,.23,white,shade(palette),1,.62,.78);
        }
      }
      const signed = front || (nz && (hero || pick(5) > .46));
      if (signed) {
        const a = Math.min(span*.84,cap*4.25);
        ledge(0,roof+.17,.33,a+.16,cap-.38,trim);
        panel(0,roof+.22,.35,a,cap-.48,white,sign(name),0);
        if (hero || pick(7) < .38) {
          const rise = tower ? .89 : .46;
          for (let q = 0; q < 3; q++) {
            const length = a*(1.04-q*.26);
            ledge(0,h+.12+q*rise,.26,length,rise,tile,1,-.78);
            panel(0,h+.18+q*rise,.28,length-.14,.074,neon,plain,0);
          }
        }
        for (const s of [-1,1]) {
          const length = (span-a)*.41;
          const u = s*(a/2+length/2+.23);
          for (let q = -1; q <= 1; q++) {
            ledge(u,roof+cap*(.48+q*.105),.19,length,.09,tile);
          }
        }
      } else {
        for (let q = 0; q < 3; q++) panel(0,roof+cap*(.3+q*.16),.04,span*.82,.1,tile);
      }
      if (front && (hero || pick(6) > .5)) {
        const a = Math.min(2.12, span*.21, (h-lobby)*.25);
        const u = -side*(span/2-a*.6);
        const y = h - a*3.65;
        ledge(u,y-.18,1.24,a+.33,a*4+.36,stucco);
        ledge(u,y,1.36,a,a*4,trim,1,1.24);
        panel(u,y,1.38,a,a*4,white,blade(name),0);
        for (let q = -1; q <= 1; q++) {
          ledge(u+q*a*.29,y+a*4,1.21,.16,q ? .67 : 1.22,tile);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals,3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors,4));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs,2));
  geometry.setIndex(indices);
  return geometry;
}

export function createCity(scene) {
  const material = cityMaterial();
  const blocks = new Map();
  let lastX, lastZ;
  return function update(x,z) {
    const cx = Math.round(x/SIZE), cz = Math.round(z/SIZE);
    if (cx === lastX && cz === lastZ) return;
    lastX = cx;
    lastZ = cz;
    const keep = new Set();
    for (let i = cx-4; i < cx+4; i++) {
      for (let j = cz-4; j < cz+4; j++) {
        const near = Math.abs(i+.5-cx) < 1 && Math.abs(j+.5-cz) < 1;
        const key = `${i}:${j}:${near}`;
        keep.add(key);
        if (blocks.has(key)) continue;
        const mesh = new THREE.Mesh(blockGeometry(i,j,near),material);
        mesh.name = "City " + key;
        mesh.castShadow = mesh.receiveShadow = near;
        scene.add(mesh);
        blocks.set(key,mesh);
      }
    }
    for (const [key,mesh] of blocks) {
      if (keep.has(key)) continue;
      scene.remove(mesh);
      mesh.geometry.dispose();
      blocks.delete(key);
    }
  };
}
