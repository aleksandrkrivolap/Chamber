const canvas = document.querySelector('canvas'),
  ctx = canvas.getContext('2d');
const gates = [
  [-7, 5],
  [-7, -5],
  [0, -8],
  [7, -5],
  [7, 5],
  [0, 8],
];
let x = 0,
  z = 0,
  tx = 0,
  tz = 0,
  next = 0,
  start = 0,
  finish = 0,
  last = 0;
const scale = () => Math.min(innerWidth, innerHeight) / 23;
canvas.onpointerdown = (e) => {
  if (finish) {
    x = z = next = start = finish = 0;
  }
  start ||= performance.now();
  tx = (e.clientX - innerWidth / 2) / scale();
  tz = (e.clientY - innerHeight / 2) / scale();
};
function draw(now) {
  const d = Math.hypot(tx - x, tz - z),
    k = Math.min(1, ((now - last) * 0.008) / (d || 1));
  if (!finish) {
    x += (tx - x) * k;
    z += (tz - z) * k;
  }
  last = now;
  if (!finish && Math.hypot(x - gates[next][0], z - gates[next][1]) < 1.25 && ++next === gates.length)
    finish = now;
  canvas.width = innerWidth;
  canvas.height = innerHeight;
  ctx.translate(innerWidth / 2, innerHeight / 2);
  ctx.scale(scale(), scale());
  ctx.textAlign = 'center';
  ctx.font = 'bold .85px system-ui';
  ctx.fillStyle = 'white';
  ctx.fillText(
    'GATE RUSH   /   ' + (start ? ((finish || now) - start).toFixed(0) + ' ms' : 'SOLO'),
    0,
    -10,
  );
  gates.forEach(([a, b], i) => {
    ctx.strokeStyle = i === next ? '#fb663a' : i < next ? '#57ffd9' : '#394756';
    ctx.lineWidth = 0.18;
    ctx.beginPath();
    ctx.arc(a, b, 1.25, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillText(i + 1, a, b + 0.3);
  });
  ctx.fillStyle = '#57ffd9';
  ctx.beginPath();
  ctx.arc(x, z, 0.5, 0, Math.PI * 2);
  ctx.fill();
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);
