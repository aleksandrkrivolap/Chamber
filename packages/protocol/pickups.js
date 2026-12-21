// Optional SDK resource layout. Coordinates, rewards and respawn belong to the release.
export function enablePickups(arena, enabled) {
  const s=arena.state
  arena.pickups=enabled ? pickups : null
  if(!enabled){s.ready=[];return}
  if(!s.ready?.length)s.ready=Array(24).fill(s.epoch)
}

const pickups={
  available(arena,now){
    const { epoch, ready } = arena.state;
    const gems = [];
    for (let i = 0; i < ready.length; i++) {
      if (ready[i] > now) continue;
      const a = i * 2.4 + Math.floor((ready[i] - epoch) / 1000),
        r = 4 + (i % 4) * 2;
      const site=arena.game?.site(i,(ready[i]-epoch)/1000);
      gems.push([i,...(site??[Math.sin(a)*r,Math.cos(a)*r])]);
    }
    return gems;
  },
  visit(arena,p,x,z,now,gems,eligible){
    const {ready}=arena.state
      for (const [i, gx, gz] of gems)
        if (ready[i] <= now && (x - gx) ** 2 + (z - gz) ** 2 < (arena.sim.rules?.pickupRadius??Math.sqrt(1.4))**2 && (!arena.sim.grove || arena.sim.pose(p.id)[0]<=.96)) {
          ready[i] = now + (arena.game?.spec.pickupSeconds??arena.sim.rules?.respawn??30)*1000;
          arena.state.harvested++;
          if(eligible)arena.game.harvest(p.identity,now,arena.state,i);
          p.onHarvest?.(i);
        }
  }
}
