import * as T from 'three';

export function liveScenery(scene, preview = false) {
  let version = -1, started, from, target, prior;
  let current = new T.Group();
  const sky = {dawn:0xffa376,midnight:0x111632,twilight:0x934166,ice:0x8ce5ff};
  let base, fog;
  function remove(group) {
    if (!group) return;
    group.removeFromParent();
    group.traverse(part=>{part.geometry?.dispose();part.material?.dispose();});
  }
  function apply(release) {
    if (!release || release.version <= version) return;
    version = release.version;
    const m = release.manifest;
    base ??= scene.background.clone();
    fog ??= scene.fog?.color.clone();
    started = performance.now();
    from = scene.background.clone();
    target = sky[m.sky] ? new T.Color(sky[m.sky]) : base;
    remove(prior);
    prior = current;
    current = new T.Group();
    scene.add(current);
    for (let i=0; i<m.count; i++) {
      const angle = i*2.4 + Math.PI, r = 7 + i%5*4, height = 3 + i%4;
      const add = (geo,x,y) => {
        const part = new T.Mesh(geo,new T.MeshStandardMaterial({color:m.color,flatShading:true}));
        part.position.set(Math.sin(angle)*r+x,y,Math.cos(angle)*r);
        current.add(part);
      };
      if (m.landmark === 'arch') {
        for (const x of [-1,1]) add(new T.BoxGeometry(.35,height,.35),x,height/2);
        add(new T.BoxGeometry(2.35,.4,.35),0,height);
      } else if (m.landmark === 'pine') add(new T.ConeGeometry(1.4,height,7),0,height/2);
      else if (m.landmark === 'tower') add(new T.BoxGeometry(1.5,height,1.5),0,height/2);
      else {add(new T.OctahedronGeometry(1),0,height/2);current.children.at(-1).scale.y=height/2;}
    }
    if (!preview) document.body.dataset.version = String(version);
  }
  function tick() {
    if (!prior) return;
    const t = Math.min((performance.now()-started)/650,1);
    const f = t*t*(3-2*t);
    scene.background.lerpColors(from,target,f);
    if (scene.fog) scene.fog.color.lerp(target===base?fog:target,f);
    current.scale.setScalar(f);
    prior.scale.setScalar(1-f);
    if (t===1) { remove(prior); prior = null; }
  }
  return {apply,tick};
}
