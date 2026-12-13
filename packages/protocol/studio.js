// The server and renderer derive the same course from the persistent world clock.
export function obstacle(index, seconds) {
  const lane = Math.floor(index / 3);
  const offset = (index % 3) * 26 + lane * 9;
  const speed = 12 + (index % 3) * 1.8 + lane * 0.7;
  return {
    x: (lane - 1) * 4.8 + Math.sin(seconds * 0.82 + index) * 0.18,
    z: (seconds * speed) % (184 + offset) - 92 - offset,
  };
}

export function stepPlayer(player, room, elapsed, dt) {
  const { target } = player;
  const race = room === 'runner';
  if (target) {
    const dx = target.x - player.x, dz = target.z - player.z;
    const duration = race ? Math.max(Math.abs(dx) / 17, Math.abs(dz) / 23) : Math.hypot(dx, dz) / 9;
    const amount = duration > dt ? dt / duration : 1;
    player.x += dx * amount;
    player.z += dz * amount;
    if (amount === 1) player.target = null;
  }
  if (!race) return;
  for (let i = 0; i < 9; i++) {
    const obj = obstacle(i, elapsed);
    if (Math.hypot(player.x - obj.x, player.z - obj.z) < 2.07) return 'reset';
  }
  if (player.z <= -82) return 'finish';
}
