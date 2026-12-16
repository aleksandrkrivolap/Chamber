// Only a completed round survives a restart. Socket ids never go to storage.
export class GateRace {
  constructor(arena){
    this.arena=arena;
    this.spec=arena.game.spec.race;
    this.racers=new Map();
    this.phase=arena.state.raceResult?'finished':'waiting';
    this.winnerId=null;
    for(const id of arena.players.keys())this.park(id);
  }
  place(id,x,z){
    const {players,sim}=this.arena;
    Object.assign(players.get(id),{x,z});
    sim.remove(id);
    sim.spawn(id,x,z,.55);
  }
  park(id){
    // Spectators cannot block the course with an extra body.
    this.place(id,18*Math.cos(id*2.4),18*Math.sin(id*2.4));
  }
  remove(id){
    if(this.winnerId===id)this.winnerId=null;
    if(!this.racers.delete(id) || this.phase==='finished')return;
    for(const other of this.racers.keys())this.park(other);
    this.racers.clear();
    this.phase='waiting';
  }
  ready(id,now){
    if(this.phase==='finished'){
      for(const other of this.racers.keys())this.park(other);
      this.racers.clear();
      this.phase='waiting';
      this.winnerId=null;
    }
    if(this.phase!=='waiting')return;
    const {players}=this.arena;
    for(const other of this.racers.keys()){
      if(players.get(other).identity===players.get(id).identity)return;
    }
    this.racers.set(id,0);
    if(this.racers.size!==2)return;
    const [x,z]=this.spec.gates[0],angle=Math.atan2(z,x);
    let lane=-.8;
    for(const body of this.racers.keys()){
      this.place(body,-Math.sin(angle)*lane,Math.cos(angle)*lane);
      lane=-lane;
    }
    this.start=now+this.spec.countdownMs;
    this.phase='countdown';
  }
  step(now){
    if(this.phase==='countdown' && now>=this.start)this.phase='racing';
    if(this.phase!=='racing')return;
    const {players,game,sim,state}=this.arena;
    if(game.core){
      const rows=Array.from(this.racers,([id,n])=>[id,n,sim.coord(id,0),sim.coord(id,1)]);
      const result=game.core({op:'race',race:this.spec,rows});
      if(!result)throw Error('Invalid race state');
      if(result.winner!==null&&!this.finish(result.winner,now))return;
      for(const [id,n] of result.rows)this.racers.set(id,n);
      return;
    }
    // First to reach the last gate on a server tick wins. Ready order breaks ties.
    for(const [id,n] of this.racers){
      const [x,z]=this.spec.gates[n];
      if(Math.hypot(sim.coord(id,0)-x,sim.coord(id,1)-z)>1.25)continue;
      if(n+1===this.spec.gates.length&&!this.finish(id,now))return;
      this.racers.set(id,n+1);
      if(this.phase==='finished')return;
    }
  }
  finish(id,now){
    const {players,game,sim,state}=this.arena;
    const {identity,label}=players.get(id);
    const raceResult={round:(state.raceResult?.round??0)+1,label:label||'Player '+id,elapsedMs:now-this.start};
    if(!game.apply(identity,{give:{wins:1},xp:100},null,now,{...state,raceResult},[sim.coord(id,0),sim.coord(id,1)])){
      for(const other of this.racers.keys())this.park(other);
      this.racers.clear();
      this.phase='waiting';
      return false;
    }
    state.raceResult=raceResult;
    this.winnerId=id;
    this.phase='finished';
    return true;
  }
  snapshot(now){
    const last=this.arena.state.raceResult??null;
    return {phase:this.phase,round:(last?.round??0)+(this.phase==='finished'?0:1),
      remainingMs:this.phase==='countdown'?Math.max(0,this.start-now):0,
      gates:this.spec.gates,racers:[...this.racers],winnerId:this.winnerId,last};
  }
}
