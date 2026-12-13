import * as T from 'three';
import { liveScenery } from '../src/release.js';

export function render(move, { canvas = document.querySelector('canvas'), watching = false } = {}) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(43, 1, 0.1, 180);
  scene.background = new T.Color(0x9de3ec);
  const scenery = liveScenery(scene);
  scene.fog = new T.Fog(0xade9e4, 36, 75);
  const ambient = new T.HemisphereLight(0xfffadc, 0x92bacb, 2);
  scene.add(ambient);
  const originalLight = ambient.color.clone();
  let sky = 'original';
  const daylight = { original: 1, dawn: .88, twilight: .66, midnight: .34, ice: .96 };
  const sun = new T.DirectionalLight(0xfff4ce, 2.1);
  sun.position.set(-10, 16, 7);
  scene.add(sun);
  const mats = new Map();
  const box = new T.BoxGeometry(),
    sphere = new T.DodecahedronGeometry(0.6),
    disc = new T.CylinderGeometry(0.5, 0.5, 1, 28);
  const cone = new T.ConeGeometry(0.5, 1, 7),
    crystal = new T.OctahedronGeometry(0.5);
  function shape(parent, geo, color, x, y, z, w, h, d = w) {
    if (!mats.has(color)) mats.set(color, new T.MeshStandardMaterial({ color, flatShading: true }));
    const mesh = new T.Mesh(geo, mats.get(color));
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    parent.add(mesh);
    return mesh;
  }
  function resize() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, watching ? 1.25 : 1.75));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    if (!watching) camera.fov = Math.min(68,43 / Math.min(1,camera.aspect + 0.18));
    camera.updateProjectionMatrix();
  }
  // Resizing clears WebGL's drawing buffer. Do it just before painting.
  let needsResize = true;
  new ResizeObserver(() => { needsResize = true; }).observe(canvas);
  shape(scene, box, 0x399999, 0, -1.1, 0, 160, 1);
  shape(scene, box, 0x78b967, 0, -1, 0, 96, 2);
  const seed = (i) => Math.abs(Math.sin(i * 234.21) * 4321) % 1;
  const grass = new T.InstancedMesh(cone, new T.MeshStandardMaterial({ color: 0x9dce61 }), 4000);
  const temp = new T.Object3D();
  for (let i = 0; i < 4000; i++) {
    temp.position.set(seed(i) * 94 - 47, 0.08, seed(i + 5000) * 94 - 47);
    temp.scale.set(0.13, 0.15 + seed(i + 9000) * 0.32, 0.13);
    temp.rotation.z = seed(i) - 0.5;
    temp.updateMatrix();
    grass.setMatrixAt(i, temp.matrix);
  }
  scene.add(grass);
  for (let i = 0; i < 55; i++) {
    const a = i * 2.4,
      r = 54 + seed(i) * 8;
    shape(
      scene,
      cone,
      0x50807f,
      Math.cos(a) * r,
      -1,
      Math.sin(a) * r,
      10 + seed(i) * 15,
      10 + seed(i + 9) * 22,
    );
  }
  for (let i = 0; i < 3; i++) {
    const ring = shape(
      scene,
      new T.RingGeometry(8.86 + i * 0.16, 8.94 + i * 0.16, 96),
      0xb5d579,
      0,
      0.01,
      0,
      1,
      1,
    );
    ring.rotation.x = -Math.PI / 2;
  }
  function forest(rocks) {
    rocks.forEach(([x, z, r], i) => {
      shape(scene, disc, 0x538e5b, x + 0.35, 0.01, z, r * 2.5, 0.02, r * 2);
      if (i % 3 === 0) return shape(scene, sphere, 0x819997, x, r * 0.42, z, r * 2, r * 1.6);
      shape(scene, disc, 0x714524, x, r * 0.7, z, r * 0.52, r * 1.4);
      for (let j = 0; j < 3; j++)
        shape(
          scene,
          cone,
          [0x126452, 0x20875d, 0x3eab6e][j],
          x,
          (1.4 + 0.69 * j) * r,
          z,
          r * (2.3 - j * 0.42),
          r * 1.9,
        );
    });
  }
  const actors = new Map(),
    gems = new Map();
  let me,
    initialized = false;
  const marker = shape(scene, new T.RingGeometry(0.65, 0.76, 32), 0xffffff, 0, 0.04, 0, 1, 1);
  marker.rotation.x = -Math.PI / 2;
  marker.visible = false;
  function player(id, x, z, account, kind, name) {
    const group = new T.Group(),
      label = document.createElement('span');
    if (!watching) document.querySelector('#labels').append(label);
    const self = id === me,
      bot = id === 0;
    label.textContent = bot
      ? 'Courier · NPC'
      : kind === 'agent' ? 'AI · ' + name
      : (self ? 'You' : name ? '@' + name : 'P' + id) + (account ? ' · Human' : ' · Guest');
    label.style.color = self ? 'var(--mint)' : bot || kind === 'agent' ? 'var(--gold)' : 'white';
    const color = self ? 0x00e2b8 : bot ? 0xffae25 : kind === 'agent' ? 0xff6729 : 0x686cfc;
    shape(group, disc, 0x4d8453, 0, 0.03, 0, 1.24, 0.01);
    shape(group, box, color, 0, 0.88, 0, 0.78, 0.74, 0.65);
    shape(group, box, 0xfff7df, 0, 1.57, 0, 0.95, 0.72, 0.85);
    shape(group, box, 0x183548, 0, 1.58, 0.43, 0.78, 0.4, 0.08);
    for (const sign of [-1, 1]) {
      shape(group, box, color, sign * 0.19, 1.6, 0.48, 0.105, 0.14, 0.04);
      shape(group, box, 0x21384b, sign * 0.22, 0.28, 0, 0.33, 0.46, 0.45);
      shape(group, box, 0xfff6d9, sign * 0.5, 0.9, 0, 0.21, 0.55, 0.36);
    }
    if (self) {
      const halo = shape(group, new T.RingGeometry(0.79, 0.88, 32), color, 0, 0.045, 0, 1, 1);
      halo.rotation.x = -Math.PI / 2;
    }
    scene.add(group);
    group.position.set(x, 0, z);
    return { group, label, target: new T.Vector3(x, 0, z) };
  }
  const keys = new Set();
  if (!watching) window.addEventListener('keydown', (e) => {
    if (!document.querySelector('dialog[open]')) keys.add(e.code);
  });
  if (!watching) window.addEventListener('keyup', (e) => keys.delete(e.code));
  if (!watching) window.addEventListener('blur', () => keys.clear());
  const clamp = (v) => Math.max(-47, Math.min(47, v));
  const ray = new T.Raycaster(),
    ground = new T.Plane(new T.Vector3(0, 1, 0), 0);
  if (!watching) canvas.onpointerdown = (e) => {
    ray.setFromCamera(
      new T.Vector2((e.offsetX / canvas.clientWidth) * 2 - 1, 1 - (e.offsetY / canvas.clientHeight) * 2),
      camera,
    );
    const hit = ray.ray.intersectPlane(ground, new T.Vector3());
    if (hit) {
      marker.position.set(clamp(hit.x), 0.05, clamp(hit.z));
      marker.visible = true;
      move(marker.position.x, marker.position.z);
    }
  };
  let last = 0,
    lastInput = 0;
  const focus = new T.Vector3(),
    projected = new T.Vector3();
  function draw(t) {
    if (!watching && document.body.classList.contains('custom-game')) {
      keys.clear();
      return;
    }
    if (needsResize) {
      resize();
      needsResize = false;
    }
    scenery.tick();
    const blend = 1 - Math.exp(-Math.max(0, t - last) / (watching ? 260 : 65));
    last = t;
    // The overhead camera rarely sees the sky. Carry its light onto the terrain.
    const light = daylight[sky] ?? 1;
    ambient.intensity = T.MathUtils.lerp(ambient.intensity, 1 + light, blend * .24);
    sun.intensity = T.MathUtils.lerp(sun.intensity, 2.1 * light, blend * .24);
    ambient.color.lerp(sky === 'original' ? originalLight : scene.background, blend * .24);
    for (const { group, target } of actors.values()) group.position.lerp(target, blend);
    const p = actors.get(me);
    if (p) {
      focus.copy(p.group.position);
      if (marker.position.distanceTo(focus) < 0.35) marker.visible = false;
      const dx = Number(keys.has('KeyD')) - Number(keys.has('KeyA')),
        dz = Number(keys.has('KeyS')) - Number(keys.has('KeyW'));
      if ((dx || dz) && t - lastInput > 75) {
        lastInput = t;
        move(clamp(p.target.x + dx * 2), clamp(p.target.z + dz * 2));
      }
    }
    if (watching) {
      const angle = document.documentElement.classList.contains('full-motion') ? Math.sin(t / 11000) * 0.35 : 0;
      camera.position.set(18 * Math.sin(angle), 14, 18 * Math.cos(angle));
    } else camera.position.copy(focus).add(new T.Vector3(0, 15, 17));
    camera.lookAt(focus);
    camera.updateMatrixWorld();
    if (!watching) for (const { group, label } of actors.values()) {
      projected.copy(group.position);
      projected.y += 2.7;
      projected.project(camera);
      label.hidden = projected.z > 1 || projected.z < 0 || Math.abs(projected.x) > 1;
      if (label.hidden) continue;
      const inset = label.offsetWidth / 2 + 4;
      label.style.transform =
        'translate(-50%,-50%) translate(' +
        Math.max(inset,Math.min(canvas.clientWidth-inset,((projected.x + 1) * canvas.clientWidth) / 2)) +
        'px,' +
        ((1 - projected.y) * canvas.clientHeight) / 2 +
        'px)';
    }
    for (const gem of gems.values()) {
      gem.rotation.y = t / 600;
      gem.position.y = 0.78 + 0.12 * Math.sin(t / 320 + gem.position.x);
    }
    renderer.render(scene, camera);
  }
  if (!watching) renderer.setAnimationLoop(draw);
  function update(msg, id) {
    scenery.apply(msg.release);
    if (msg.release) sky = msg.release.manifest.sky;
    me = id;
    if (msg.type === 'welcome') {
      if (!initialized) forest(msg.rocks);
      initialized = true;
      for (const { group, label } of actors.values()) {
        scene.remove(group);
        label.remove();
      }
      actors.clear();
      return;
    }
    const seen = new Set();
    for (const [id, x, z, account, kind, name] of msg.courier ? [...msg.players, [0, ...msg.courier]] : msg.players) {
      seen.add(id);
      if (!actors.has(id)) actors.set(id, player(id, x, z, account, kind, name));
      actors.get(id).target.set(x, 0, z);
    }
    for (const [id, { group, label }] of actors)
      if (!seen.has(id)) {
        scene.remove(group);
        label.remove();
        actors.delete(id);
      }
    for (const gem of gems.values()) gem.visible = false;
    for (const [i, x, z] of msg.gems) {
      if (!gems.has(i)) gems.set(i, shape(scene, crystal, 0xffb309, x, 1, z, 0.66, 1));
      const gem = gems.get(i);
      gem.visible = true;
      gem.position.set(x, 1, z);
    }
  }
  update.draw = draw;
  return update;
}
