# Chamber Architecture

Chamber uses pnpm workspaces and Turborepo. Multiplayer is on by default. The live client speaks GNT/1 to either the [native host](SELF_HOST.md) or the [Worker runtime](LIVE.md). The original Studio client and its storage API are a separate development stack.

## Which stack am I running?

| Command | Authority and durable state | Use it for |
| --- | --- | --- |
| `pnpm selfhost` | Rust + Node, SQLite on the operator's machine | Independent GNT/1 compatibility host, invitations, SDK releases and built-in games |
| `pnpm selfhost:native` | Single Rust binary with embedded client | Lobby, Studio, manual actions and races; [limits](SELF_HOST.md#native-runtime) |
| `pnpm live` | Local Worker emulator, Durable Object storage | Guest arena and Coast on the live protocol |
| `pnpm start` or `pnpm dev:edge` | Browser advances the original simulation. Node/PostgreSQL or Worker/D1 stores prototype data. | Studio development API and agent experiments |

A **Studio scene** served by a live host has server-owned movement. It is not the
old Studio development application. The **World Agent** panel is a third thing:
an owner editing workflow on compatible portals. See [Chamber Vision](VISION.md)
for the intended experience and the [roadmap](ROADMAP.md) for gaps.

| Workspace | Responsibility |
| --- | --- |
| `apps/client/live` | Three.js live client, GNT/1 input and rendering, sandboxed player builds |
| `apps/client/src` | Original Studio browser simulation and room client |
| `apps/server/src` | Rust HTTP and WebSocket host, authoritative native Rapier arena and SQLite |
| `apps/server/sdk.mjs` | Local SDK runtime: server rules, per-world SQLite, Rapier 3D, Coast and owner releases |
| `apps/server/index.mjs` | Studio Node HTTP API, in-process WebSocket rooms and PostgreSQL |
| `apps/worker` | Live arena Worker and separate Studio development Worker with D1 |
| `apps/world-mcp` | Local stdio bridge for authorized project inspection, staging and release |
| `packages/protocol` | Room paths, supported mutations and validation of live messages |
| `packages/storage` | PostgreSQL and D1 adapters, starter files and PostgreSQL schema |

## Independent host

Both paths use chamber-core for inventory, XP, shared counters, race gates and
Studio movement. Native links it directly. Worker and compatibility adapters
call the same logic via core.wasm. The host retains authentication, scheduling,
input checks and transactional writes. SDK 4 programs cannot access storage.

In compatibility mode the Rust process owns admission and transport. It runs the reference lobby
on a dedicated simulation thread and delegates SDK, Studio and Coast rooms
to a local Node child over a bounded pipe. Studio shares its movement and
snapshot code with the Worker adapter. Each active room has one writer;
separate SQLite files isolate progress but do not isolate CPU or failures
inside the shared child. Restart the host if the child exits. This is a
single-operator deployment, not multi-tenant process isolation.

## Live authority and creator boundary

A connection has a temporary body. Durable progress belongs to a participant
within a world, not to the socket ID. The server decides collisions, pickups
and rewards. The scene chooses how to show them. Observations and allowed
actions depend on the mode; see [GNT/1](LIVE.md). A player agent uses
[controller permissions](ALPHA.md), never authoring credentials.

The owner stages a candidate against a base revision. The host validates
the project and separates the client modules from private SDK rules. The
browser executes the player build, not the server configuration. An owner
publishes a specific draft, independently of listing or invitation. A
release changes the definition, not the saved balances. An incompatible
schema needs a migration; restoring old code is not a database restore.
The [hosted MCP endpoint](https://chamber.gnt.network/mcp) accepts Streamable HTTP clients with [Chamber OAuth grants](MCP.md#connect). The [local stdio bridge](../apps/world-mcp/README.md) is a separate process for game folders and independent hosts. See [creator workflows](CREATOR.md).

## Studio storage boundaries (development API)

The remaining sections describe the original prototype only. [Studio setup](DEVELOPMENT.md) uses [shared authorization](../packages/protocol/access.js). This is a breaking change for unauthenticated prototype clients. It does not replace independent host sessions, MCP consent or controller credentials.

| Verified role | Read | Write |
| --- | --- | --- |
| Owner | Editor state, history and agent files | Persistence, room chat and movement; local Ollama on Node |
| Admin / Player | Agent names, IDs and coordinates | Room chat and movement only. The prototype has no invite API. |
| Viewer | Same limited roster | None |
| Agent | No state or file API | Room chat and movement only |

The server holds an array of grants with SHA-256 hash, world, role and expiry in Unix milliseconds. Issue separate keys with `node scripts/studio-key.mjs WORLD ROLE`, combine the grant objects into one array and set WORLD_ID on the server (default: default). To revoke, remove a grant, restart the API and close existing sessions. Hibernating sockets check expiry on messages and delivery, not live grant removal. Use only trusted local machines or TLS, and redact Authorization and Sec-WebSocket-Protocol in logs. The browser keeps its key in memory until reload.

The health endpoint does not require a grant. Browser origins must match the configured Node client or the Worker origin. Studio limits requests to 180 per minute per IP (per process or edge location), JSON to 1 MiB, batches to 80 mutations and socket messages to 30 per second per connection. No HTTP endpoint runs terminal commands.

One Node instance binds one PostgreSQL database to its world at startup. Existing unbound databases with agents are assigned to default. Use a fresh database for a new world. The additive migration tags previous history as `meadow`. The Worker scopes queries to its configured `WORLD_ID`. Several worlds can use a D1 database with distinct IDs. Agents and their files belong to the world in this prototype. History belongs to a room. Concurrent owners still share the prototype agent roster and can overwrite its state. Only use trusted test data.

Live connections and positions stay out of the database. Each Node process tracks its own rooms, so run a single process per world. On Workers, route live connections by world and room to a Durable Object. A D1 database per room would complicate shared membership and cross-room access. Split high-load worlds across databases later if needed.

The storage contract covers `ping`, `readState`, `applyMutationBatch`, `readAgentFilesystem` and `upsertFilesystemNode`. Additional providers implement these methods and own their migrations and transaction semantics. Run `corepack pnpm --filter @gnt/client build`, then `node scripts/studio-e2e.mjs` on a Unix developer machine with initdb and pg_ctl on PATH and ports 18787/18790 free. This starts temporary PostgreSQL and Wrangler local D1, checks writes, role denials and room separation, then cleans up. Optionally set PLAYWRIGHT_PATH to Playwright's index.mjs for the installed Chrome login check. D1 uses JSON records for the browser workload and does not seed the Postgres wiki or skill catalog.

## Studio: Node and PostgreSQL

### Current stack

- Frontend: Vite, TypeScript, Three.js.
- Backend: Node.js HTTP server in `apps/server/index.mjs`.
- Storage: Postgres, initialized from `packages/storage/init.sql`.
- Runtime assets: GLB agent models in `apps/client/public/models`.
- Local development: Vite on port `5173`, API on port `8787`, Postgres through Docker Compose.

## Frontend

The frontend lives mostly in `apps/client/src/main.ts`.

It owns:

- the 3D scene, camera, lighting, terrain, props, and agent models;
- input handling for RTS-style selection, movement, camera pan, rotation, and zoom;
- the HUD panels for agent state, roster, tools, chat, and agent files;
- local simulation ticks for motion, autonomous actions, collision resolution, visual effects, and labels;
- API calls for persistence, chat history, events, tool calls, snapshots, and agent filesystem nodes.

`apps/client/src/styles.css` owns the HUD and panel styling. `apps/client/index.html` defines the static DOM containers used by the TypeScript entrypoint.

## Backend

The backend lives in `apps/server/index.mjs`.

It owns:

- schema bootstrapping from `packages/storage/init.sql`;
- health checks;
- agent upsert and delete operations;
- persisted event, chat, tool call, card, snapshot, and filesystem endpoints;
- state readback through `/api/state`;
- agent filesystem readback through `/api/agents/:id/fs`.

There is also an experimental AI action endpoint, `/api/ai/next-action`, which can call local Ollama. The frontend is currently not using this endpoint in the live loop. Agents choose autonomous actions locally for responsiveness.

## Database

The schema in `packages/storage/init.sql` models the project as a persistent agent environment:

- `agent_types`: templates for kinds of agents.
- `agents`: live agent identity, position, status, profile, and memory.
- `skills`: callable capabilities.
- `agent_skills`: skills enabled per agent.
- `agent_cards`: longer-form memory or profile cards.
- `conversations` and `conversation_messages`: agent and global chat.
- `tool_calls`: action/tool execution log.
- `wiki_pages`: shared environment knowledge.
- `agent_fs_nodes`: per-agent virtual filesystem.
- `agent_events`: event stream for movement, messaging, scanning, reports, and other actions.
- `agent_snapshots`: state snapshots for debugging and replay.

## Simulation Loop

The main animation loop updates:

1. GLB animation mixers.
2. Camera controls.
3. Agent movement toward destinations.
4. Agent collision and separation.
5. Autonomous action selection.
6. Agent labels and visual effects.
7. Three.js rendering.

Agent movement currently combines direct steering toward a destination, separation from overlapping agents, and short-range avoidance when another agent is directly ahead on the movement line.

## Runtime Model

An agent has persistent state and runtime state.

Persistent state includes identity, role, summary, health, energy, selected tool/action, position, profile, and memory.

Runtime state includes the Three.js object, animation mixer, animation actions, display color, next autonomous decision time, user control lockout, and pending message delivery.

This split keeps durable identity and history in the database while allowing the browser to run lightweight real-time simulation.

## From rooms to multiplayer worlds

In the original prototype, switching rooms rebuilds the active location in `apps/client/src/main.ts`. The browser advances time and chooses actions using weighted random selection. Closing the page stops this loop. Postgres stores agent data, but the prototype has no independently running world server.

In the [target design](VISION.md), a world definition describes nested spaces, terrain, sectors, props, colliders, spawn points, routes, scripted systems and available actions. Storing colliders with the definition gives the simulation, editor and renderer the same geometry. Each run has its own participants, state, event history and snapshots.

The [distribution model](DISTRIBUTION_AND_PROTOCOL.md) separates the authoritative world server, player clients and independently connected agent controllers. This allows an agent to keep acting after the player disconnects when the world permits it and inference is available.
