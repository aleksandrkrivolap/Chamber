//! Private, bounded NDJSON pipe to the existing SDK mode implementations.
use super::{drive, Event, Peer, WebSocket};
use serde_json::{json, Value};
use std::process::Stdio;
use std::{collections::HashMap, path::Path, time::Duration};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    process::Command,
    sync::{mpsc, oneshot},
    time::timeout,
};

struct Rpc(Value, oneshot::Sender<Value>);
pub struct Bridge {
    rpc: mpsc::Sender<Rpc>,
    events: mpsc::Sender<Event>,
}
impl Bridge {
    pub async fn start(root: &Path, data: &Path, origin: &str) -> std::io::Result<Self> {
        let mut child = Command::new("node")
            .arg(root.join("sdk.mjs"))
            .arg(data)
            .arg(origin)
            .current_dir(root)
            .env_clear()
            .env("PATH", std::env::var_os("PATH").unwrap_or_default())
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .kill_on_drop(true)
            .spawn()?;
        let mut input = child.stdin.take().unwrap();
        let mut lines = BufReader::new(child.stdout.take().unwrap()).lines();
        if lines.next_line().await?.as_deref() != Some("ready") {
            return Err(std::io::Error::other("SDK runtime failed to start"));
        }
        let (rpc, mut calls) = mpsc::channel::<Rpc>(32);
        let (events, mut stream) = mpsc::channel::<Event>(2048);
        tokio::spawn(async move {
            let mut peers: HashMap<u64, Peer> = HashMap::new();
            let mut pending = HashMap::<u64, oneshot::Sender<Value>>::new();
            let mut serial = 0u64;
            let (writes, mut queue) = mpsc::channel::<String>(512);
            tokio::spawn(async move {
                while let Some(s) = queue.recv().await {
                    if input.write_all(s.as_bytes()).await.is_err() {
                        break;
                    }
                }
            });
            loop {
                let msg = tokio::select! {
                Some(Rpc(req,response))=calls.recv()=>{
                pending.retain(|_,r|!r.is_closed());
                if pending.len()>=64{continue}
                serial+=1;pending.insert(serial,response);
                json!({"rpc":serial,"req":req})
                }
                Some(ev)=stream.recv()=>match ev{
                Event::Release(..)=>continue,
                Event::Join(id,peer,meta)=>{peers.insert(id,peer);json!({"join":id,"meta":meta})},
                Event::Input(id,data)=>json!({"input":id,"data":data}),
                Event::Leave(id)=>{peers.remove(&id);json!({"leave":id})}
                },
                line=lines.next_line()=>{
                let Ok(Some(line))=line else{break};
                // High frequency frames carry an integer prefix, not a second JSON encoding.
                let Some((head,body))=line.split_once(' ')else{break};
                if let Some(tag)=head.strip_prefix('r'){
                if let Ok(n)=tag.parse::<u64>(){
                if let Some(reply)=pending.remove(&n){if let Ok(v)=serde_json::from_str(body){let _=reply.send(v);}}
                }
                }else if let Ok(id)=head.parse::<u64>(){
                if body.is_empty(){peers.remove(&id);}else if let Some(peer)=peers.get(&id){let _=peer.try_send(body.to_owned().into());}
                }
                continue
                }
                };
                if writes.send(format!("{msg}\n")).await.is_err() {
                    break;
                }
            }
            eprintln!("SDK process unavailable; restart the host");
            drop(child);
        });
        Ok(Self { rpc, events })
    }
    pub async fn call(&self, value: Value) -> Result<Value, ()> {
        let (tx, rx) = oneshot::channel();
        self.rpc.try_send(Rpc(value, tx)).map_err(|_| ())?;
        timeout(Duration::from_secs(8), rx)
            .await
            .map_err(|_| ())?
            .map_err(|_| ())
    }
    pub async fn play(&self, socket: WebSocket, id: u64, world: String, session: String) {
        drive(
            socket,
            id,
            self.events.clone(),
            json!({"world":world,"session":session}).to_string(),
        )
        .await;
    }
}
