# World Agent and World SDK

Choose the workflow for your host:

- **Hosted MCP:** [connect your AI app](https://chamber.gnt.network/mcp) to create worlds and edit private drafts across the worlds you own. See [tools and permissions](MCP.md). No local companion is required.
- **In the game:** open World Agent beside the game and choose Connect MCP or Chamber Cloud. Only the world owner can edit or release the project. A host label or administrator role does not confer authorship.
- **Local editor to portal:** [World MCP import](../apps/world-mcp/README.md) on a compatible portal stages prepared files for a single new world without a Creator pairing. It cannot list or change pre-existing worlds.
- **Independent Core:** use [World MCP](../apps/world-mcp/README.md) with the [operator workflow](SELF_HOST.md). Inspect and stage local files without Codex, or manually generate an edit for a pending job. The portal and its device pairing are not part of this host.
- **Player agent:** to participate instead of editing the game, use the [controller contract](ALPHA.md). It has no creator rights.

## Portal connection

The instructions below are for portals that support the **local Codex companion**. Skip them for [hosted MCP](MCP.md). Use Node 22.13+ and the [official Codex CLI](https://developers.openai.com/codex/cli/) on your own computer. No subscription is needed to play.

1. Open World Agent on a world you own or clone a permitted template. Sign in to the portal. You can open your projects and compose a request before pairing.
2. Run `node scripts/creator.mjs serve https://your-host.example` once per session with your trusted portal origin. Leave the process running. It listens only on 127.0.0.1:47821 (47822 for loopback portal origins) and checks the browser Origin. Local programs are trusted. Only run this for a site you trust to initiate model requests. Stop it with Ctrl+C.
3. Choose **Connect ChatGPT** and allow local network access if prompted. The companion checks the local CLI session and opens the official [ChatGPT sign-in](https://developers.openai.com/codex/auth/) if needed. No provider credentials go to Chamber. **Send** saves the prompt on the host and asks the local companion for one [Codex exec](https://developers.openai.com/codex/noninteractive/) in a temporary workspace. The CLI sends your request, current scene settings and the arena source it reads to OpenAI for inference using your ChatGPT access and limits. No automatic API billing fallback. Only the validated project and settings are submitted back. Pending drafts can be resumed.
4. Check the draft. Arena previews run the edited client with synthetic players, movement and pickups; they cannot move live participants. Other previews show generated scenery. Publish explicitly or discard. World Agent opens beside the live game. Follow-up messages use the previous draft as input; other players see only the published version. Review a previous release to restore its settings as a new version.
5. Disconnect ChatGPT from Connection & access to revoke the Chamber device key. The local companion keeps its own per-origin device key under ~/.chamber-creator with owner-only permissions. Pairing lasts 30 days, one device per account. This is a device link, not proof of a paid subscription. Codex maintains its own credentials. Disconnecting Chamber does not sign out other Codex tools.

The browser talks to a local service, not directly to the model. If the service is unavailable, check the configured origin, local network permission, CLI sign-in and device pairing. Portal clients expect companion protocol 2 with SDK 3 support. The local service is separate from the game host; a working game does not prove creator connectivity.

Each local companion generation runs a fresh CLI session. Follow-ups can reuse draft files, not a persistent model conversation. The assistant does not automatically see the rendered preview or run a two-player game. Test those outcomes before approval.

## Scope
Editable arena projects include scene.js and release.js. The companion writes settings.json separately. Existing protected physics packages and their layout cannot be replaced through this workflow. The companion supplies SDK.md with the state and input contract. The local CLI receives a minimal filesystem profile with writes scoped to this temporary project; no fallback to unrestricted shell access. The device key, server implementation and other worlds are not included. Treat cloned source as untrusted. Review changes before publishing; published client code is readable by admitted players.

## World SDK 2
On Chamber Cloud, each version has a 256 MiB budget for serialized project files
and unique uploaded media combined. Up to 256 source and configuration files
can use 8 MiB of that budget (UTF-8 JSON, including filenames and escaping).
Shared engine files and player saves are separate. Read `worldLimits` from
`@gnt/protocol` or the host's `GET /health` response for limits in bytes.
Independent hosts may have smaller limits or no media service.

### Uploaded media

On Chamber Cloud, attach files in World Agent or use the MCP tools `upload_asset` and
`list_assets`. From a trusted same-origin editor, import `uploadAsset` from
`@gnt/protocol` and call `await uploadAsset(worldId, file.name, file)`.
Owner access is required. This stores a private library item, not a public release.
Never put credentials in the game or submit an entire working directory.

Merge each returned name and SHA-256 hash into the flat JSON object in `assets.json`.
Stage it alongside your JS, preview, then approve publication. World Agent attaches
the references automatically. A clone inherits the published selection only.
Names start with a letter or digit; use letters, digits, underscores or hyphens and
a lowercase extension. Each upload can be up to 16 MiB. A version can reference
128 names; multiple names for identical content count once toward its byte budget.
The private upload library holds up to 1,024 unique files and 1 GiB per world,
including unused uploads. Only referenced files ship with a version. Keep them
small for mobile players: the client downloads them before the first frame.
Use self-contained GLB 2.0 (plain or Meshopt, no external URIs), PNG, JPG/JPEG,
WebP, MP3, WAV or OGG. Audio playback depends on the browser and a user gesture.

```js
// In an editable arena or Lake project; preload before the synchronous render loop.
const {scene: ship, animations} = await worldMedia.model('ship.glb');
const deck = await worldMedia.texture('deck.webp');
const surf = worldMedia.sound('surf.mp3'); // HTMLAudioElement
```

`worldMedia.names`, `.blob(name)` and `.url(name)` expose this version's media
inside the isolated game frame. No unrestricted network access is required.
Built-in clients with appearance-only editing do not support these imports.

### Arena setup
Use flat lowercase JavaScript modules, import three or ./name.js, and preserve the
render/update contract. External URLs and arbitrary npm installs are not supported.
For worlds with custom physics add a world.json file. Example:

```json
{
  "sdk": 2,
  "assets": "none",
  "rules": {"walk": 5, "sprint": 8, "gravity": 20, "jump": 8},
  "colliders": [["cylinder", 6, 2, 4, 1, 2], ["box", -7, 1, 4, 1, 1, 2, 0]]
}
```

Each shape starts with its type and center in XYZ world coordinates. Cylinders
use radius and half-height. Boxes use three half-extents and Y rotation in radians.
The host validates [limits and rules](../packages/protocol/world.js) and runs
a character controller, not user-provided server code. A custom layout replaces
the original obstacles. The client receives the same spec as globalThis.world.
Use control(x,z,fast,jump) from render's second argument for directional intent,
and frame.motion[id] for [height, vx, vz, vy, grounded].
Keep sending held directions every 140ms and send zero on release. The original
move(x,z) still requests a destination. Never trust client coordinates as state.

Hosts supporting the nature catalog provide globalThis.assets.texture, geometry
and material when assets is "nature". No external downloads from game code.
The sandbox receives only the published browser game; owners alone receive
authoring files, draft prompts and version history. Never put secrets in game files.
Hosts with the lunar catalog support dust, dust-n and earth textures.
Legacy rooms without an environment project support only [settings](../packages/protocol/manifest.js).

## World SDK 5

Check the host's advertised server SDKs before editing. For self-hosted 3D
projects use the Rust + Node compatibility host (`CHAMBER_COMPAT=1`);
the native Rust host advertises only SDK 3 and 4. Version numbers are
independent: use `"sdk":5` in `server.json`, keep `world.json` at physics
schema 2 and keep the existing transport. No migration is required to play
an older project. SDK 5 combines SDK 3 rules (including Pulse) with optional
SDK 4 scoring programs and adds server-authoritative character movement.

Keep `scene.js` and `release.js` at the root. Split browser modules across
`client/` and `shared/` using relative imports. Neither folder is private.
The host reads `server.json` and `server/physics.json`; these are excluded
from the player build. The platform runtime is not an editable game file.

For a character arena with `world.json`, start with
`{"sdk":5,"actions":{}}` or preserve the existing actions and change only
the SDK number. Add this optional `server/physics.json` (not for race or orbit):

```json
{
  "airAcceleration": 12,
  "jetpack": {
    "thrust": 20, "maxRiseSpeed": 7, "maxHeight": 24,
    "fuelSeconds": 15, "rechargeSeconds": 30
  }
}
```

Send `control(x,z,fast,jump,thrust)` continuously, even at rest. Jump is a
press; thrust is held. Clear it on release, lost focus and pointer cancellation.
Render the local player's `msg.player?.jetpack` using `active` and normalized
`fuel` (0 to 1). The server owns velocity, collisions, fuel and recharge.

For custom acceleration add a `program`, e.g.
`{"program":{"ay":["if","grounded",0,2],"r0":["add","r0","dt"]}}`.
Outputs are `ax`, `ay`, `az` (each clamped to +/-80) and eight per-player
registers `r0` through `r7`. Expressions read the previous tick's registers,
`grounded`, `fast`, `jump`, `thrust`, `fuel`, `vx`, `vy`, `vz`, `y`, and `dt`.
Use numeric literals or arrays with unary `abs`, binary `add sub mul min max gt lt`
or ternary `if`. The total budget is 96 nodes and depth 10. Server JavaScript
and unrestricted file access are not supported.

In hosted MCP use `review` first, then `stage` the client and physics together
against that base. Use `files` for new or replacement sources and `remove` for
explicit deletions. Inspect the draft before confirming `release`. In World
Agent use the same paths with `edit_files`, preview, then publish. Check the
live version after rejoining; preview movement runs separately from live play.

## World SDK 4

An opt-in extension for server scoring, not arbitrary server scripts.
Use `sdk:4`, an `actions` object and 1-8 hex modules in `programs`.
Keys must match manual actions, or use only `finish` with an ordered race
and empty actions. See [Gate Rush](../examples/gate-rush/server.json).
For harvest, automatic trading and specialized modes keep SDK 3.

The host calls `step(xp, privateScore, sharedScore, xCm, zCm)` with five
i32 inputs from authoritative state. Return an i64 packing the **new**
inventory.score in the high 32 bits and shared.score in the low 32.
Each must be 0..1,000,000,000. A trap, rejected score, failed rule or failed
storage commit cannot award partial progress. Scores precede normal cost
and give rules. No imports, memory, tables, globals, start or floating point.
The interpreter limits modules to 4096 bytes, depth 16 and 10,000 fuel per call.
The host persists shared and private changes together; only the host gets server.json.

Build `cargo build --release --locked -p chamber-core`. Use MCP
`compile_rule` or `target/release/compile-rule < examples/gate-rush/finish.wat`.
Stage only reviewed files. Compilation checks are not a gameplay test.

## World SDK 3

For a two-player gate race, see [Gate Rush](../examples/gate-rush/server.json).
This preset uses built-in Rust/Wasm movement, **no world.json**, and empty
actions. Both accounts send `action('ready')` once. The host starts the clock,
checks gates in order against simulated positions and commits the result with
one win and 100 XP. First ready breaks same-tick ties. Other tabs cannot
take a second seat. A disconnect aborts an unfinished round, not a completed
result. The next round requires two fresh ready actions. The MCP `guide`
documents the input and frame contract. In-progress rounds are not saved.

### Custom actions

Keep the SDK 2 physics file. Add an independent, private `server.json` to the
owner project. This is a bounded rules engine, not a general-purpose backend.

```json
{
  "sdk": 3,
  "harvest": {"give":{"ore":1},"xp":2},
  "actions": {
    "forge":{"cost":{"ore":2},"give":{"cell":1},"xp":5,"shared":{"power":1}},
    "unlock":{"requiresShared":{"power":3},"near":[2,0,3],"once":true,"give":{"key":1}}
  }
}
```

Only a server-observed pickup triggers harvest. From `render(move,{action})`,
call `action('forge')` to request a recipe. Show results from `msg.progress`:
inventory, xp and completed are private to the player, shared is world-wide.
Handle missing progress (spectator, older world). Never send item quantities,
player IDs or coordinates with an action. The server checks input sequence,
release, distance, resources, requirements and cooldown (default 1000 ms).
For different types of collectibles, harvest may be an array of 1 to 24 rewards.
The host chooses the reward using the stable pickup slot modulo array length.
Match the visual to the slot in each gem tuple, not its position in the frame.
Optional `sites` is a flat list of 24, 48, ... up to 192 [x,z] pairs within
+/-47, one point per slot per bank. The server selects a bank per slot at
respawn; render the resulting frame coordinates. Set `pickupSeconds` to an
integer from 1 to 300 to override the physics profile's default respawn.
An action can consume team counters with `spendShared` and cap resulting
counters with `limitShared`. The entire action fails if any limit is exceeded.
See [validation and semantics](../packages/protocol/game.js) for all limits.

For physical interactions, add an ordered `"automatic":["forge"]` list and
put `"near":[2,0,1.8]` on the recipe. Automatic recipes require a nonempty
`cost` or `spendShared`. Only the simulation can trigger them. It checks in
order, applies the first eligible recipe and waits at least 500 ms before
another automatic exchange for that participant. Put bulk trades first.
With `"agents":true`, authorized game agents get their own inventories and
can visit these stations. Controllers see eligible destinations, not rules
or human inventories. This is independent of World Agent editing rights.

A host binds a Game instance to one world and a synchronous load/commit
adapter. Commit the player, any shared changes and pickup checkpoint together.
Multiple tabs have separate bodies but the same authenticated participant key.
Previews use disposable in-memory storage. Publishing changes rules, not saves;
keep existing item identifiers stable. Do not ship server.json in a player
build or a non-owner clone. No database credentials or arbitrary queries are
part of this contract.

### Host-defined modes

Compatible hosts also recognize `mode` in server.json: `pulse` for an arcade match, `relay` for team escort or `orbit` for spaceflight. These modes depend on host implementations and matching client input and rendering. They are not a way to upload arbitrary server JavaScript. Preserve the existing mode and physics file when editing. See the [validation code](../packages/protocol/game.js) and [project guide supplied to Codex](../scripts/edit-project.mjs).

In directional Pulse (actions.manual_aim), optional server.json arrays
`doors` and `medkits` accept up to 32 entries each. Each door is
[x,z,yawRadians,halfWidth] for a 2.6-high opening. Leave the opening clear
in world.json. The host moves two 0.16-deep panels along local X, with
centers at +/-halfWidth*(0.5+fraction). `msg.pulse.doors` reports open
percentages in order. Each medkit zone [x,z,radius] places one shared
ground pickup every 50-70 seconds, restoring up to 40 HP to a living
injured player. `msg.pulse.medkits` contains [x,z] or null per zone.
Include only the rendering geometry in the client; do not expose server.json.

## Failure handling
If CLI generation fails, retry the pending command or discard the draft. A completed job cannot be submitted twice. Use a new edit based on the current draft to revise it. If the version changed, reload before editing. A saved release that could not notify a live room can be picked up on the next connection. A restored version never moves participants back in time.
