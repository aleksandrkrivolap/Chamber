import { PulseMatch } from './pulse.js';
import { RelayMatch } from './relay.js';
import { OrbitMatch } from './orbit.js';
import { GateRace } from './race.js';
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
    if(this.match instanceof OrbitMatch && (!account || kind!=='human' || this.players.size>=24))return false;
    if(this.match instanceof RelayMatch && (!account || kind!=='human' || this.players.size>=6))return false;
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
    if(this.match instanceof PulseMatch)this.match.prepare(this.players.get(id));
    this.race?.park(id);
    socket.send(JSON.stringify({ type: 'welcome', id, hz: HZ, rocks }));
    return id;
  }

  leave(id) {
    this.race?.remove(id);
    this.match?.remove(id);
    this.rosterChanged = true;
    const key=this.players.get(id)?.identity;
    if (this.players.delete(id)) this.sim.remove(id);
    if(this.game && !Array.from(this.players.values()).some(p=>p.identity===key)){
      this.game.online.delete(key);
      this.game.nextCheck.delete(key);
    }
  }

  set game(game){
    this.match?.dispose?.();
    this.rulesEngine=game;
    this.race=game?.spec.race ? new GateRace(this) : null;
    this.match=game?.spec.mode==='orbit' && this.sim.space ? new OrbitMatch(this) :
      game?.spec.mode==='pulse' ? new PulseMatch(this) :
      game?.spec.mode==='relay' && this.sim.grove ? new RelayMatch(this) : null;
    if(this.match instanceof PulseMatch)for(const p of this.players.values())this.match.prepare(p);
  }
  get game(){return this.rulesEngine}
  get waiting(){return this.match instanceof PulseMatch ? this.match.waiting : undefined}
  get count(){return this.players.size-(this.waiting?.size??0)}

  // Only the host selects the physics implementation. Keep the same sockets and IDs.
  switchSimulation(sim) {
    const previous=this.sim;
    for(const p of this.players.values()){
      sim.spawn(p.id,previous.coord(p.id,0),previous.coord(p.id,1),.55);
      p.x=sim.coord(p.id,0);
      p.z=sim.coord(p.id,1);
    }
    this.sim=sim;
    previous.dispose?.();
  }

  input(id, data, now = Date.now()) {
    const p = this.players.get(id);
    if (!p || typeof data !== 'string' || data.length > 192) return;
    let m;
    try {
      m = JSON.parse(data);
    } catch {
      return;
    }
    if(this.match instanceof OrbitMatch){
      const clock=typeof m?.name==='string'&&m.name.startsWith('fly_')?'flightAt':'actionAt';
      if(m?.type!=='action'||!p.account||p.kind!=='human'||m.version!==this.release.version||
          !Number.isSafeInteger(m.seq)||m.seq<=p.seq||now-(p[clock]??-100)<18)return;
      p.seq=m.seq;
      p[clock]=now;
      this.match.input(id,m.name,now);
      return;
    }
    if(this.match instanceof PulseMatch && m?.type==='action' &&
        (m.name==='pulse_ready'||m.name==='pulse_armory'||m.name==='pulse_alive')){
      if(!p.account||p.kind!=='human'||!Number.isSafeInteger(m.seq)||m.seq<=p.seq||m.version!==this.release.version)return;
      p.seq=m.seq;
      if(m.name==='pulse_alive'&&!this.match.manual)return;
      this.match.loaded(id,now,m.name==='pulse_armory',m.name==='pulse_alive');
      return;
    }
    if(this.waiting?.has(id))return;
    if(this.match?.down(id) && !(this.match instanceof RelayMatch && m?.type==='action' &&
        typeof m.name==='string' && /^role_[012]$/.test(m.name)))return;
    if(m?.type==='action'){
      if(!this.game || !p.account || p.kind!=='human' || !Number.isSafeInteger(m.seq) ||
         m.seq<=p.seq || m.version!==this.release.version)return;

      if(this.match instanceof PulseMatch && this.match.input(id,m.name,now)){
        p.seq=m.seq;
        return;
      }
      if(now-(p.actionAt??0)<100)return;
      p.seq=m.seq;
      p.actionAt=now;
      if(this.race){
        if(m.name==='ready')this.race.ready(id,now);
        return;
      }
      if(this.match instanceof RelayMatch){
        this.match.cast(id,m.name,now);
        return;
      }
      if(this.match && typeof m.name==='string' && /^pulse(_\d{1,4})?$/.test(m.name)){
        this.match.fire(id,Number(m.name.split('_')[1]),now);
        return;
      }
      this.game.action(p.identity,m.name,this.sim.coord(id,0),this.sim.coord(id,1),now);
      return;
    }
    if(this.sim.grove && m?.type==='run'){
      if(!Number.isSafeInteger(m.seq)||m.seq<=p.seq||![m.x,m.z].every(v=>Number.isFinite(v)&&Math.abs(v)<=1)
          || typeof m.fast!=='boolean'||typeof m.jump!=='boolean'
          || (m.thrust!==undefined && typeof m.thrust!=='boolean'))return;
      p.seq=m.seq;
      m.thrust??=false;
      if(m.x||m.z||m.jump||m.thrust)this.match?.ready(id,now);
      this.sim.run(id,m);
      return;
    }
    if (now-p.at<32) return;
    p.at = now;
    if (
      m?.type !== 'move' ||
      !Number.isSafeInteger(m.seq) ||
      m.seq <= p.seq ||
      ![m.x, m.z].every((v) => Number.isFinite(v) && Math.abs(v) <= 47)
    )
      return;
    if(this.race && (this.race.phase!=='racing'||!this.race.racers.has(id)||
      Math.abs(m.x)>10 || Math.abs(m.z)>10))return;
    Object.assign(p, { x: m.x, z: m.z, seq: m.seq });
    this.match?.ready(id,now);
    if(this.sim.grove)this.sim.move(id,m.x,m.z);
  }

  gemsAt(now) {
    if(this.race || this.match instanceof RelayMatch)return [];
    const { epoch, ready } = this.state;
    const gems = [];
    for (let i = 0; i < ready.length; i++) {
      if (ready[i] > now) continue;
      const a = i * 2.4 + Math.floor((ready[i] - epoch) / 1000),
        r = 4 + (i % 4) * 2;
      const site=this.game?.site(i,(ready[i]-epoch)/1000);
      gems.push([i,...(site??[Math.sin(a)*r,Math.cos(a)*r])]);
    }
    return gems;
  }

  presence() {
    const humans = new Set(), agents = new Set();
    for (const { id, kind, identity } of this.players.values()) {
      if(this.waiting?.has(id))continue;
      (kind === 'agent' ? agents : humans).add(identity);
    }
    return { players: this.count, humans: humans.size, agents: agents.size };
  }

  // Spectators sample the central meadow without joining or advancing physics.
  preview(now = Date.now()) {
    const seconds = (now - this.state.epoch) / 1000;
    const players = [];
    for (const id of this.players.keys()) {
      if(this.waiting?.has(id))continue;
      const x = this.sim.coord(id, 0), z = this.sim.coord(id, 1);
      if (Math.abs(x) < 20 && Math.abs(z) < 16) players.push([id, +x.toFixed(2), +z.toFixed(2)]);
    }
    const motion=this.sim.grove ? Object.fromEntries(players.map(([id])=>[id,this.sim.pose(id)])) : undefined;
    return { seconds, players, count: this.count, presence: this.presence(),motion,
      shared:this.game?.shared,
      courier:this.sim.grove ? this.sim.courier() : this.state.active ? courier(seconds) : null,
      active: this.state.active, gems: this.gemsAt(now) };
  }

  step(now = Date.now()) {
    if(this.match instanceof OrbitMatch){
      this.advance(now);
      this.match.step(now);
      if(++this.frame%2===0)this.match.broadcast(now);
      return;
    }
    if(this.match instanceof PulseMatch)this.match.expire(now);
    const speed = (this.release?.manifest.speed ?? 100) / 100;
    if(!this.sim.grove) for (const p of this.players.values()) {
      this.sim.steer(p.id, p.x, p.z);
      if (speed !== 1) this.sim.scale_speed(p.id,speed);
    }
    if(this.sim.grove)this.sim.tick(this.state.active && (!this.match || (this.match instanceof PulseMatch && this.count===1)));
    else this.sim.tick();
    this.race?.step(now);
    if (++this.frame % 3 && !this.sim.grove) return;
    this.advance(now);
    this.match?.step(now);
    const grid = new Map(),
      key = (x, z) => Math.floor(x / 24) * 32 + Math.floor(z / 24);
    const { epoch, ready } = this.state;
    const seconds = (now - epoch) / 1000;
    const gems = this.gemsAt(now);
    for (const p of this.players.values()) {
      const x = this.sim.coord(p.id, 0),
        z = this.sim.coord(p.id, 1);
      p.cell = key(x, z);
      if(this.waiting?.has(p.id))continue;
      const eligible=this.game && ((p.account && p.kind==='human') || (p.kind==='agent' && this.game.spec.agents));
      const down=this.match?.down(p.id);
      if(!down)for (const [i, gx, gz] of gems)
        if (ready[i] <= now && (x - gx) ** 2 + (z - gz) ** 2 < (this.sim.rules?.pickupRadius??Math.sqrt(1.4))**2 && (!this.sim.grove || this.sim.pose(p.id)[0]<=.96)) {
          ready[i] = now + (this.game?.spec.pickupSeconds??this.sim.rules?.respawn??30)*1000;
          this.state.harvested++;
          if(eligible)this.game.harvest(p.identity,now,this.state,i);
          p.onHarvest?.(i);
        }
      if(!down && !this.match?.result && eligible && this.game.auto.size && (!this.sim.grove || this.sim.pose(p.id)[0]<=.96)){
        const receipt=this.game.visit(p.identity,x,z,now);
        if(receipt)p.onTrade?.(receipt);
        if(receipt==='bank')this.match?.point?.(p.id,now);
      }
      if (!grid.has(p.cell)) grid.set(p.cell, []);
      grid.get(p.cell).push([p.id, +x.toFixed(3), +z.toFixed(3), p.account, p.kind, p.label]);
    }
    // Serialize once per occupied cell. A client never receives the entire distant scene.
    const frames = new Map();
    const roster = this.rosterChanged || this.frame % (HZ * 5) === 0
      ? Array.from(this.players.values()).filter(p=>!this.waiting?.has(p.id)).map(({ id, label, kind }) => ({ id, label, kind })) : undefined;
    this.rosterChanged = false;
    for (const { id, socket, cell, identity, account, kind } of this.players.values()) {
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
            race:this.race?.snapshot(now),
            pulse:this.match instanceof PulseMatch ? this.match.snapshot(players,now) : undefined,
            relay:this.match instanceof RelayMatch ? this.match.snapshot(now) : undefined,
            count: this.count,
            courier: this.sim.grove ? this.sim.courier() : this.state.active ? courier(seconds) : null,
            motion: this.sim.grove ? Object.fromEntries([[0,this.sim.courierPose()],...players.map(([id])=>[id,this.sim.pose(id)])]) : undefined,
            deliveries: this.state.deliveries,
            harvested: this.state.harvested,
            gems: gems.filter(([i]) => ready[i] <= now),
          }),
        );
      }
      try {
        const frame=frames.get(cell);
        // The serialized cell is shared. Attach recipient-only state after lookup.
        let extra='';
        const pack=this.sim.jetpack?.(id);
        if(pack && Number.isFinite(pack.fuel)){
          const jetpack={fuel:Math.max(0,Math.min(1,pack.fuel)),active:pack.active===true};
          extra+=',"player":'+JSON.stringify({jetpack});
        }
        if(this.game && account && kind==='human'){
          extra+=',"progress":'+JSON.stringify(this.game.snapshot(identity));
        }
        socket.send(extra ? frame.slice(0,-1)+extra+'}' : frame);
      } catch {
        /* close event handles cleanup */
      }
    }
  }
}
