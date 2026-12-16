use super::edit::spec;
use super::*;
use crate::Peer;
use chamber_core::{
    rules::{Bag, Player, Rule, Transition},
    sim::{Motion, Race},
};
use std::{
    collections::BTreeMap,
    time::{Duration, Instant},
};

struct Body {
    peer: Peer,
    key: String,
    handle: u32,
    seq: u64,
    last: u64,
    x: f64,
    z: f64,
    target: Option<[f64; 2]>,
}
struct Room {
    db: Connection,
    studio: bool,
    runner: bool,
    epoch: u64,
    frame: u64,
    live: Value,
    rules: Value,
    bodies: BTreeMap<u64, Body>,
    race: Option<Race>,
    racers: Vec<(u64, usize)>,
    start: u64,
    winner: Option<u64>,
    finished: bool,
    state: Value,
    shared: Bag,
    players: HashMap<String, Player>,
}
fn put(db: &Connection, key: &str, val: &Value) -> Result<()> {
    db.execute(
        "INSERT OR REPLACE INTO state VALUES(?,?)",
        params![key, val.to_string()],
    )?;
    Ok(())
}
fn load(db: &Connection, key: &str, default: Value) -> Result<Value> {
    let row = db
        .query_row("SELECT v FROM state WHERE k=?", [key], |r| {
            r.get::<_, String>(0)
        })
        .optional()?;
    Ok(row
        .map(|s| serde_json::from_str(&s))
        .transpose()?
        .unwrap_or(default))
}
pub(super) fn start(id: &str, data: &Path, live: Value) -> Result<mpsc::Sender<Event>> {
    let db = Connection::open(data.join(format!("{id}.sqlite")))?;
    db.execute_batch("PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS state(k TEXT PRIMARY KEY,v TEXT NOT NULL)")?;
    let epoch = load(&db, "epoch", json!(now()))?
        .as_u64()
        .ok_or("Invalid epoch")?;
    put(&db, "epoch", &json!(epoch))?;
    let state = load(
        &db,
        "world",
        json!({"epoch":epoch,"harvested":0,"ready":vec![epoch;24]}),
    )?;
    let shared = serde_json::from_value(load(&db, "shared", json!({}))?)?;
    let mut room = Room {
        db,
        studio: STUDIO.contains(&id),
        runner: id == "runner",
        epoch,
        frame: 0,
        live: Value::Null,
        rules: Value::Null,
        bodies: BTreeMap::new(),
        race: None,
        racers: vec![],
        start: 0,
        winner: None,
        finished: false,
        state,
        shared,
        players: HashMap::new(),
    };
    room.activate(live)?;
    let (tx, mut rx) = mpsc::channel(2048);
    std::thread::Builder::new()
        .name("world".into())
        .spawn(move || {
            let interval = Duration::from_nanos(if room.studio { 50000000 } else { 33333333 });
            let mut next = Instant::now();
            let mut idle = next;
            loop {
                let t = now();
                for _ in 0..1024 {
                    match rx.try_recv() {
                        Ok(e) => {
                            if let Err(err) = room.event(e, t) {
                                eprintln!("Room event: {err}");
                                return;
                            }
                        }
                        Err(mpsc::error::TryRecvError::Empty) => break,
                        Err(_) => return,
                    }
                }
                if !room.bodies.is_empty() {
                    idle = Instant::now();
                    if let Err(err) = room.tick(t) {
                        eprintln!("Room tick: {err}");
                        return;
                    }
                } else if idle.elapsed() > Duration::from_secs(60) {
                    return;
                }
                next += interval;
                let current = Instant::now();
                if current > next + 4 * interval {
                    next = current
                }
                std::thread::sleep(next.saturating_duration_since(current));
            }
        })?;
    Ok(tx)
}
impl Room {
    fn activate(&mut self, mut live: Value) -> Result<()> {
        if self.studio {
            return Ok(());
        }
        let racing = self.race.is_some();
        self.rules = spec(&live["manifest"])?;
        self.race = self
            .rules
            .get("race")
            .cloned()
            .map(serde_json::from_value)
            .transpose()?;
        if racing || self.race.is_some() {
            for p in self.bodies.values_mut() {
                let (x, z) = if self.race.is_some() {
                    park(p.handle)
                } else {
                    ((p.handle % 3) as f64 * 4.8 - 4.8, 6.)
                };
                place(p, x, z);
            }
        }
        self.racers.clear();
        self.start = 0;
        self.winner = None;
        self.finished = self.state.get("raceResult").is_some();
        if live["manifest"]
            .as_object_mut()
            .ok_or("Missing manifest")?
            .remove("project")
            .is_some()
        {
            live["environment"] = json!(true)
        }
        self.live = live;
        Ok(())
    }
    fn event(&mut self, event: Event, t: u64) -> Result<()> {
        match event {
            Event::Release(live, ack) => {
                self.activate(live)?;
                let _ = ack.send(());
            }
            Event::Join(id, peer, key) => {
                let siblings = self.bodies.values().filter(|p| p.key == key).count();
                if self.bodies.len() >= if self.studio { 64 } else { 128 }
                    || self.studio && siblings >= 8
                {
                    return Ok(());
                }
                let handle = (1..=128)
                    .find(|n| self.bodies.values().all(|p| p.handle != *n))
                    .unwrap();
                let (mut x, mut z) = (
                    ((self.bodies.len() % 3) as f64 - 1.) * 4.8,
                    if self.runner { 78. } else { 6. },
                );
                if self.studio {
                    let saved = load(&self.db, &key, Value::Null)?;
                    x = saved["x"].as_f64().unwrap_or(x);
                    z = saved["z"].as_f64().unwrap_or(z);
                    if let Some(p) = self.bodies.values().find(|p| p.key == key) {
                        x = p.x;
                        if !self.runner {
                            z = p.z
                        }
                    }
                    let limit = if self.runner { 11.2 } else { 92. };
                    x = (x + siblings as f64 * if x > 0. { -2. } else { 2. }).clamp(-limit, limit);
                } else {
                    if !self.players.contains_key(&key) {
                        self.players.insert(
                            key.clone(),
                            serde_json::from_value(load(
                                &self.db,
                                &format!("player:{key}"),
                                json!({}),
                            )?)?,
                        );
                    }
                    if self.race.is_some() {
                        (x, z) = park(handle);
                    }
                    arena::spawn(handle, x as f32, z as f32, 0.55);
                }
                let _ = peer.try_send(
                    json!({"type":"welcome","id":id,"hz":if self.studio{20}else{30},"rocks":[]})
                        .to_string()
                        .into(),
                );
                self.bodies.insert(
                    id,
                    Body {
                        peer,
                        key,
                        handle,
                        x,
                        z,
                        target: None,
                        seq: 0,
                        last: 0,
                    },
                );
            }
            Event::Leave(id) => {
                if let Some(p) = self.bodies.remove(&id) {
                    if !self.studio {
                        arena::remove(p.handle);
                    }
                    if !self.bodies.values().any(|q| q.key == p.key) {
                        if self.studio && !self.runner {
                            put(&self.db, &p.key, &json!({"x":p.x,"z":p.z}))?
                        }
                        self.players.remove(&p.key);
                    }
                    if self.winner == Some(id) {
                        self.winner = None
                    }
                    if self.racers.iter().any(|r| r.0 == id) {
                        self.racers.retain(|r| r.0 != id);
                        if !self.finished {
                            self.reset()
                        }
                    }
                }
            }
            Event::Input(id, data) => {
                let Some(p) = self.bodies.get_mut(&id) else {
                    return Ok(());
                };
                let Ok(m) = serde_json::from_str::<Value>(&data) else {
                    return Ok(());
                };
                let coords = m["x"].as_f64().zip(m["z"].as_f64());
                if self.studio {
                    if let Some((x, z)) =
                        coords.filter(|(x, z)| x.abs() <= 1000. && z.abs() <= 1000.)
                    {
                        if m["type"] == "position" && t >= p.last + 25 {
                            let (a, b) = if self.runner { (11.2, 86.) } else { (92., 92.) };
                            p.target = Some([x.clamp(-a, a), z.clamp(-b, b)]);
                            p.last = t;
                        }
                    }
                    return Ok(());
                }
                let Some(seq) = m["seq"]
                    .as_u64()
                    .filter(|n| *n > p.seq && *n <= 9007199254740991)
                else {
                    return Ok(());
                };
                p.seq = seq;
                if m["type"] == "move" {
                    let limit = if self.race.is_some() { 10. } else { 47. };
                    if let Some((x, z)) =
                        coords.filter(|(x, z)| x.abs() <= limit && z.abs() <= limit)
                    {
                        if self.race.is_none()
                            || self.start > 0
                                && t >= self.start
                                && !self.finished
                                && self.racers.iter().any(|r| r.0 == id)
                        {
                            p.target = Some([x, z]);
                        }
                    }
                } else if m["type"] == "action"
                    && m["version"] == self.live["version"]
                    && t >= p.last + 100
                {
                    p.last = t;
                    let name = m["name"].as_str().unwrap_or_default();
                    if self.race.is_some() {
                        if name == "ready" {
                            self.ready(id, t)
                        }
                    } else if let Some(rule) = self.rules["actions"].get(name) {
                        let rule: Rule = serde_json::from_value(rule.clone())?;
                        if rule
                            .near
                            .is_none_or(|[x, z, r]| (p.x - x).hypot(p.z - z) <= r)
                        {
                            self.award(id, Some(name), rule, t, None)?;
                        }
                    }
                }
            }
        }
        Ok(())
    }
    fn reset(&mut self) {
        for (id, _) in self.racers.drain(..) {
            let p = self.bodies.get_mut(&id).unwrap();
            let (x, z) = park(p.handle);
            place(p, x, z);
        }
        self.start = 0;
        self.winner = None;
        self.finished = false;
    }
    fn ready(&mut self, id: u64, t: u64) {
        if self.finished {
            self.reset()
        }
        if self.start != 0
            || self
                .racers
                .iter()
                .any(|r| self.bodies[&r.0].key == self.bodies[&id].key)
        {
            return;
        }
        self.racers.push((id, 0));
        if self.racers.len() == 2 {
            let race = self.race.as_ref().unwrap();
            let [x, z] = race.gates[0];
            let a = z.atan2(x);
            for ((i, _), lane) in self.racers.iter().zip([-0.8, 0.8]) {
                place(
                    self.bodies.get_mut(i).unwrap(),
                    -a.sin() * lane,
                    a.cos() * lane,
                )
            }
            self.start = t + race.countdown_ms;
        }
    }
    fn award(
        &mut self,
        id: u64,
        name: Option<&str>,
        rule: Rule,
        t: u64,
        world: Option<Value>,
    ) -> Result<bool> {
        let p = &self.bodies[&id];
        let key = &p.key;
        let input = Transition {
            player: self.players[key].clone(),
            shared: self.shared.clone(),
            rule,
            name: name.map(String::from),
            now: t,
            program: self.rules["programs"][name.unwrap_or("finish")]
                .as_str()
                .map(String::from),
            position: Some([p.x, p.z]),
        };
        let Some(out) = input.apply() else {
            return Ok(false);
        };
        let tx = self.db.transaction()?;
        put(&tx, &format!("player:{key}"), &json!(out.player))?;
        put(&tx, "shared", &json!(out.shared))?;
        if let Some(v) = &world {
            put(&tx, "world", v)?;
        }
        tx.commit()?;
        if let Some(v) = world {
            self.state = v
        }
        self.players.insert(key.clone(), out.player);
        self.shared = out.shared;
        Ok(true)
    }
    fn tick(&mut self, t: u64) -> Result<()> {
        self.frame += 1;
        let elapsed = t.saturating_sub(self.epoch) as f64 / 1000.;
        if self.studio {
            let mut players = vec![];
            for (id, p) in &mut self.bodies {
                let motion = Motion {
                    x: p.x,
                    z: p.z,
                    target: p.target,
                    dt: 0.05,
                    runner: self.runner,
                    elapsed,
                    result: None,
                }
                .step();
                p.x = motion.x;
                p.z = motion.z;
                p.target = motion.target;
                if let Some(result) = motion.result {
                    if result == "finish" {
                        let n = load(&self.db, "finishes", json!(0))?
                            .as_u64()
                            .unwrap_or_default();
                        put(&self.db, "finishes", &json!(n + 1))?
                    }
                    let _ = p.peer.try_send(json!({"type":result}).to_string().into());
                    p.x = 0.;
                    p.z = 78.;
                    p.target = None;
                }
                if !self.runner && self.frame % 300 == 0 {
                    put(&self.db, &p.key, &json!({"x":p.x,"z":p.z}))?
                }
                players.push(
                    json!({"id":id,"kind":"human","label":format!("Guest{id}"),"x":p.x,"z":p.z}),
                );
            }
            let frame = crate::Utf8Bytes::from(
                json!({"type":"frame","elapsed":elapsed,"players":players}).to_string(),
            );
            for p in self.bodies.values() {
                let _ = p.peer.try_send(frame.clone());
            }
            return Ok(());
        }
        for p in self.bodies.values() {
            let [x, z] = p.target.unwrap_or([p.x, p.z]);
            arena::steer(p.handle, x as f32, z as f32);
            arena::scale_speed(
                p.handle,
                self.live["manifest"]["speed"].as_f64().unwrap_or(100.) as f32 / 100.,
            );
        }
        arena::tick();
        for p in self.bodies.values_mut() {
            p.x = arena::coord(p.handle, 0) as f64;
            p.z = arena::coord(p.handle, 1) as f64;
        }
        if let Some(race) = self
            .race
            .as_ref()
            .filter(|_| self.start > 0 && t >= self.start && !self.finished)
        {
            let mut rows = self
                .racers
                .iter()
                .map(|&(id, n)| {
                    let p = &self.bodies[&id];
                    (id, n, p.x, p.z)
                })
                .collect::<Vec<_>>();
            if let Some(id) = race.step(&mut rows) {
                let mut world = self.state.clone();
                world["raceResult"] = json!({"round":self.state["raceResult"]["round"].as_u64().unwrap_or(0)+1,"elapsedMs":t-self.start,"label":format!("Guest{id}")});
                let rule = Rule {
                    give: Bag::from([("wins".into(), 1)]),
                    xp: 100,
                    ..Default::default()
                };
                if !self.award(id, None, rule, t, Some(world))? {
                    self.reset();
                    return Ok(());
                }
                self.finished = true;
                self.winner = Some(id);
            }
            self.racers = rows.into_iter().map(|(id, n, _, _)| (id, n)).collect();
        }
        if self.frame % 3 != 0 {
            return Ok(());
        }
        let mut f = json!({"type":"frame","frame":self.frame,"seconds":elapsed,"count":self.bodies.len(),"release":self.live,"gems":[],"courier":null,"deliveries":0,"harvested":0,
    "players":self.bodies.iter().map(|(id,p)|json!([id,p.x,p.z,true,"human",format!("Guest{id}")])).collect::<Vec<_>>()});
        if let Some(r) = &self.race {
            let phase = if self.finished {
                "finished"
            } else if self.start == 0 {
                "waiting"
            } else if self.start > t {
                "countdown"
            } else {
                "racing"
            };
            f["race"] = json!({"phase":phase,"round":self.state["raceResult"]["round"].as_u64().unwrap_or_default()+u64::from(!self.finished),"remainingMs":self.start.saturating_sub(t),
    "gates":r.gates,"racers":self.racers,"winnerId":self.winner,"last":self.state["raceResult"]});
        }
        for p in self.bodies.values() {
            let player = &self.players[&p.key];
            f["progress"] = json!({"inventory":player.inventory,"xp":player.xp,"completed":player.completed,"shared":self.shared});
            let _ = p.peer.try_send(f.to_string().into());
        }
        Ok(())
    }
}
fn park(id: u32) -> (f64, f64) {
    let a = id as f64 * 2.4;
    (18. * a.cos(), 18. * a.sin())
}
fn place(p: &mut Body, x: f64, z: f64) {
    arena::remove(p.handle);
    arena::spawn(p.handle, x as f32, z as f32, 0.55);
    p.x = x;
    p.z = z;
    p.target = None;
}
