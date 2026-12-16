//! One simulation thread owns Rapier's thread-local world. No socket I/O on the tick path.
use crate::{Event, Peer};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::{
    collections::BTreeMap,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tokio::sync::mpsc;

#[derive(Serialize, Deserialize)]
struct Progress {
    epoch: u64,
    ready: [u64; 24],
    harvested: u64,
}
struct Player {
    body: u32,
    peer: Peer,
    target: [f32; 2],
    seq: u64,
}
#[derive(Deserialize)]
struct Move {
    r#type: String,
    seq: u64,
    x: f32,
    z: f32,
}
fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_millis() as u64
}

fn wire(v: f32) -> f64 {
    (v as f64 * 1000.).round() / 1000.
}

pub fn start(path: &std::path::Path) -> rusqlite::Result<mpsc::Sender<Event>> {
    let db = Connection::open(path)?;
    db.execute_batch("PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS arena(id INTEGER PRIMARY KEY, state TEXT NOT NULL)")?;
    let data: String = db
        .query_row("SELECT state FROM arena WHERE id=1", [], |r| r.get(0))
        .or_else(|err| match err {
            rusqlite::Error::QueryReturnedNoRows => Ok(String::new()),
            _ => Err(err),
        })?;
    let epoch = now();
    let progress = if data.is_empty() {
        Progress {
            epoch,
            ready: [epoch; 24],
            harvested: 0,
        }
    } else {
        serde_json::from_str(&data).expect("Invalid arena checkpoint")
    };
    save(&db, &progress)?;
    let (tx, mut rx) = mpsc::channel(2048);
    std::thread::spawn(move || {
        let step = Duration::from_nanos(1_000_000_000 / 30);
        let rocks: Vec<_> = (0..36)
            .map(|i| {
                let a = i as f32 * 2.4;
                let d = 14. + i as f32 * 0.86;
                let r = 1. + (i % 4) as f32 * 0.5;
                let (x, z) = (a.cos() * d, a.sin() * d);
                arena::spawn(i + 10000, x, z, r);
                [x, z, r]
            })
            .collect();
        let mut progress = progress;
        let mut players = BTreeMap::<u64, Player>::new();
        let mut tick = 0u64;
        let mut next = Instant::now();
        loop {
            if players.is_empty() {
                let Some(event) = rx.blocking_recv() else {
                    break;
                };
                handle(event, &mut players, &rocks);
                next = Instant::now();
            }
            for _ in 0..1024 {
                let Ok(event) = rx.try_recv() else { break };
                handle(event, &mut players, &rocks);
            }
            for p in players.values() {
                arena::steer(p.body, p.target[0], p.target[1]);
            }
            arena::tick();
            tick += 1;
            if tick % 3 == 0 && !players.is_empty() {
                let time = now();
                let seconds = time.saturating_sub(progress.epoch) as f64 / 1000.;
                let mut gems = Vec::with_capacity(24);
                let rows: Vec<_> = players
                    .iter()
                    .map(|(&id, p)| {
                        (
                            id,
                            arena::coord(p.body, 0),
                            arena::coord(p.body, 1),
                            false,
                            "human",
                            format!("Guest{id}"),
                        )
                    })
                    .collect();
                let mut updated = false;
                for (i, t) in progress.ready.iter_mut().enumerate() {
                    if *t > time {
                        continue;
                    }
                    let a = i as f32 * 2.4 + (t.saturating_sub(progress.epoch) / 1000) as f32;
                    let r = 4. + (i % 4) as f32 * 2.;
                    let (x, z) = (a.sin() * r, a.cos() * r);
                    if rows
                        .iter()
                        .any(|(_, px, pz, ..)| (px - x).powi(2) + (pz - z).powi(2) < 1.4)
                    {
                        *t = time + 30000;
                        progress.harvested += 1;
                        updated = true;
                    } else {
                        gems.push((i, x, z))
                    }
                }
                if updated {
                    if let Err(err) = save(&db, &progress) {
                        eprintln!("checkpoint: {err}");
                        break;
                    }
                }
                let mut cells = BTreeMap::new();
                for (id, x, z, ..) in &rows {
                    let cell = |v: f32| (v / 24.).floor() as i32;
                    let key = (cell(*x), cell(*z));
                    let frame = cells.entry(key).or_insert_with(|| {
                        let nearby:Vec<_>=rows.iter()
                            .filter(|(_,a,b,..)|(cell(*a)-key.0).abs()<=1&&(cell(*b)-key.1).abs()<=1)
                            .map(|(id,a,b,account,kind,label)|(id,wire(*a),wire(*b),account,kind,label))
                            .collect();
                        let frame=json!({
                            "type":"frame", "frame":tick,"seconds":seconds,
                            "count":rows.len(), "players":nearby,
                            "courier":[(seconds/6.).cos()*9.,(seconds/6.).sin()*9.],
                            "deliveries":(seconds/60.)as u64, "gems":gems,"harvested":progress.harvested
                        });
                        axum::extract::ws::Utf8Bytes::from(frame.to_string())
                    });
                    let _ = players[id].peer.try_send(frame.clone());
                }
            }
            players.retain(|_, p| {
                if p.peer.is_closed() {
                    arena::remove(p.body);
                    false
                } else {
                    true
                }
            });
            next += step;
            let current = Instant::now();
            if current > next + 4 * step {
                next = current;
            }
            std::thread::sleep(next.saturating_duration_since(current));
        }
    });
    Ok(tx)
}

fn save(db: &Connection, p: &Progress) -> rusqlite::Result<()> {
    db.execute(
        "INSERT OR REPLACE INTO arena VALUES(1,?)",
        [serde_json::to_string(p).unwrap()],
    )?;
    Ok(())
}

fn handle(event: Event, players: &mut BTreeMap<u64, Player>, rocks: &[[f32; 3]]) {
    match event {
        Event::Release(..) => {}
        Event::Join(id, peer, _) => {
            if players.len() >= 128 || players.contains_key(&id) {
                return;
            }
            // Network ids never repeat. Rapier reserves handles >= 10000 for scenery.
            let body = (1..=128)
                .find(|n| players.values().all(|p| p.body != *n))
                .unwrap();
            let angle = body as f32 * 2.4;
            let d = 2. + (id % 6) as f32;
            let (x, z) = (angle.sin() * d, angle.cos() * d);
            arena::spawn(body, x, z, 0.55);
            let _ = peer.try_send(
                json!({"type":"welcome","id":id,"hz":30,"rocks":rocks})
                    .to_string()
                    .into(),
            );
            players.insert(
                id,
                Player {
                    body,
                    peer,
                    target: [x, z],
                    seq: 0,
                },
            );
        }
        Event::Leave(id) => {
            if let Some(p) = players.remove(&id) {
                arena::remove(p.body)
            }
        }
        Event::Input(id, line) => {
            let Some(p) = players.get_mut(&id) else {
                return;
            };
            let Ok(m) = serde_json::from_str::<Move>(&line) else {
                return;
            };
            if m.r#type == "move"
                && m.seq > p.seq
                && m.seq <= 9007199254740991
                && m.x.abs() <= 47.
                && m.z.abs() <= 47.
            {
                p.seq = m.seq;
                p.target = [m.x, m.z];
            }
        }
    }
}
