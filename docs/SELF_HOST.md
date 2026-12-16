# Chamber Core 1.0: self-hosted multiplayer

Use this path for the independent engine described in [Chamber Vision](VISION.md).
You can play and publish your own files without a managed account or AI service.
The [managed controller workflow](ALPHA.md) is separate.

Use Node 22.13+, Corepack, rustup (pinned toolchain) and a C toolchain. Install once with
`corepack pnpm install --frozen-lockfile`, then run `corepack pnpm selfhost` from
the checkout. The first build fetches dependencies. Runtime does not require a
cloud service. Keep the checkout, node_modules and dist-live alongside the server.
If relocating a built binary, set CHAMBER_SERVER_DIR to the absolute apps/server path.

| Component | Boundary |
| --- | --- |
| Rust / Axum | HTTP, static game client, origin checks, WebSocket upgrades, limits and routing |
| Native lobby | One Rapier thread, 30 Hz ticks, 10 Hz cell snapshots, server-authoritative pickup, 128 sockets |
| Node SDK process | Bounded private pipe, shared SDK rules, host-owned Rapier 3D, city and ten Studio simulations. No user module execution on the server. |
| SQLite | Native lobby checkpoint, catalog with grants to browser sessions, separate progress files per SDK world |
| Client | Three.js; custom releases run in an opaque iframe. Only the player build is sent; server.json stays on the host. |

## Native runtime

Use a **separate data directory**: `CHAMBER_DATA=.chamber-native corepack pnpm selfhost:native`.
Node builds the client and runs MCP, but the resulting `target/release/chamber-host`
embeds the client and runs without Node or a checkout. The binary defaults to
native; the original `selfhost` command explicitly sets `CHAMBER_COMPAT=1`.
Keep owner.json and the SQLite files together outside any public directory.
Do not alternate backends over a live database or assume a migration.

Supported: guest lobby, ten Studio scenes, owner grants, one-use invites,
versioned custom arena releases with manual SDK 3 actions, ordered races and
[SDK 4 scores](CREATOR.md#world-sdk-4). Each active custom room has a thread
and SQLite file. Client modules are served as supplied: never put secrets
in JS or comments. The native host does not run a JS bundler or syntax checker.
Use compatibility mode for Coast, world.json physics, automatic recipes,
custom pickup tables and specialized match modes.

From the repository root after installing dependencies:

```sh
corepack pnpm build:live
cargo build --workspace --locked --release
cargo test --workspace --locked --release
node scripts/check-core.mjs
node apps/server/e2e.mjs --native
node apps/server/e2e.mjs
node apps/server/matrix.mjs 30
```

The matrix starts fresh loopback hosts for 2, 16, 32, 64 and 128 clients
in two layouts. Duration is seconds per case. Frame intervals are not input
latency, graphics FPS, Worker throughput or proof of a sustained capacity.

## Run and verify

- Open http://127.0.0.1:8800/ and http://127.0.0.1:8800/?world=coast.
  The built-ins accept guests; custom worlds require invitations. Use the exact origin.
  Studio scenes are available in the world picker: meadow, moon, greece, runner,
  microworld, cosmos, waves, decay, pendulum and field. These are the original
  public simulations, not copies of private SDK games with similar names.
  Each tab has its own body. Studio stores the last remaining body's position
  per session on disconnect, except in Runner which always starts a fresh race.
- Build with `corepack pnpm build:live` and
  `cargo build --release --locked --manifest-path apps/server/Cargo.toml`.
  Run `node apps/server/e2e.mjs` for an isolated two-client run and restart.
- Against an otherwise empty, local instance: `node apps/server/load.mjs 8800 lobby 128`
  or `node apps/server/load.mjs 8800 coast 24`. These are six-second loopback
  frame interval and payload measurements, not WAN latency or a capacity SLA.

## Ownership and publication

This is a single-operator server. The first launch creates .chamber/owner.json
(mode 0600). Keep the data directory private, outside static assets, backed up
and out of version control. Never send the key to a game or put it in a URL.
The key authenticates the operator for **all** custom worlds on that instance.
Only configure it on a trusted machine; scope=new narrows a grant but is not
a sandbox against anyone with filesystem access to the key. Rotate the key
by stopping the server and moving owner.json to secure offline storage before
restarting. Short-lived MCP grants are memory-only.

Run a [World MCP](../apps/world-mcp/README.md) stdio server with the local owner file:

```sh
CHAMBER_OWNER_FILE="$PWD/.chamber/owner.json" node apps/world-mcp/server.js http://127.0.0.1:8800 "$PWD/apps/alpine" new
```

1. Configure the same command and environment in your MCP client. Call login,
   worlds and create. Use owned instead of new to revisit an existing world.
   Built-in scenes cannot be edited by MCP.
2. For the alpine example, inspect entry=race.js, length=404, width=20.
   Stage the returned fingerprint with the same settings, world, base=0 and
   a note. Review the draft and release with the exact job and confirm=true.
3. Alternatively call request_edit with world, base, prompt. Run
   `CHAMBER_OWNER_FILE="$PWD/.chamber/owner.json" node scripts/creator.mjs generate http://127.0.0.1:8800 WORLD JOB`
   on a computer with Codex CLI and an active ChatGPT login. This requires
   external inference, not an account with the game platform. Review before release.
4. Use invite for each player, including the operator. Open the returned
   single-use link within 24 hours. Browser progress follows the host-only
   session cookie (30 days); clearing it loses access. This is not verified
   Google identity or cross-device sync. Directory listing never grants play.
5. Publish a new version to update active clients. Restore an old version
   as a new draft. Logout revokes that MCP grant. Browser code is visible
   to players; do not embed secrets. This host accepts SDK 2 assets:none
   and SDK 3 rules, including pulse, relay and orbit with world.json.
   Hosted art packs, managed accounts, the web editor and controller service
   are not bundled. Authoritative scoring for a custom game requires server rules.

## Network and DNS discovery

Default CHAMBER_BIND is 127.0.0.1:8800. Set CHAMBER_DATA to a private persistent
directory. Use one process per directory. Put an HTTPS reverse proxy with
rate limits in front of loopback for remote play, preserve Host, Origin and
WebSocket upgrades, and set CHAMBER_ORIGIN=https://play.example.org **before**
first launch. Rust serves plain HTTP, not TLS. Do not expose the origin port.
Use a separate trusted origin for every installation.

1. Direct discovery: GET /.well-known/gnt lists public IDs; GET /v1/resolve/{world}
   returns the host and websocket endpoint. IDs are local to the origin.
2. To opt into a compatible registry publish a DNS TXT record at
   _gnt.play.example.org with value `gnt/1 origin=https://play.example.org`.
   Replace the domain in both places. Do not include paths or ports.
3. Read the registry's /.well-known/gnt hosts template. GET
   /v1/hosts/play.example.org resolves the opt-in to the host discovery URL.
   The registry does not proxy the game or index the host as an official world.
   DNS registration proves neither uptime nor trustworthiness. Remove the TXT
   record to opt out after DNS and resolver caches expire. Never forward session
   cookies, invites, owner keys or account tokens to discovered origins.
