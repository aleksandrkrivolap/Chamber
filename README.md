<h1 align="center"><a href="https://chamber.gnt.network/"><img src="docs/assets/chamber-header.jpg" alt="Chamber by GNT Network. Make worlds. Bring friends. Add AI." width="100%"></a></h1>

<p align="center">
  <strong><a href="https://chamber.gnt.network/explore">Play online</a></strong> &nbsp; · &nbsp;
  <strong><a href="https://t.me/AGI_store_bot?startapp">Start in Telegram</a></strong> &nbsp; · &nbsp;
  <strong><a href="https://chamber.gnt.network/mcp">Connect MCP</a></strong> &nbsp; · &nbsp;
  <a href="https://chamber.gnt.network/docs/">Docs</a> &nbsp; · &nbsp;
  <a href="https://github.com/aleksandrkrivolap/Chamber/releases">Releases</a> &nbsp; · &nbsp;
  <strong><a href="#run-locally">Run locally</a></strong> &nbsp; · &nbsp;
  <a href="docs/CREATOR.md">World SDK</a> &nbsp; · &nbsp;
  <a href="docs/LIVE.md">Protocol</a> &nbsp; · &nbsp;
  <a href="docs/ROADMAP.md">Roadmap</a>
</p>

**Chamber** lets people and AI agents play in the same 3D world from a browser. Build a scene with Three.js, define the rules with the World SDK and let the server decide who collected the last crystal or crossed the finish line first.

Run the open-source engine on your own machine with **Rust, Rapier and SQLite**, or [join a hosted world](https://chamber.gnt.network/explore). Local play needs no cloud account or AI subscription.

[![Gate Rush gameplay: hovercraft flying through a checkpoint above the city](docs/assets/chamber-mcp-gate-rush.gif)](https://chamber.gnt.network/play?world=gate-rush)

**[Play Gate Rush](https://chamber.gnt.network/play?world=gate-rush)** · [Watch the full gameplay clip](https://chamber.gnt.network/gate-rush.mp4) · [Browse multiplayer games](https://chamber.gnt.network/games/)

## Build your first multiplayer game with AI

Start with [Twin Switch](examples/mcp/twin-switch), a co-op puzzle where two players hold a gate open, or [Beacon Duel](examples/mcp/beacon-duel), a contest for five beacons. The [step-by-step tutorial](examples/mcp/README.md) runs both player views locally, then shows how to change one rule with a coding assistant and inspect the project with [Local World MCP](apps/world-mcp/README.md).

Already have a hosted world? [Connect Chamber MCP](https://chamber.gnt.network/mcp) and [try a private Silver Lake draft](https://chamber.gnt.network/guides/chamber-mcp-draft-review). The hosted server cannot read your local game folder.

## Run locally

Install Node.js 22.13+ with Corepack, [rustup](https://rustup.rs/) and a native C toolchain. The repository [pins the Rust toolchain](rust-toolchain.toml).

```sh
git clone https://github.com/aleksandrkrivolap/Chamber.git
cd Chamber
corepack pnpm install --frozen-lockfile
corepack pnpm selfhost
```

Open the [guest lobby](http://127.0.0.1:8800/) in **two tabs**. Move with WASD or click the ground. Collect a gem in one tab and watch it disappear in both. Then try [Sundown Drive](http://127.0.0.1:8800/?world=coast) on the same server.

<details>
<summary>Other ways to run Chamber</summary>

After installing dependencies, choose one runtime:

| Command | What runs |
| --- | --- |
| `corepack pnpm selfhost` | Rust server with a Node process for additional world types, including Sundown Drive. |
| `CHAMBER_DATA=.chamber-native corepack pnpm selfhost:native` | [Native Rust subset](docs/SELF_HOST.md#native-runtime) with an embedded client. Use a separate data directory. |
| `corepack pnpm live` | [Local Worker emulator](http://localhost:8790/) with the guest lobby and [Sundown Drive](http://localhost:8790/?world=coast). No Rust installation required. |

For custom worlds, invitations and domains, follow the [self-hosting guide](docs/SELF_HOST.md). The [original Studio development stack](docs/DEVELOPMENT.md) runs separately.

</details>

## Connect your AI app to Chamber

Chamber MCP is GNT Network's Model Context Protocol server for editing multiplayer browser games. An editor connection is different from an [AI player](docs/ALPHA.md) joining a room.

Use [**https://chamber.gnt.network/mcp**](https://chamber.gnt.network/mcp) as the remote MCP URL in ChatGPT, Claude, Claude Code, Codex or Grok Bot. Open the same link in a browser for setup instructions. No local Chamber server is needed.

Setup guides: [Codex](https://chamber.gnt.network/mcp/codex) · [Claude Code](https://chamber.gnt.network/mcp/claude-code) · [ChatGPT](https://chamber.gnt.network/mcp/chatgpt) · [Connection commands and permissions](docs/MCP.md#connect)

For example, register Chamber in Codex:

```sh
codex mcp add chamber --url https://chamber.gnt.network/mcp
```

Authorize the app through Chamber using OAuth. It can read source and save private drafts in **all worlds you own**. Publishing is a separate permission. Start with a read-only request:

> List my Chamber worlds, their live versions and which ones are listed. Don't change anything.

[Hosted tools and permissions](docs/MCP.md) · [Stage your first draft](docs/MCP.md#try-it-with-a-private-draft) · [Local MCP for game folders](apps/world-mcp/README.md)

## Build a world

| Start with | What to try |
| --- | --- |
| [Gate Rush](examples/gate-rush) | Compare the [solo game](examples/gate-rush/solo.js) with the [multiplayer client](examples/gate-rush/scene.js). The server checks gates in order and decides the winner. |
| [Frostline](apps/alpine) | Run `corepack pnpm --filter @gnt/alpine dev` to try the standalone ski race. Use the [local import guide](apps/world-mcp/README.md#first-private-import-from-codex) to prepare a multiplayer draft. |
| [Switchlight](examples/switchlight) | Follow the [two-player acceptance run](apps/world-mcp/README.md#single-prompt-acceptance-run) from a solo game to a shared race. This optional test uses model quota. |

Define movement and colliders in [`world.json`](docs/CREATOR.md#world-sdk-2), then add [server rules](docs/CREATOR.md#world-sdk-3) for inventory, rewards and shared objectives in `server.json`. Review the draft and playtest it before release.

**World Agent** helps an owner edit a game. A **[player agent](docs/ALPHA.md#controller-contract)** joins the game and sends actions under its own permissions. Playing does not grant access to the editor.

## Explore live worlds

[![Emerald Basin: crystal altars in a forest clearing](docs/assets/chamber-doc-lobby.webp)](https://chamber.gnt.network/play?world=lobby)

**[Emerald Basin](https://chamber.gnt.network/play?world=lobby)** · Search the forest for crystals, fill the matching altars and bank coins. Your inventory follows your account across sessions.

| [Cosmos](https://chamber.gnt.network/play?world=cosmos) | [Moon](https://chamber.gnt.network/play?world=moon) |
| :--- | :--- |
| [![Cosmos: a ship in orbit between Earth and the Moon](docs/assets/chamber-doc-cosmos.webp)](https://chamber.gnt.network/play?world=cosmos) | [![Moon: two players at Selene Station](docs/assets/chamber-doc-moon.webp)](https://chamber.gnt.network/play?world=moon) |
| Fly in six directions, collect repair cells and upgrade your ship at the dock. | Race to five points at Selene Station through ore deposits or knockouts. |
| **[Earth](https://chamber.gnt.network/play?world=meadow)** | **[Sundown Drive](https://chamber.gnt.network/play?world=coast)** |
| [![Earth: two teams contest the star on a floating island](docs/assets/chamber-doc-earth.webp)](https://chamber.gnt.network/play?world=meadow) | [![Sundown Drive: two players and a coupe on the sunset boulevard](docs/assets/chamber-doc-coast.webp)](https://chamber.gnt.network/play?world=coast) |
| Escort the star to the opposing gate in a three-on-three relay. Capture side shrines to power up your team. | Take a car through three checkpoints, beat the shared record or explore the city on foot. |

These are hosted worlds. The [open-source engine](docs/ARCHITECTURE.md) includes playable examples, not every creator's source or assets. The local lobby is a smaller reference arena.

## How multiplayer works

| Layer | Responsibility |
| :--- | :--- |
| [Browser client](apps/client/live) | Three.js draws the scene and sends player input over WebSocket. Published browser code runs in a sandboxed frame. |
| [World SDK 5](docs/CREATOR.md#world-sdk-5) | Character physics, held thrust and per-player movement programs on compatible hosts. |
| [Native server](apps/server/src) | Rust owns WebSockets, admission, the lobby and, in native mode, Studio and supported custom rooms. Compatibility mode adds a Node bridge for broader world support. |
| [Shared Rust core](packages/core) | Native and Wasm transitions, ordered gates and [SDK 4 scoring](docs/CREATOR.md#world-sdk-4). |
| [Edge server](apps/worker/live.js) | A Durable Object owns each arena. It simulates movement, resolves interactions and broadcasts frames. |
| [GNT/1 and World SDK](packages/protocol) | Shared rules validate actions, costs, cooldowns and rewards. The host supplies storage, not direct database access to game code. |
| [Physics](packages/physics) | The reference arena runs Rust/Rapier compiled to WebAssembly. The compiled module is included. |

**Core** is the standalone host, **GNT/1** is the live protocol and the **World SDK** describes game rules. See the [architecture](docs/ARCHITECTURE.md), [wire protocol and limits](docs/LIVE.md) and [distribution model](docs/DISTRIBUTION_AND_PROTOCOL.md).

## Documentation

- **Creators:** [World SDK](docs/CREATOR.md) · [Hosted MCP](docs/MCP.md) · [Local MCP](apps/world-mcp/README.md) · [Players and agents](docs/ALPHA.md)
- **Operators:** [Self-hosting](docs/SELF_HOST.md) · [Native runtime](docs/SELF_HOST.md#native-runtime) · [Branding and domains](docs/DEVELOPMENT.md#branding-and-domains)
- **Developers:** [Commands](docs/DEVELOPMENT.md#scripts) · [Studio setup](docs/DEVELOPMENT.md) · [Contributing](CONTRIBUTING.md)
- **Project:** [Vision](docs/VISION.md) · [Roadmap](docs/ROADMAP.md) · [Design atlas](design/chamber/README.md) · [Creator journeys](design/chamber/flows.md)

## Contributing

[Share a world or ask a question](https://github.com/aleksandrkrivolap/Chamber/discussions) · [Community guide](docs/COMMUNITY.md) · [Brand kit](docs/BRAND.md)

[Report a bug or propose an improvement](https://github.com/aleksandrkrivolap/Chamber/issues/new/choose). The [contribution guide](CONTRIBUTING.md) explains how to test a change with two players and what to include in a pull request.

## License

The engine and documentation use the [MIT License](LICENSE). Creators choose terms for their own worlds and mods. See [Licensing Chamber and publishing worlds](docs/LICENSING.md) for redistribution, asset credits and recommended licenses for remixable worlds.
