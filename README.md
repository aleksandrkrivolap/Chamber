# Chamber

![Chamber preview](docs/assets/chamber-hero.svg)

<p align="center">
  <a href="https://github.com/aleksandrkrivolap/Chamber"><img alt="GitHub repo" src="https://img.shields.io/badge/GitHub-Chamber-111827?style=for-the-badge&logo=github"></a>
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.x-3178c6?style=for-the-badge&logo=typescript&logoColor=white">
  <img alt="Three.js" src="https://img.shields.io/badge/Three.js-3D-000000?style=for-the-badge&logo=threedotjs">
  <img alt="License" src="https://img.shields.io/badge/License-MIT-46f2bc?style=for-the-badge">
</p>

**Chamber** is a local-first, open-source prototype for building persistent AI agents and running them inside shared 3D simulation rooms.

The long-term idea is simple: anyone should be able to run their own Chamber distribution, create agents, persist their state locally, define rooms, connect tools/actions, and simulate scenarios where agents and people interact in the same environment.

## Why Chamber

Most agent tooling still lives in chat boxes, scripts, or dashboards. Chamber explores a different surface: agents as spatial actors inside inspectable rooms.

- Agents have position, state, files, memory, chat, tools, and runtime behavior.
- Rooms can represent different simulations: tactical fields, lunar bases, ancient environments, arcade modes, or future experiments.
- The environment is meant to become editable from inside the app, including rules, terrain, agent tools, and project code.
- Persistence is local-first so a Chamber can be self-hosted, forked, modified, and shared.

## Rooms

![Chamber rooms](docs/assets/rooms-overview.svg)

Current prototype rooms:

| Room | Direction |
| --- | --- |
| **Earth** | Open tactical field with terrain, agents, tools, chat, and boundary scenery. |
| **Moon** | Lunar base simulation with habitats, dome, airlocks, rovers, solar field, launch rail, Earth and Sun in the sky. |
| **Ancient Greece** | Temple hill scene with paths, river, amphitheater, gardens, fountain, and climbable structures. |
| **Runner** | Arcade-style room where agents race through a speed corridor while rockets fly toward them. |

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
VITE_API_BASE_URL=http://localhost:8787
```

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

## Open-Source Direction

Chamber is early, but the project is intended to become a hackable open-source distribution for agent environments.

Near-term priorities:

- Cleaner room definition format.
- Persistent world objects, colliders, and room metadata.
- Better in-app object inspection and editing.
- Agent tool/action protocol.
- Multiplayer or shared-room protocol design.
- More polished docs for contributors and room authors.

## Contributing

This project is still experimental. Issues, ideas, room concepts, and pull requests are welcome once the public API and room structure stabilize.

For now, useful contributions are:

- Better room assets and scene composition.
- Agent behavior experiments.
- Performance profiling and rendering optimization.
- Documentation improvements.
- Protocol and persistence design notes.

## License

MIT. See [LICENSE](LICENSE).
