export const HZ = 30;
export const CAP = 128;
export const rocks = Array.from({ length: 36 }, (_, i) => {
  const angle = i * 2.4,
    d = 14 + i * 0.86;
  return [Math.cos(angle) * d, Math.sin(angle) * d, 1 + (i % 4) * 0.5];
});

// The courier and resource growth run on world time, including while asleep.
export function courier(seconds) {
  return [Math.cos(seconds / 6) * 9, Math.sin(seconds / 6) * 9];
}

export class Arena {
  constructor(module, saved, now = Date.now()) {
    this.sim = new WebAssembly.Instance(module).exports;
    rocks.forEach(([x, z, r], i) => this.sim.spawn(10000 + i, x, z, r));
    this.state = saved ?? { epoch: now, harvested: 0, ready: Array(24).fill(now) };
    this.state.deliveries ??= 0;
    this.state.nextDelivery ??= this.state.epoch + 60000;
    this.state.active ??= true;
    this.advance(now);
    this.players = new Map();
    this.frame = 0;
    this.next = 0;
  }

  // Same deadline on an alarm or on reconnect, including delayed alarm retries.
  advance(now) {
    const s = this.state;
    if (!s.active || now < s.nextDelivery) return;
    const due = 1 + Math.floor((now - s.nextDelivery) / 60000);
    s.deliveries += due;
    s.nextDelivery += due * 60000;
  }

  setActive(active, now) {
    this.advance(now);
    if (active && !this.state.active) this.state.nextDelivery = now + 60000;
    this.state.active = active;
  }

  join(socket, account = false, { identity, kind = 'human', label } = {}) {
    if (this.players.size >= CAP) return false;
    do {
      this.next = (this.next % 9999) + 1;
    } while (this.players.has(this.next));
    const id = this.next,
      angle = id * 2.4,
      d = 2 + (id % 6);
    const x = Math.sin(angle) * d,
      z = Math.cos(angle) * d;
    this.sim.spawn(id, x, z, 0.55);
    this.rosterChanged = true;
    this.players.set(id, { id, x, z, socket, account, kind, label, identity: identity || id, at: 0, seq: 0 });
    socket.send(JSON.stringify({ type: 'welcome', id, hz: HZ, rocks }));
    return id;
  }

  leave(id) {
    this.rosterChanged = true;
    if (this.players.delete(id)) this.sim.remove(id);
  }

  input(id, data, now = Date.now()) {
    const p = this.players.get(id);
    if (!p || typeof data !== 'string' || data.length > 192 || now - p.at < 32) return;
    p.at = now;
    let m;
    try {
      m = JSON.parse(data);
    } catch {
      return;
    }
    if (
      m?.type !== 'move' ||
      !Number.isSafeInteger(m.seq) ||
      m.seq <= p.seq ||
      ![m.x, m.z].every((v) => Number.isFinite(v) && Math.abs(v) <= 47)
    )
      return;
    Object.assign(p, { x: m.x, z: m.z, seq: m.seq });
  }

  gemsAt(now) {
    const { epoch, ready } = this.state;
    const gems = [];
    for (let i = 0; i < ready.length; i++) {
      if (ready[i] > now) continue;
      const a = i * 2.4 + Math.floor((ready[i] - epoch) / 1000),
        r = 4 + (i % 4) * 2;
      gems.push([i, Math.sin(a) * r, Math.cos(a) * r]);
    }
    return gems;
  }

  presence() {
    const humans = new Set(), agents = new Set();
    for (const { kind, identity } of this.players.values()) {
      (kind === 'agent' ? agents : humans).add(identity);
    }
    return { players: this.players.size, humans: humans.size, agents: agents.size };
  }

  // Spectators sample the central meadow without joining or advancing physics.
  preview(now = Date.now()) {
    const seconds = (now - this.state.epoch) / 1000;
    const players = [];
    for (const id of this.players.keys()) {
      const x = this.sim.coord(id, 0), z = this.sim.coord(id, 1);
      if (Math.abs(x) < 20 && Math.abs(z) < 16) players.push([id, +x.toFixed(2), +z.toFixed(2)]);
    }
    return { seconds, players, count: this.players.size, presence: this.presence(),
      active: this.state.active, gems: this.gemsAt(now) };
  }

  step(now = Date.now()) {
    const speed = (this.release?.manifest.speed ?? 100) / 100;
    for (const p of this.players.values()) {
      this.sim.steer(p.id, p.x, p.z);
      if (speed !== 1) this.sim.scale_speed(p.id,speed);
    }
    this.sim.tick();
    if (++this.frame % 3) return;
    this.advance(now);
    const grid = new Map(),
      key = (x, z) => Math.floor(x / 24) * 32 + Math.floor(z / 24);
    const { epoch, ready } = this.state;
    const seconds = (now - epoch) / 1000;
    const gems = this.gemsAt(now);
    for (const p of this.players.values()) {
      const x = this.sim.coord(p.id, 0),
        z = this.sim.coord(p.id, 1);
      for (const [i, gx, gz] of gems)
        if (ready[i] <= now && (x - gx) ** 2 + (z - gz) ** 2 < 1.4) {
          ready[i] = now + 30000;
          this.state.harvested++;
          p.onHarvest?.(i);
        }
      p.cell = key(x, z);
      if (!grid.has(p.cell)) grid.set(p.cell, []);
      grid.get(p.cell).push([p.id, +x.toFixed(3), +z.toFixed(3), p.account, p.kind, p.label]);
    }
    // Serialize once per occupied cell. A client never receives the entire distant scene.
    const frames = new Map();
    const roster = this.rosterChanged || this.frame % (HZ * 5) === 0
      ? Array.from(this.players.values(), ({ id, label, kind }) => ({ id, label, kind })) : undefined;
    this.rosterChanged = false;
    for (const { socket, cell } of this.players.values()) {
      if (socket.readyState !== 1 || socket.bufferedAmount > 65536) continue;
      if (!frames.has(cell)) {
        const players = [];
        for (const x of [-32, 0, 32])
          for (const z of [-1, 0, 1]) players.push(...(grid.get(cell + x + z) ?? []));
        frames.set(
          cell,
          JSON.stringify({
            type: 'frame',
            release: this.release,
            roster,
            frame: this.frame,
            seconds,
            players,
            count: this.players.size,
            courier: this.state.active ? courier(seconds) : null,
            deliveries: this.state.deliveries,
            harvested: this.state.harvested,
            gems: gems.filter(([i]) => ready[i] <= now),
          }),
        );
      }
      try {
        socket.send(frames.get(cell));
      } catch {
        /* close event handles cleanup */
      }
    }
  }
}
