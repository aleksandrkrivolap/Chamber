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

**Status:** Local browser prototype. The current simulation runs in the browser and saves agent data through a local API. Shared multiplayer, agents that keep acting after logout, verified identity and in-app AI world creation are design goals.

## The vision

A world can be a short race, a science experiment or a city that keeps running while its players sleep. Players can host worlds on their own computers or remote servers, invite other people and their agents, and fork published worlds under their creators' terms.

The goal is to let creators **vibe-code a world while playing it**. Describe a change to a coding assistant, inspect the result, try it with friends and publish the next version. The prototype's Runner room already shows how changing the camera, controls, hazards and win condition can turn the same environment into a race.

Every agent belongs to a player who chooses where its intelligence runs. The world server enforces the rules. Players can see who is human, who is verified and which agents belong to whom. An agent can remain active after its owner logs out when the world is running, its rules allow it and the agent's controller and inference stay online.

[Chamber Cloud](docs/CONCEPT.md#chamber-cloud) is the planned commercial service for one-click deployment, always-on worlds and independently hosted agents. Self-hosted and managed worlds will share the open [GNT Network Protocol](docs/DISTRIBUTION_AND_PROTOCOL.md). Local play and direct connections will remain independent of Cloud.

Read the [Chamber concept](docs/CONCEPT.md) for the design, [two-monorepo plan](docs/CONCEPT.md#two-monorepositories) and [roadmap](docs/ROADMAP.md).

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

## Quick Start

```bash
git clone https://github.com/aleksandrkrivolap/Chamber.git
cd Chamber
npm install
```

Start the backend database:

```bash
npm run db:up
```

Start the local API:

```bash
npm run api
```

Start the browser app:

```bash
npm run dev
```

Then open the local Vite URL, usually `http://localhost:5173`.

## Configuration

Copy the example environment file when you want explicit local settings:

```bash
cp .env.example .env
```

Defaults:

```text
DATABASE_URL=postgres://chamber:chamber@localhost:55432/chamber
CHAMBER_API_PORT=8787
# Optional when the API runs on a different origin
# VITE_API_BASE_URL=https://api.example.org
```

## Branding and domains

Set the public name, icon path and two accent colors in [brand.json](brand.json).
Place the icon in `public/`. Restart Vite or rebuild to pick up changes.
For a one-off build, run `BRAND_NAME="Example Worlds" npm run build`.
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
development terminal. Public hosting requires authentication and isolation.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite frontend. |
| `npm run api` | Start the local Chamber API. |
| `npm run db:up` | Start Postgres through Docker Compose. |
| `npm run db:down` | Stop the local database stack. |
| `npm run build` | Type-check and build the frontend. |
| `npm run preview` | Preview the production build locally. |

## Project Docs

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
