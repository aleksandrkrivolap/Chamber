use super::*;
use chamber_core::rules::{valid_key, Rule};
use chamber_core::sim::Race;

pub(super) fn spec(manifest: &Value) -> Result<Value> {
    let project = &manifest["project"];
    let Some(files) = project.as_object() else {
        return Ok(Value::Null);
    };
    if files.contains_key("world.json") || files.contains_key("old-growth.js") {
        return Err("3D SDK worlds require compatibility mode".into());
    }
    let Some(raw) = files.get("server.json") else {
        return Ok(Value::Null);
    };
    let s: Value = serde_json::from_str(raw.as_str().ok_or("server.json must be text")?)?;
    if !matches!(s["sdk"].as_u64(), Some(3 | 4))
        || !s.as_object().is_some_and(|o| {
            o.keys()
                .all(|k| matches!(k.as_str(), "sdk" | "actions" | "programs" | "race"))
        })
    {
        return Err("Unsupported native rules".into());
    }
    let actions = s["actions"].as_object().ok_or("Missing actions")?;
    if actions.len() > 32 {
        return Err("Too many actions".into());
    }
    for (k, v) in actions {
        if !valid_key(k) || !serde_json::from_value::<Rule>(v.clone())?.valid() {
            return Err("Invalid action".into());
        }
    }
    let racing = s.get("race").is_some();
    if racing
        && (!actions.is_empty() || !serde_json::from_value::<Race>(s["race"].clone())?.valid())
    {
        return Err("Invalid race".into());
    }
    if s["sdk"] == 4 {
        let programs = s["programs"].as_object().ok_or("Expected programs")?;
        if programs.is_empty() || programs.len() > 8 {
            return Err("Program count".into());
        }
        for (key, code) in programs {
            if !(if racing {
                key == "finish"
            } else {
                actions.contains_key(key)
            }) || chamber_core::extension::run(
                code.as_str().unwrap_or_default(),
                (0, 0, 0, 0, 0),
            )
            .is_none()
            {
                return Err("Invalid program".into());
            }
        }
    } else if s.get("programs").is_some() {
        return Err("Expected SDK 4".into());
    }
    Ok(s)
}
fn valid(m: &Value) -> bool {
    let Some(files) = m["project"].as_object() else {
        return false;
    };
    m.as_object().is_some_and(|o| o.len() == 6)
        && matches!(
            m["sky"].as_str(),
            Some("original" | "dawn" | "twilight" | "midnight" | "ice")
        )
        && matches!(
            m["landmark"].as_str(),
            Some("crystal" | "pine" | "tower" | "arch")
        )
        && matches!(m["speed"].as_u64(), Some(60..=140))
        && matches!(m["count"].as_u64(), Some(0..=32))
        && m["color"].as_str().is_some_and(|s| {
            s.len() == 7 && s.starts_with('#') && s[1..].bytes().all(|b| b.is_ascii_hexdigit())
        })
        && files.len() <= 96
        && files.contains_key("release.js")
        && files.contains_key("scene.js")
        && files.iter().all(|(k, v)| {
            v.as_str().is_some_and(|s| !s.trim().is_empty())
                && (k == "server.json"
                    || k.strip_suffix(".js").is_some_and(|n| {
                        n.len() <= 48
                            && n.starts_with(|c: char| c.is_ascii_lowercase())
                            && n.bytes().all(|b| {
                                b.is_ascii_lowercase()
                                    || b.is_ascii_digit()
                                    || b == b'_'
                                    || b == b'-'
                            })
                    }))
        })
        && m["project"].to_string().len() <= 512 * 1024
        && spec(m).is_ok()
}
impl Catalog {
    pub(super) fn edit(&mut self, action: &str, b: &Value, id: &str, v: u64) -> Result<Value> {
        let draft = self
            .db
            .query_row(
                "SELECT job,base,prompt,manifest FROM drafts WHERE world=?",
                [id],
                |r| {
                    Ok((
                        r.get::<_, String>(0)?,
                        r.get::<_, u64>(1)?,
                        r.get::<_, String>(2)?,
                        r.get::<_, Option<String>>(3)?,
                    ))
                },
            )
            .optional()?;
        match action {
            "mcp-directory" => {
                let listed = b["listed"].as_bool().ok_or("Missing listed")?;
                self.db
                    .execute("UPDATE worlds SET listed=? WHERE id=?", params![listed, id])?;
                return Ok(ok(json!({"listed":listed})));
            }
            "mcp-invite" => {
                let ticket = random();
                self.db
                    .execute("DELETE FROM tickets WHERE expires<=?", [now()])?;
                self.db.execute(
                    "INSERT INTO tickets VALUES(?,?,?)",
                    params![digest(&ticket), id, now() + 86400000],
                )?;
                return Ok(ok(json!({"ticket":ticket})));
            }
            "status" => {
                let draft = if let Some((job, base, prompt, text)) = draft {
                    json!({"job":job,"base":base,"prompt":prompt,"manifest":text.map(|s|serde_json::from_str::<Value>(&s)).transpose()?})
                } else {
                    Value::Null
                };
                let history = self
                    .db
                    .prepare("SELECT v FROM versions WHERE world=? ORDER BY v DESC")?
                    .query_map([id], |r| Ok(json!({"version":r.get::<_,u64>(0)?})))?
                    .collect::<rusqlite::Result<Vec<_>>>()?;
                return Ok(ok(
                    json!({"live":self.live(id,v)?,"draft":draft,"history":history}),
                ));
            }
            "start" | "restore" => {
                if draft.is_some() || b["base"] != v {
                    return Ok(bad(409));
                }
                let job = make_id();
                let (prompt, manifest) = if action == "restore" {
                    let old = b["version"]
                        .as_u64()
                        .filter(|n| *n > 0 && *n <= v)
                        .ok_or("Invalid version")?;
                    ("Restore", Some(self.live(id, old)?["manifest"].to_string()))
                } else {
                    (
                        b["prompt"]
                            .as_str()
                            .filter(|s| s.len() <= 16000 && !s.trim().is_empty())
                            .ok_or("Missing prompt")?,
                        None,
                    )
                };
                self.db.execute(
                    "INSERT INTO drafts VALUES(?,?,?,?,?)",
                    params![id, job, v, prompt, manifest],
                )?;
                return Ok(ok(json!({"job":job,"base":v})));
            }
            _ => {}
        }
        let Some((job, base, prompt, text)) = draft else {
            return Ok(bad(409));
        };
        if base != v || b["job"] != job {
            return Ok(bad(409));
        }
        match action {
            "read" if text.is_none() => {
                let mut live = self.live(id, v)?;
                if v == 0 {
                    live["manifest"]["project"] = json!({
       "scene.js":include_str!("../../../client/live/scene.js").replace("../src/release.js","./release.js"),
       "release.js":include_str!("../../../client/src/release.js")});
                }
                return Ok(ok(json!({"live":live,"prompt":prompt,"room":"arena"})));
            }
            "discard" => {
                self.db.execute(
                    "DELETE FROM drafts WHERE world=? AND job=?",
                    params![id, job],
                )?;
            }
            "submit" if text.is_none() && b["manifest"].is_object() => {
                let mut m = b["manifest"].clone();
                m["project"] = b["project"].clone();
                if !valid(&m) {
                    return Ok(bad(400));
                }
                self.db.execute(
                    "UPDATE drafts SET manifest=? WHERE world=? AND job=?",
                    params![m.to_string(), id, job],
                )?;
            }
            "release" if text.is_some() => {
                let manifest: Value = serde_json::from_str(text.as_ref().unwrap())?;
                if !valid(&manifest) {
                    return Ok(bad(400));
                }
                let mut files = manifest["project"].clone();
                files.as_object_mut().unwrap().remove("server.json");
                let tx = self.db.transaction()?;
                tx.execute(
                    "INSERT INTO versions VALUES(?,?,?,?)",
                    params![id, v + 1, text, files.to_string()],
                )?;
                tx.execute(
                    "UPDATE worlds SET version=? WHERE id=? AND version=?",
                    params![v + 1, id, v],
                )?;
                tx.execute(
                    "DELETE FROM drafts WHERE world=? AND job=?",
                    params![id, job],
                )?;
                tx.commit()?;
                let synced = self.rooms.get(id).is_none_or(|channel| {
                    if channel.is_closed() {
                        return true;
                    }
                    let (tx, rx) = std::sync::mpsc::channel();
                    channel
                        .try_send(Event::Release(
                            json!({"version":v+1,"manifest":manifest}),
                            tx,
                        ))
                        .is_ok()
                        && rx.recv_timeout(std::time::Duration::from_secs(2)).is_ok()
                });
                return Ok(ok(json!({"version":v+1,"synced":synced})));
            }
            _ => return Ok(bad(400)),
        }
        Ok(ok(json!({"ok":true})))
    }
}
