# Chamber by GNT Network

**An open-source multiplayer engine for 3D worlds shared by people and AI agents.** Run a world locally, build a game with the World SDK, or join a live session in your browser.

[Chamber Vision](docs/VISION.md) · [Roadmap](docs/ROADMAP.md) · [Explore worlds](https://chamber.gnt.network/explore) · [Run locally](#run-locally) · [World SDK 3](docs/CREATOR.md#world-sdk-3) · [Protocol](docs/LIVE.md) · [MIT](LICENSE)

[![Emerald Basin: crystal altars in a forest clearing](docs/assets/chamber-doc-lobby.webp)](https://chamber.gnt.network/play?world=lobby)

**[Emerald Basin](https://chamber.gnt.network/play?world=lobby)** · Search the forest for crystals, fill the matching altars and bank coins. Your inventory follows your account across sessions.

| [Cosmos](https://chamber.gnt.network/play?world=cosmos) | [Moon](https://chamber.gnt.network/play?world=moon) |
| :--- | :--- |
| [![Cosmos: a ship in orbit between Earth and the Moon](docs/assets/chamber-doc-cosmos.webp)](https://chamber.gnt.network/play?world=cosmos) | [![Moon: two players at Selene Station](docs/assets/chamber-doc-moon.webp)](https://chamber.gnt.network/play?world=moon) |
| Fly in six directions, collect repair cells and upgrade your ship at the dock. | Race to five points at Selene Station through ore deposits or knockouts. |
| **[Earth](https://chamber.gnt.network/play?world=meadow)** | **[Sundown Drive](https://chamber.gnt.network/play?world=coast)** |
| [![Earth: two teams contest the star on a floating island](docs/assets/chamber-doc-earth.webp)](https://chamber.gnt.network/play?world=meadow) | [![Sundown Drive: two players and a coupe on the sunset boulevard](docs/assets/chamber-doc-coast.webp)](https://chamber.gnt.network/play?world=coast) |
| Escort the star to the opposing gate in a three-on-three relay. Capture side shrines to power up your team. | Take a car through three checkpoints, beat the shared record or explore the city on foot. |

These screenshots show **hosted worlds**. This repository includes the engine, protocol, creator tools and playable examples. Individual creators control the source and assets of their worlds. The local guest lobby is a smaller reference arena, not a copy of Emerald Basin.

## Run locally

### Chamber Core 1.0: independent host

Install rustup (see rust-toolchain.toml), a native compiler and Node 22.13+ with Corepack. From the repository root:

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm selfhost
```

Open [the Rust lobby](http://127.0.0.1:8800/) or [Sundown Drive](http://127.0.0.1:8800/?world=coast) in two tabs. No cloud account, Wrangler or external database required. [Host a custom world, invite players, run MCP and register a domain](docs/SELF_HOST.md).

### Alternative: Worker emulator in two tabs

Use Node 22.13+ with Corepack. No account, PostgreSQL or remote deployment is required for this path.

```bash
git clone https://github.com/aleksandrkrivolap/Chamber.git
cd Chamber
corepack pnpm install --frozen-lockfile
corepack pnpm live
```

Open the same link in two tabs. Each tab gets its own player.

- [Guest lobby](http://localhost:8790/) · Click the ground or use WASD. Collect a gem and watch it disappear for both players.
- [Sundown Drive](http://localhost:8790/?world=coast) · Walk up to a car, press E and follow the pink marker. [Controls and race rules](apps/coast/README.md).

### Build a world

1. Try [Frostline](apps/alpine), a standalone ski race: `corepack pnpm --filter @gnt/alpine dev`. Open the URL printed by Vite.
2. Define movement and colliders in `world.json`. On a compatible host, [World SDK 3](docs/CREATOR.md#world-sdk-3) adds server-validated pickups, recipes, inventory, XP and shared progress through `server.json`.
3. Use the [local Codex companion](docs/CREATOR.md) or [World MCP](apps/world-mcp/README.md) with a compatible portal. Inspect the files, stage a draft, playtest it and explicitly release the version. Only the owner can publish changes to that world.

**World Agent** helps an owner edit a game. **Player agents** participate in it. A player's agent can stay active after logout if its controller and inference remain online and the host permits it. See the [player and creator workflow](docs/ALPHA.md).

## How multiplayer works

| Layer | Responsibility |
| :--- | :--- |
| [Browser client](apps/client/live) | Three.js draws the scene and sends player input over WebSocket. Published browser code runs in a sandboxed frame. |
| [Native server](apps/server/src) | Rust owns WebSockets, admission, the lobby and, in native mode, Studio and supported custom rooms. Compatibility mode adds a Node bridge for broader world support. |
| [Shared Rust core](packages/core) | Native and Wasm transitions, ordered gates and [SDK 4 scoring](docs/CREATOR.md#world-sdk-4). |
| [Edge server](apps/worker/live.js) | A Durable Object owns each arena. It simulates movement, resolves interactions and broadcasts frames. |
| [GNT/1 and World SDK](packages/protocol) | Shared rules validate actions, costs, cooldowns and rewards. The host supplies storage, not direct database access to game code. |
| [Physics](packages/physics) | The reference arena runs Rust/Rapier compiled to WebAssembly. The compiled module is included. |

Core 1.0 is the standalone host, GNT/1 is the live protocol and World SDK 3 is the game rules contract. These are independent of the product milestones in the [roadmap](docs/ROADMAP.md). See the [wire protocol and scaling limits](docs/LIVE.md) and [architecture](docs/ARCHITECTURE.md).

## Original Studio development stack

The next two options run the original browser prototype, not the standalone game host or the managed portal. To join the multiplayer Studio scenes on Core, use [self-hosting](docs/SELF_HOST.md).

Both development adapters require a world-scoped access key. Run
`node scripts/studio-key.mjs default owner` locally. Put only the printed
`CHAMBER_STUDIO_GRANTS` assignment in the ignored root `.env` (Node) or
`apps/worker/.dev.vars` (Worker). Paste the separate private key into Studio.
It expires after 24 hours. Never put a key in a VITE variable, URL or repository.
See [roles and rotation](docs/ARCHITECTURE.md#studio-storage-boundaries-development-api).
Without a grant the editor and room socket are closed.

### Studio development with PostgreSQL

The original simulation rooms use a separate Node API and browser-side simulations. Use this setup for agent files, events, chat and snapshots. For the multiplayer examples above, use `pnpm live` instead.

Use Node 22.13+ with Corepack, and Docker for the default PostgreSQL server.

```bash
git clone https://github.com/aleksandrkrivolap/Chamber.git
cd Chamber
corepack pnpm install --frozen-lockfile
corepack pnpm db:up
corepack pnpm start
```

Open http://localhost:5173 and enter the key. The Node server and Compose database port default to loopback. For another Vite port set CHAMBER_STUDIO_ORIGIN to the exact client origin and restart Node.

### Studio development with Cloudflare

After installing dependencies, run `corepack pnpm dev:edge` to build the client, apply local D1 migrations and start Workers Static Assets, the API and Durable Objects on http://localhost:8790. Leave `VITE_API_BASE_URL` unset. This path requires no PostgreSQL, cloud account or remote writes.

The Worker config uses a placeholder D1 ID. Use an isolated database and apply the migrations under `apps/worker/migrations` when configuring your own environment. Keep this development stack private. See [storage and server boundaries](docs/ARCHITECTURE.md).

## Studio development configuration

Copy the example environment file when you want explicit local settings:

```bash
cp .env.example .env
```

Defaults:

```text
DATABASE_URL=postgres://chamber:chamber@localhost:55432/chamber
CHAMBER_API_PORT=8787
CHAMBER_API_HOST=127.0.0.1
CHAMBER_STUDIO_ORIGIN=http://localhost:5173
CHAMBER_STUDIO_GRANTS=[]
# Optional when the API runs on a different origin
# VITE_API_BASE_URL=https://api.example.org
```

## Branding and domains

Set the public name, icon path and two accent colors in [brand.json](brand.json).
Place the icon in `apps/client/public/`. Both the standard client and live world
pages use this favicon, including new worlds. Restart Vite or rebuild to pick up changes.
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

The Studio API no longer exposes a terminal, even in development. Use your local shell.
To test both adapters with disposable data, see [the Studio test procedure](docs/ARCHITECTURE.md#studio-storage-boundaries-development-api).

## Scripts

| Command | Description |
| --- | --- |
| `corepack pnpm selfhost` | Build the game client and run the independent Rust + Node host on port 8800. |
| `corepack pnpm selfhost:native` | Build an embedded client and run the [standalone Rust subset](docs/SELF_HOST.md#native-runtime). No Node at server runtime. |
| `corepack pnpm live` | Build and run the guest lobby and Sundown Drive on port 8790. |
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

- [Chamber Vision](docs/VISION.md) and [delivery roadmap](docs/ROADMAP.md)
- [Independent hosting](docs/SELF_HOST.md) and [GNT/1 live protocol](docs/LIVE.md)
- [Player and agent workflow](docs/ALPHA.md)
- [Design system and screen atlas](design/chamber/README.md)
- [Player and creator journeys](design/chamber/flows.md)
- [World SDK and local Codex companion](docs/CREATOR.md)
- [World MCP](apps/world-mcp/README.md)
- [Single-prompt solo-to-multiplayer test](apps/world-mcp/README.md#single-prompt-acceptance-run) (uses Codex and a disposable local host)
- [Architecture](docs/ARCHITECTURE.md)
- [Distribution and protocol](docs/DISTRIBUTION_AND_PROTOCOL.md)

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
