mod bridge;
mod lobby;
mod native;
include!(concat!(env!("OUT_DIR"), "/assets.rs"));
use axum::{
    extract::{
        ws::{Message, Utf8Bytes, WebSocket},
        DefaultBodyLimit, Path, State, WebSocketUpgrade,
    },
    http::{
        header::{COOKIE, HOST, ORIGIN, SET_COOKIE},
        HeaderMap, StatusCode, Uri,
    },
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    env,
    net::SocketAddr,
    path::PathBuf,
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc,
    },
    time::{Duration, Instant},
};
use tokio::{
    sync::{mpsc, Semaphore},
    time::timeout,
};
use tower_http::services::{ServeDir, ServeFile};
use uuid::Uuid;

type Peer = mpsc::Sender<Utf8Bytes>;
enum Event {
    Release(Value, std::sync::mpsc::Sender<()>),
    Join(u64, Peer, String),
    Leave(u64),
    Input(u64, String),
}
struct Host {
    origin: String,
    lobby: mpsc::Sender<Event>,
    sdk: Backend,
    clients: Arc<Semaphore>,
    next: AtomicU64,
}
enum Backend {
    Native(native::Native),
    Compatibility(bridge::Bridge),
}
impl Backend {
    async fn call(&self, v: Value) -> Result<Value, ()> {
        match self {
            Self::Native(n) => n.call(v).await,
            Self::Compatibility(b) => b.call(v).await,
        }
    }
    async fn play(&self, s: WebSocket, id: u64, w: String, key: String) {
        match self {
            Self::Native(n) => n.play(s, id, w, key).await,
            Self::Compatibility(b) => b.play(s, id, w, key).await,
        }
    }
}
type Shared = Arc<Host>;
fn error(code: StatusCode) -> Response {
    (code, Json(json!({"error":code.to_string()}))).into_response()
}
fn token(h: &HeaderMap) -> Option<&str> {
    h.get(COOKIE)?
        .to_str()
        .ok()?
        .split(';')
        .find_map(|v| v.trim().strip_prefix("gnt_session="))
        .filter(|v| v.len() == 64 && v.bytes().all(|b| b.is_ascii_hexdigit()))
}
fn digest(s: &str) -> String {
    format!("{:x}", Sha256::digest(s.as_bytes()))
}
fn header<'a>(h: &'a HeaderMap, k: &str) -> &'a str {
    h.get(k).and_then(|v| v.to_str().ok()).unwrap_or_default()
}
fn same_origin(h: &HeaderMap, s: &Host) -> bool {
    h.get(ORIGIN).is_some_and(|v| v == s.origin.as_str())
        && h.get(HOST)
            .is_some_and(|v| v == s.origin.split_once("://").unwrap().1)
}
async fn api(
    State(s): State<Shared>,
    uri: Uri,
    h: HeaderMap,
    body: Option<Json<Value>>,
) -> Response {
    let path = uri.path();
    let public =
        matches!(path, "/v1/session" | "/.well-known/gnt") || path.starts_with("/v1/resolve/");
    if !public && !same_origin(&h, &s) {
        return error(StatusCode::FORBIDDEN);
    }
    let cookie = token(&h);
    let mut req = json!({"path":path,"body":body.map(|j|j.0),"session":cookie.map(digest)});
    if path.starts_with("/v1/creator/") {
        req["auth"] = json!(header(&h, "authorization")
            .strip_prefix("Bearer ")
            .map(digest));
        req["device"] = json!(h
            .get("x-gnt-creator")
            .and_then(|v| v.to_str().ok())
            .map(digest));
    }
    let Ok(result) = s.sdk.call(req).await else {
        return error(StatusCode::SERVICE_UNAVAILABLE);
    };
    let code = result["status"].as_u64().unwrap_or(200) as u16;
    let mut response = (
        StatusCode::from_u16(code).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR),
        Json(&result["body"]),
    )
        .into_response();
    response
        .headers_mut()
        .insert("cache-control", "no-store".parse().unwrap());
    if path == "/.well-known/gnt" || path.starts_with("/v1/resolve/") {
        response
            .headers_mut()
            .insert("access-control-allow-origin", "*".parse().unwrap());
    }
    if path == "/v1/session" && cookie.is_none() {
        let key = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
        let secure = if s.origin.starts_with("https:") {
            "; Secure"
        } else {
            ""
        };
        response.headers_mut().insert(
            SET_COOKIE,
            format!(
                "gnt_session={key}; HttpOnly; SameSite=Strict; Max-Age=2592000; Path=/{secure}"
            )
            .parse()
            .unwrap(),
        );
    }
    response
}
async fn upgrade(
    State(s): State<Shared>,
    Path(world): Path<String>,
    h: HeaderMap,
    ws: WebSocketUpgrade,
) -> Response {
    if !same_origin(&h, &s) {
        return error(StatusCode::FORBIDDEN);
    }
    let Ok(permit) = s.clients.clone().try_acquire_owned() else {
        return error(StatusCode::SERVICE_UNAVAILABLE);
    };
    let session = token(&h).map(digest).unwrap_or_default();
    if world != "lobby"
        && (world != "coast" || matches!(s.sdk, Backend::Native(_)))
        && (session.is_empty()
            || !s
                .sdk
                .call(json!({"path":"admit","world":world,"session":session}))
                .await
                .is_ok_and(|r| r["body"] == true))
    {
        return error(StatusCode::FORBIDDEN);
    }
    ws.max_message_size(1024)
        .max_frame_size(1024)
        .on_upgrade(move |socket| async move {
            let _permit = permit;
            let id = s.next.fetch_add(1, Ordering::Relaxed);
            if world == "lobby" {
                drive(socket, id, s.lobby.clone(), session).await
            } else {
                s.sdk.play(socket, id, world, session).await
            }
        })
}
async fn drive(socket: WebSocket, id: u64, tx: mpsc::Sender<Event>, identity: String) {
    let (peer, mut frames) = mpsc::channel(8);
    if tx.send(Event::Join(id, peer, identity)).await.is_err() {
        return;
    }
    let (mut sink, mut stream) = socket.split();
    let mut start = Instant::now();
    let mut rate = 0;
    loop {
        tokio::select! {
        msg=stream.next()=>match msg{
        Some(Ok(Message::Text(line)))=>{
        if start.elapsed()>=Duration::from_secs(1){start=Instant::now();rate=0}
        rate+=1;
        if rate>120||line.len()>512||tx.try_send(Event::Input(id,line.to_string())).is_err(){break}
        }
        Some(Ok(Message::Ping(_)|Message::Pong(_)))=>continue,
        _=>break
        },
        next=frames.recv()=>{
        let Some(data)=next else {break};
        if !matches!(timeout(Duration::from_secs(3),sink.send(Message::Text(data))).await,Ok(Ok(()))){break}
        }
        }
    }
    let _ = tx.send(Event::Leave(id)).await;
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    let addr: SocketAddr = env::var("CHAMBER_BIND")
        .unwrap_or_else(|_| "127.0.0.1:8800".into())
        .parse()?;
    let listener = tokio::net::TcpListener::bind(addr).await?;
    let origin = env::var("CHAMBER_ORIGIN")
        .unwrap_or_else(|_| format!("http://{}", listener.local_addr().unwrap()));
    let url: Uri = origin.parse()?;
    if !matches!(url.scheme_str(), Some("http" | "https"))
        || url.authority().is_none()
        || url.path() != "/"
        || url.query().is_some()
        || origin.ends_with('/')
        || (!addr.ip().is_loopback() && url.scheme_str() != Some("https"))
    {
        return Err("use a canonical HTTPS origin for remote serving".into());
    }
    let data = PathBuf::from(env::var("CHAMBER_DATA").unwrap_or_else(|_| ".chamber".into()));
    std::fs::create_dir_all(&data)?;
    let data = std::fs::canonicalize(data)?;
    let compatibility = env::var("CHAMBER_COMPAT").as_deref() == Ok("1");
    let root = env::var_os("CHAMBER_SERVER_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(env!("CARGO_MANIFEST_DIR")));
    let dist = root.join("../client/dist-live");
    if compatibility
        && (!dist.join("index.html").exists() || data.starts_with(dist.canonicalize()?))
        || !compatibility && asset("/index.html").is_none()
    {
        return Err("build:live first and store data outside dist-live".into());
    }
    let state = Arc::new(Host {
        origin: origin.clone(),
        lobby: lobby::start(&data.join("arena.sqlite"))?,
        sdk: if compatibility {
            Backend::Compatibility(bridge::Bridge::start(&root, &data, &origin).await?)
        } else {
            Backend::Native(native::Native::start(&data, &origin)?)
        },
        clients: Arc::new(Semaphore::new(512)),
        next: AtomicU64::new(1),
    });
    let app = Router::new()
        .route(
            "/health",
            get(move || async move {
                let (runtime, sdk): (&str, &[u8]) = if compatibility {
                    ("rust+node", &[3, 4, 5])
                } else {
                    ("rust", &[3, 4])
                };
                Json(json!({"protocol":"gnt/1","hz":30,"runtime":runtime,"sdk":sdk}))
            }),
        )
        .route("/.well-known/gnt", get(api))
        .route("/v1/resolve/{world}", get(api))
        .route("/v1/session", get(api))
        .route("/v1/live/{world}", get(upgrade))
        .route("/v1/environment", post(api))
        .route("/v1/creator/{action}", post(api))
        .route("/v1/join", post(api));
    let app = if compatibility {
        app.route_service(
            "/environment-three.js",
            ServeFile::new(root.join("../client/node_modules/three/build/three.module.min.js")),
        )
        .route_service("/play", ServeFile::new(dist.join("index.html")))
        .route_service(
            "/models/AgentPrefab01.glb",
            ServeFile::new(root.join("../client/public/models/AgentPrefab01.glb")),
        )
        .fallback_service(ServeDir::new(dist))
    } else {
        app.fallback(get(|uri: Uri| async move {
            let path = match uri.path() {
                "/" | "/play" => "/index.html",
                p => p,
            };
            match asset(path) {
                Some((mime, bytes)) => ([("content-type", mime)], bytes).into_response(),
                None => error(StatusCode::NOT_FOUND),
            }
        }))
    };
    let app = app
        .layer(DefaultBodyLimit::max(600 * 1024))
        .with_state(state);
    println!("Chamber listening at {origin}");
    axum::serve(listener, app).await?;
    Ok(())
}
