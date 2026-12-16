//! Native host. One catalog thread serializes grants, invitations and version changes.
//! Each active room has an independent physics thread and a separate SQLite file.
use crate::{digest, drive, Event, WebSocket};
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    io::Write,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};
use tokio::sync::{mpsc, oneshot};
use uuid::Uuid;
mod edit;
mod room;
const STUDIO: [&str; 10] = [
    "meadow",
    "moon",
    "greece",
    "runner",
    "microworld",
    "cosmos",
    "waves",
    "decay",
    "pendulum",
    "field",
];
type Result<T> = std::result::Result<T, Box<dyn std::error::Error + Send + Sync>>;
fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
fn random() -> String {
    format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple())
}
fn make_id() -> String {
    Uuid::new_v4().to_string()
}
fn ok(body: Value) -> Value {
    json!({"body":body})
}
fn bad(status: u16) -> Value {
    json!({"status":status,"body":{"error":"Request unavailable in this scope or runtime"}})
}
fn defaults() -> Value {
    json!({"sky":"original","speed":100,"landmark":"crystal","count":0,"color":"#ff682e"})
}
enum Command {
    Call(Value, oneshot::Sender<Value>),
    Join(String, String, oneshot::Sender<mpsc::Sender<Event>>),
}
pub struct Native(mpsc::Sender<Command>);
impl Native {
    pub fn start(data: &Path, origin: &str) -> Result<Self> {
        let mut catalog = Catalog::open(data, origin)?;
        let (tx, mut rx) = mpsc::channel(128);
        std::thread::spawn(move || {
            while let Some(command) = rx.blocking_recv() {
                match command {
                    Command::Call(req, reply) => {
                        let _ = reply.send(catalog.handle(req).unwrap_or_else(|e| {
                            eprintln!("Catalog: {e}");
                            bad(409)
                        }));
                    }
                    Command::Join(world, session, reply) => {
                        if catalog.admit(&world, &session).unwrap_or(false) {
                            if let Ok(channel) = catalog.open_room(&world) {
                                let _ = reply.send(channel);
                            }
                        }
                    }
                }
            }
        });
        Ok(Self(tx))
    }
    pub async fn call(&self, req: Value) -> std::result::Result<Value, ()> {
        let (tx, rx) = oneshot::channel();
        self.0.try_send(Command::Call(req, tx)).map_err(|_| ())?;
        rx.await.map_err(|_| ())
    }
    pub async fn play(&self, socket: WebSocket, id: u64, world: String, session: String) {
        let (tx, rx) = oneshot::channel();
        if self
            .0
            .send(Command::Join(world, session.clone(), tx))
            .await
            .is_ok()
        {
            if let Ok(channel) = rx.await {
                drive(socket, id, channel, session).await;
            }
        }
    }
}
struct Grant {
    world: Option<String>,
    expires: u64,
}
struct Catalog {
    data: PathBuf,
    origin: String,
    credential: String,
    db: Connection,
    grants: HashMap<String, Grant>,
    rooms: HashMap<String, mpsc::Sender<Event>>,
}
impl Catalog {
    fn open(data: &Path, origin: &str) -> Result<Self> {
        let path = data.join("owner.json");
        if !path.exists() {
            let mut options = std::fs::OpenOptions::new();
            options.write(true).create_new(true);
            #[cfg(unix)]
            {
                use std::os::unix::fs::OpenOptionsExt;
                options.mode(0o600);
            }
            options.open(&path)?.write_all(
                json!({"origin":origin,"key":random()})
                    .to_string()
                    .as_bytes(),
            )?;
        }
        let owner: Value = serde_json::from_slice(&std::fs::read(path)?)?;
        let key = owner["key"].as_str().ok_or("Invalid owner key")?;
        if owner["origin"] != origin
            || key.len() != 64
            || !key.bytes().all(|b| b.is_ascii_hexdigit())
        {
            return Err("Check owner.json origin and key".into());
        }
        let db = Connection::open(data.join("catalog.sqlite"))?;
        db.execute_batch("PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS worlds(id TEXT PRIMARY KEY,name TEXT,version INTEGER,listed INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS versions(world TEXT,v INTEGER,manifest TEXT,files TEXT,PRIMARY KEY(world,v));
 CREATE TABLE IF NOT EXISTS drafts(world TEXT PRIMARY KEY,job TEXT,base INTEGER,prompt TEXT,manifest TEXT);
 CREATE TABLE IF NOT EXISTS access(world TEXT,session TEXT,PRIMARY KEY(world,session));
 CREATE TABLE IF NOT EXISTS tickets(token TEXT PRIMARY KEY,world TEXT,expires INTEGER);")?;
        Ok(Self {
            db,
            data: data.into(),
            origin: origin.into(),
            credential: digest(key),
            grants: HashMap::new(),
            rooms: HashMap::new(),
        })
    }
    fn admit(&self, id: &str, session: &str) -> Result<bool> {
        Ok(!session.is_empty()
            && (STUDIO.contains(&id)
                || self
                    .db
                    .query_row(
                        "SELECT 1 FROM access WHERE world=? AND session=?",
                        params![id, session],
                        |_| Ok(true),
                    )
                    .optional()?
                    .unwrap_or(false)))
    }
    fn live(&self, id: &str, v: u64) -> Result<Value> {
        let manifest = if v == 0 {
            defaults()
        } else {
            serde_json::from_str(&self.db.query_row(
                "SELECT manifest FROM versions WHERE world=? AND v=?",
                params![id, v],
                |r| r.get::<_, String>(0),
            )?)?
        };
        Ok(json!({"version":v,"manifest":manifest}))
    }
    fn open_room(&mut self, id: &str) -> Result<mpsc::Sender<Event>> {
        self.rooms.retain(|_, tx| !tx.is_closed());
        if let Some(tx) = self.rooms.get(id) {
            return Ok(tx.clone());
        }
        if self.rooms.len() >= 128 {
            return Err("Too many rooms".into());
        }
        let live = if STUDIO.contains(&id) {
            Value::Null
        } else {
            Uuid::parse_str(id)?;
            let v = self
                .db
                .query_row("SELECT version FROM worlds WHERE id=?", [id], |r| r.get(0))?;
            self.live(id, v)?
        };
        let channel = room::start(id, &self.data, live)?;
        self.rooms.insert(id.into(), channel.clone());
        Ok(channel)
    }
    fn list(&self, session: Option<&str>) -> Result<Vec<Value>> {
        let mut list = vec![json!({"id":"lobby","name":"Emerald Basin"})];
        for id in STUDIO {
            list.push(
                json!({"id":id,"mode":id,"studio":true,"name":id[0..1].to_uppercase()+&id[1..]}),
            );
        }
        let mut q=self.db.prepare("SELECT id,name FROM worlds WHERE (?1 IS NULL AND listed=1) OR id IN (SELECT world FROM access WHERE session=?1) ORDER BY id")?;
        for row in q.query_map([session], |r| {
            Ok(json!({"id":r.get::<_,String>(0)?,"name":r.get::<_,String>(1)?}))
        })? {
            list.push(row?)
        }
        Ok(list)
    }
    fn handle(&mut self, req: Value) -> Result<Value> {
        let t = now();
        let path = req["path"].as_str().unwrap_or_default();
        let session = req["session"].as_str().unwrap_or_default();
        let b = &req["body"];
        if path == "admit" {
            return Ok(ok(json!(
                self.admit(req["world"].as_str().unwrap_or_default(), session)?
            )));
        }
        if path == "/v1/session" {
            return Ok(ok(
                json!({"account":false,"selfHosted":true,"worlds":self.list(Some(session))?}),
            ));
        }
        if path == "/.well-known/gnt" {
            return Ok(ok(
                json!({"protocol":"gnt/1","origin":self.origin,"resolve":"/v1/resolve/{world}","worlds":self.list(None)?.iter().map(|w|&w["id"]).collect::<Vec<_>>()}),
            ));
        }
        if let Some(id) = path.strip_prefix("/v1/resolve/") {
            let Some(mut world) = self.list(None)?.into_iter().find(|w| w["id"] == id) else {
                return Ok(bad(404));
            };
            let mode = world["mode"].as_str().unwrap_or("arena").to_owned();
            world["rooms"] = json!([mode]);
            world["protocol"] = json!("gnt/1");
            world["ttl"] = json!(60);
            world["origin"] = json!(self.origin);
            world["access"] = json!(if STUDIO.contains(&id) || id == "lobby" {
                "guest"
            } else {
                "invite"
            });
            world["endpoint"] = json!(format!(
                "{}/v1/live/{id}",
                self.origin.replacen("http", "ws", 1)
            ));
            return Ok(ok(world));
        }
        if path == "/v1/join" {
            if session.is_empty() {
                return Ok(bad(403));
            }
            let tx = self.db.transaction()?;
            let Some(id) = tx
                .query_row(
                    "DELETE FROM tickets WHERE token=? AND expires>? RETURNING world",
                    params![digest(b["ticket"].as_str().unwrap_or_default()), t],
                    |r| r.get::<_, String>(0),
                )
                .optional()?
            else {
                return Ok(bad(403));
            };
            tx.execute(
                "INSERT OR IGNORE INTO access VALUES(?,?)",
                params![id, session],
            )?;
            tx.commit()?;
            return Ok(ok(json!({"world":id})));
        }
        let id = b["world"].as_str().unwrap_or_default();
        if path == "/v1/environment" {
            if !self.admit(id, session)? {
                return Ok(bad(403));
            }
            let files: String = self.db.query_row(
                "SELECT files FROM versions WHERE world=? AND v=?",
                params![id, b["version"].as_u64()],
                |r| r.get(0),
            )?;
            return Ok(ok(json!({"files":serde_json::from_str::<Value>(&files)?})));
        }
        let action = path.strip_prefix("/v1/creator/").unwrap_or_default();
        let auth = req["auth"].as_str().unwrap_or_default();
        self.grants.retain(|_, g| g.expires > t);
        if action == "local-login" {
            let key = b["digest"].as_str().unwrap_or_default();
            if auth != self.credential
                || key.len() != 64
                || !key.bytes().all(|n| n.is_ascii_hexdigit())
                || !matches!(b["scope"].as_str(), Some("owned" | "new"))
            {
                return Ok(bad(403));
            }
            if self.grants.len() >= 256 || self.grants.contains_key(key) {
                return Ok(bad(409));
            }
            self.grants.insert(
                key.into(),
                Grant {
                    world: (b["scope"] == "new").then(make_id),
                    expires: t + 3600000,
                },
            );
            return Ok(ok(
                json!({"authenticated":true,"profile":"local-owner","scope":b["scope"]}),
            ));
        }
        let companion = auth == self.credential && matches!(action, "read" | "submit");
        let scope = if companion {
            None
        } else {
            let Some(grant) = self.grants.get(auth) else {
                return Ok(bad(403));
            };
            if grant.world.is_some() && req["device"] != self.credential {
                return Ok(bad(403));
            }
            grant.world.clone()
        };
        match action {
            "mcp-logout" => {
                self.grants.remove(auth);
                return Ok(ok(json!({"ok":true})));
            }
            "mcp-list" => {
                let mut stmt = self.db.prepare(
                    "SELECT id,name,version,listed FROM worlds WHERE ?1 IS NULL OR id=?1",
                )?;
                let worlds=stmt.query_map([&scope],|r|Ok(json!({"id":r.get::<_,String>(0)?,"name":r.get::<_,String>(1)?,"version":r.get::<_,u64>(2)?,"listed":r.get::<_,i64>(3)?})))?.collect::<rusqlite::Result<Vec<_>>>()?;
                return Ok(ok(
                    json!({"worlds":worlds,"profile":"local-owner","scope":if scope.is_some(){"new"}else{"owned"}}),
                ));
            }
            "mcp-create" => {
                let name = b["name"].as_str().unwrap_or_default();
                if name.trim().is_empty() || name.len() > 100 {
                    return Ok(bad(400));
                }
                let id = scope.unwrap_or_else(make_id);
                self.db.execute(
                    "INSERT INTO worlds(id,name,version) VALUES(?,?,0)",
                    params![id, name],
                )?;
                return Ok(ok(json!({"id":id})));
            }
            _ => {}
        }
        if scope.is_some_and(|s| s != id) {
            return Ok(bad(403));
        }
        let Some(v) = self
            .db
            .query_row("SELECT version FROM worlds WHERE id=?", [id], |r| {
                r.get::<_, u64>(0)
            })
            .optional()?
        else {
            return Ok(bad(403));
        };
        self.edit(action, b, id, v)
    }
}
