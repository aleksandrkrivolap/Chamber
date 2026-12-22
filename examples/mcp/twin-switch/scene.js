const pads = [[-8, -5], [8, 5]];
const radius = 3;

export function switches(players) {
  return pads.map(([x, z]) =>
    players.some(([, px, pz]) => Math.hypot(x - px, z - pz) <= radius),
  );
}

export function render(move, { canvas, watching }) {
  const ctx = canvas.getContext('2d');
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', (event) => {
    if (watching) return;
    const { left, top, width, height } = canvas.getBoundingClientRect();
    const unit = Math.min(width, height) / 36;
    const x = (event.clientX - left - width / 2) / unit;
    const z = (event.clientY - top - height / 2) / unit;
    if (Math.max(Math.abs(x), Math.abs(z)) <= 16) move(x, z);
  });

  function disc(x, z, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, z, r, 0, 2 * Math.PI);
    ctx.fill();
  }

  return (frame, self) => {
    if (frame.type !== 'frame') return;
    const { width, height } = canvas.getBoundingClientRect();
    const unit = Math.min(width, height) / 36;
    if (!unit) return;
    if (canvas.width !== Math.round(width * 2) || canvas.height !== Math.round(height * 2)) {
      canvas.width = Math.round(width * 2);
      canvas.height = Math.round(height * 2);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#111c28';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(unit * 2, 0, 0, unit * 2, width, height);
    const active = switches(frame.players);
    const open = active.every(Boolean);
    ctx.fillStyle = '#253447';
    ctx.fillRect(-16, -16, 32, 32);
    ctx.fillStyle = open ? '#7bf7bf' : '#ff9766';
    ctx.fillRect(-1, -10, 2, open ? 3 : 20);
    if (open) ctx.fillRect(-1, 7, 2, 3);
    ctx.font = 'bold 1.6px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(open ? 'OPEN' : 'LOCKED', 0, -12);
    pads.forEach(([x, z], i) => {
      disc(x, z, radius, active[i] ? '#7bf7bf' : '#94a6c4');
      disc(x, z, radius - 0.35, active[i] ? '#256356' : '#344963');
    });
    for (const [id, x, z] of frame.players) {
      disc(x, z, 1, id === self ? '#fff' : '#ffd154');
    }
  };
}
