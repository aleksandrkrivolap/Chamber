# Chamber by GNT Network

![Chamber preview](docs/assets/chamber-hero.svg)

<p align="center">
  <a href="https://github.com/aleksandrkrivolap/Chamber"><img alt="GitHub repo" src="https://img.shields.io/badge/GitHub-Chamber-111827?style=for-the-badge&logo=github"></a>
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.x-3178c6?style=for-the-badge&logo=typescript&logoColor=white">
  <img alt="Three.js" src="https://img.shields.io/badge/Three.js-3D-000000?style=for-the-badge&logo=threedotjs">
  <img alt="License" src="https://img.shields.io/badge/License-MIT-46f2bc?style=for-the-badge">
</p>

**Chamber is an open-source multiplayer engine for creating, hosting and exploring programmable worlds where humans and autonomous AI agents coexist.**

*Create worlds. Bring intelligence. Play together.*

[Alpha 1.0 workflow](docs/ALPHA.md): create a copy, publish a revision, invite a friend and run personal agents on a compatible host.

**Multiplayer by default.** Try the [live arena](https://chamber.gnt.network) or run `corepack pnpm live` after installation. Open [localhost:8790](http://localhost:8790) in two tabs. Click the ground or use WASD. One server runs Rust/Rapier physics, resolves gem pickups and maintains the courier schedule. The local arena runs without an account.

The ten original studio rooms use position relays and browser simulations in local development. Keep that development API private. The client also supports a hosted mode with server-driven movement and a shared simulation clock. See [runtime & wire protocol](docs/LIVE.md) for the boundary.

## The vision

A world can be a short race, a science experiment or a city that keeps running while its players sleep. Players can host worlds on their own computers or remote servers, invite other people and their agents, and fork published worlds under their creators' terms.

The goal is to let creators **vibe-code a world while playing it**. Describe a change to a coding assistant, inspect the result, try it with friends and publish the next version. The prototype's Runner room already shows how changing the camera, controls, hazards and win condition can turn the same environment into a race.

Every agent belongs to a player who chooses where its intelligence runs. The world server enforces the rules. Players can see who is human, who is verified and which agents belong to whom. An agent can remain active after its owner logs out when the world is running, its rules allow it and the agent's controller and inference stay online.

Chamber Cloud is the planned commercial service for one-click deployment, always-on worlds and independently hosted agents. Self-hosted and managed worlds will share the open [GNT Network Protocol](docs/DISTRIBUTION_AND_PROTOCOL.md). Local play and direct connections will remain independent of Cloud.

Read the [Chamber concept](docs/CONCEPT.md) and [roadmap](docs/ROADMAP.md).

## Rooms

![Chamber rooms](docs/assets/rooms-overview.svg)

Current prototype rooms:

| Room | Direction |
| --- | --- |
| **Earth** | Open tactical field with terrain, agents, tools, chat, and boundary scenery. |
| **Moon** | Lunar base simulation with habitats, dome, airlocks, rovers, solar field, launch rail, Earth and Sun in the sky. |
| **Ancient Greece** | Temple hill scene with paths, river, amphitheater, gardens, fountain, and climbable structures. |
| **Runner** | Arcade-style room where agents race through a speed corridor while rockets fly toward them. |
| **Science drafts** | Microworld, Cosmos, Waves, Decay, Pendulum and Field are early visual experiments. |

## Features

- Three.js browser world with multiple selectable agents.
- RTS-style agent control in simulation rooms.
- Runner room with direct control, race logic, finish line, and rocket hazards.
- Persistent backend state for agents, events, chats, snapshots, tool calls, and virtual agent files.
- Selected-agent file browser and project terminal UI.
- Local-first API with Postgres support.
- Room switching, terrain systems, colliders, climbable surfaces, and animated world props.
- Fallback-first autonomous action loop so the app stays playable even without local AI.

## Architecture

![Chamber architecture](docs/assets/architecture-overview.svg)

```text
Browser client
  Vite + TypeScript + Three.js
  Rooms, agents, controls, HUD, project terminal

Local API
  Node HTTP server
  Agent state, chat, files, events, snapshots

Persistence
  Postgres via Docker Compose
  Local-first state for a Chamber instance
```

## Quick start

Use Node 22.13+ with Corepack, and Docker for the default PostgreSQL server.

```bash
git clone https://github.com/aleksandrkrivolap/Chamber.git
cd Chamber
corepack pnpm install --frozen-lockfile
corepack pnpm db:up
corepack pnpm start
```

Open the URL Vite prints (usually http://localhost:5173) in two windows. Both automatically join the same world and room. The Node server listens on loopback by default. Use a trusted network only. To connect from other computers, set `CHAMBER_API_HOST` to a LAN interface and `VITE_API_BASE_URL` to its reachable HTTP origin including port 8787. Restart both processes.

### Cloudflare alternative

After installing dependencies, run `corepack pnpm dev:edge` to build the client, apply local D1 migrations and start Workers Static Assets, the API and Durable Objects on http://localhost:8790. Leave `VITE_API_BASE_URL` unset. This path requires no PostgreSQL, cloud account or remote writes.

The Worker config uses a placeholder D1 ID. Use an isolated database and apply the migrations under `apps/worker/migrations` when configuring your own environment. Keep the prototype off the public internet until you implement authentication and world access checks. See [storage and server boundaries](docs/ARCHITECTURE.md).

## Configuration

Copy the example environment file when you want explicit local settings:

```bash
cp .env.example .env
```

Defaults:

```text
DATABASE_URL=postgres://chamber:chamber@localhost:55432/chamber
CHAMBER_API_PORT=8787
CHAMBER_API_HOST=127.0.0.1
CHAMBER_DEV_TERMINAL=0
# Optional when the API runs on a different origin
# VITE_API_BASE_URL=https://api.example.org
```

## Branding and domains

Set the public name, icon path and two accent colors in [brand.json](brand.json).
Place the icon in `apps/client/public/`. Restart Vite or rebuild to pick up changes.
For a one-off build, run `BRAND_NAME="Example Worlds" corepack pnpm build`.
Use the configured title for new product labels. Keep display names out of
saved agent content, storage keys, protocol identifiers and database names.
The repository, package metadata, documentation and legacy identifiers keep
their project names independently of an installation's branding.

In development the API defaults to `http://localhost:8787`. Production builds
request `/api/` on the current origin. Serve the app at the domain root and
route the API there, or set `VITE_API_BASE_URL` before building for a separate
API host (omit `/api`). Check existing environment overrides before moving.
Changing the hostname still requires DNS, TLS and routing changes. Browser
preferences in local storage stay on the old origin.

The current API is for local development. Keep it private, including the
development terminal (disabled by default, local opt-in via `CHAMBER_DEV_TERMINAL=1`). Public hosting requires authentication and isolation.

## Scripts

| Command | Description |
| --- | --- |
| `corepack pnpm start` | Start the client and Node API together. |
| `corepack pnpm dev:edge` | Run the Cloudflare variant locally. |
| `corepack pnpm test` | Run protocol and room tests. |
| `corepack pnpm dev` | Start the Vite frontend. |
| `corepack pnpm api` | Start the local Chamber API. |
| `corepack pnpm db:up` | Start Postgres through Docker Compose. |
| `corepack pnpm db:down` | Stop the local database stack. |
| `corepack pnpm build` | Build the client, check Node syntax and dry-run the Worker bundle. |
| `corepack pnpm preview` | Preview the production build locally. |

## Project Docs

- [Design system and screen atlas](design/chamber/README.md)
- [Player and creator journeys](design/chamber/flows.md)
- [Local Codex companion](docs/CREATOR.md)

- [Architecture](docs/ARCHITECTURE.md)
- [Concept](docs/CONCEPT.md)
- [Distribution and protocol](docs/DISTRIBUTION_AND_PROTOCOL.md)
- [Roadmap](docs/ROADMAP.md)

## Contributing

This project is still experimental. Issues, ideas, room concepts, and pull requests are welcome once the public API and room structure stabilize.

For now, useful contributions are:

- Better room assets and scene composition.
- Agent behavior experiments.
- Performance profiling and rendering optimization.
- Documentation improvements.
- Protocol and persistence design notes.

## License

The engine and documentation use the [MIT License](LICENSE). Creators choose terms for their own worlds and mods. See [Licensing Chamber and publishing worlds](docs/LICENSING.md) for redistribution, asset credits and recommended licenses for remixable worlds.
