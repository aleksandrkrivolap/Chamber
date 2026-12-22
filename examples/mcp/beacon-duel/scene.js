const beacons = [[-10, -8], [10, -8], [0, 0], [-10, 8], [10, 8]];

// A tie leaves the beacon neutral, independent of the order of player rows.
export function owners(players) {
  return beacons.map(([x, z]) => {
    let nearest = Infinity;
    let owner = null;
    for (const [id, px, pz] of players) {
      const distance = (x - px) ** 2 + (z - pz) ** 2;
      if (distance < nearest) {
        nearest = distance;
        owner = id;
      } else if (distance === nearest) {
        owner = null;
      }
    }
    return owner;
  });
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
    ctx.fillStyle = '#121b22';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(unit * 2, 0, 0, unit * 2, width, height);
    ctx.fillStyle = '#233442';
    ctx.fillRect(-16, -16, 32, 32);
    const color = (id) => id === null ? '#8b9caa' : id === self ? '#52fada' : '#ff9264';
    const claims = owners(frame.players);
    beacons.forEach(([x, z], i) => {
      ctx.fillStyle = color(claims[i]);
      ctx.fillRect(x - 1.5, z - 1.5, 3, 3);
      ctx.fillStyle = '#233442';
      ctx.fillRect(x - 1, z - 1, 2, 2);
    });
    for (const [id, x, z] of frame.players) {
      ctx.beginPath();
      ctx.arc(x, z, 0.8, 0, 2 * Math.PI);
      ctx.fillStyle = color(id);
      ctx.fill();
    }
    ctx.font = 'bold 1.6px system-ui';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    const held = claims.filter((id) => id === self).length;
    ctx.fillText(watching ? 'BEACON DUEL' : 'YOU  ' + held + ' / ' + beacons.length, 0, -12.5);
  };
}
