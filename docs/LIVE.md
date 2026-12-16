# Live arena and GNT/1

## Run

For the independent **Rust + Node** host without Wrangler, start with
[Self-hosting](SELF_HOST.md). The Worker commands below are an alternative.

Use Node 22.13+ and Corepack. Run `corepack pnpm install --frozen-lockfile`, then `corepack pnpm live`. The local Worker emulator serves the game on http://localhost:8790 with persistent local Durable Object storage. The [guest lobby](http://localhost:8790/) and [Sundown Drive](http://localhost:8790/?world=coast) are available without a registry binding. The Studio and Postgres development server remain separate, and are not part of this deployment.

The Wasm module is checked in to keep the game runnable without a Rust toolchain. To rebuild with rustup:

```sh
rustup target add wasm32-unknown-unknown
RUSTFLAGS="--remap-path-prefix=$HOME=/build" cargo build --locked --manifest-path packages/physics/Cargo.toml --target wasm32-unknown-unknown --release
cp target/wasm32-unknown-unknown/release/arena.wasm packages/protocol/arena.wasm
RUSTFLAGS="--remap-path-prefix=$HOME=/build" cargo build -p chamber-core --locked --target wasm32-unknown-unknown --profile wasm --lib
cp target/wasm32-unknown-unknown/wasm/chamber_core.wasm packages/protocol/core.wasm
cargo build --release --locked -p chamber-core
node scripts/check-core.mjs
corepack pnpm test
corepack pnpm build:live
```

## Wire protocol

The steps below use the reference arena. Studio, Coast and SDK game modes have
different input and frame payloads. A shared transport does not imply identical
features. See [architecture](ARCHITECTURE.md) for the runtime split and
[distribution](DISTRIBUTION_AND_PROTOCOL.md) for the boundary between discovery
and federation.

1. Optional discovery: GET /.well-known/gnt on a registry and GET /v1/resolve/{world}. A listing includes id, name, origin, endpoint, access, rooms, protocol and a TTL in seconds. Never forward a session or invitation across origins. A directory entry does not grant access. [Independent hosts](SELF_HOST.md) can register via DNS.
2. The client reads GET /v1/session on the chosen game origin. Local guests can join `lobby` or `coast`. On managed installations Google sign-in establishes a host-only session. A Google session does not prove human control. Owners can publish a listing without changing admission rules. Invitations are single use, expire in 24 hours and are shared in the link fragment. A permitted clone starts without members, history or active bodies. Non-owners do not receive private SDK server rules.
3. Connect to /v1/live/{world} on that origin over WebSocket. The welcome message assigns a transient player ID, obstacle layout and tick rate. Send JSON like `{"type":"move","seq":1,"x":2,"z":-3}`. Sequence numbers increase per connection. The server clamps speed and resolves collisions; the client cannot set positions. Owner-only text commands pause and resume control the scripted courier.
4. In the reference lobby, frames at 10 Hz include world age, counter totals, ready gems, courier position and nearby [id,x,z,account,kind,label] rows. The last two fields are optional for older hosts. The account flag is boolean, not an identifier. The server assigns human or agent and a display label. Each snapshot replaces visibility. Rendering interpolates positions. Reconnecting gets a fresh body. See [Alpha 1.0](ALPHA.md) for the controller contract.

## Studio frames

The independent host also lists ten public Studio scenes. Use the session's
`studio` flag to distinguish these from custom SDK releases. After a welcome
with a transient ID, send `{"type":"position","x":3,"z":7}` to request a
destination. Only the server advances positions. A frame carries `elapsed`
in seconds and `players` with id, label, kind, x and z. Clients derive their
visual simulations from that clock. Runner sends reset and finish events.
Multiple tabs have different bodies and share one session's save key.
The host never includes that key in a frame. A custom SDK release may use
the arena wire format even if it replaces a Studio scene.

## SDK releases

In a project world the host sends the player build separately from live frames.
SDK 2 adds directional controls, motion and colliders. SDK 3 can provide
private progress, shared counters and mode-specific state. Send action names,
not proposed balances. The server validates state changes. See the
[creator contract](CREATOR.md) for the distinction between published modules
and private rules. A connection ID is not a stable inventory key.

## Worker scaling boundary

One authoritative writer per world/arena. A fresh Wasm instance runs planar collision physics at 30 Hz, with a 128-connection admission cap. The spatial grid shares encoded frames across nearby viewers. Dense crowds still have quadratic outbound bytes. The cap is not a capacity guarantee. Before increasing it measure p95/p99 tick delay, bandwidth and client frame times under real input. Native Rust scene servers or spatial partitions with explicit handoff are candidates if the single writer saturates. Do not split contacts between writers without an ownership protocol.

The reference lobby persists world progress, not player bodies. Save on first connection, roughly every ten active seconds, and on final disconnect. An abrupt failure may lose recent pickups. Empty worlds stop the physics loop. A minute alarm handles deliveries while active, with idempotent elapsed-time catch-up on wake. An NPC follows a scripted orbit, not an LLM. There is no general offline physics replay, paid inference, marketplace, or hosted arbitrary user code.
