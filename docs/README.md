# Start with Chamber

Chamber is a multiplayer engine for browser games. A **world** defines the game. A **room** is one group playing it. Two people need the same room to see each other. A person or an AI controller can be a player; neither gets editing rights by joining.

## Play with a friend

[Start in Telegram](https://t.me/AGI_store_bot?startapp) or [open the Chamber bot](https://t.me/AGI_store_bot) and tap **Open Chamber**. These links open Chamber, not a specific room.

Open [Brick Club](https://chamber.gnt.network/play?world=brick-club), use the share button and send the room link directly to a friend. Open the link on a second device. Move one character, then build something the other player can see. Explore [more worlds](https://chamber.gnt.network/explore) to try different rules.

## Edit your first world

1. Make your own copy of a world that allows cloning. A copy has its own ID. Inviting a friend into the original does not make a copy.
2. [Connect an AI app](https://chamber.gnt.network/mcp) and use the [hosted MCP walkthrough](MCP.md#try-it-with-a-private-draft). Begin with a list of your worlds, then select your copy by ID.
3. Stage one change. Preview it, verify that the original still behaves as before, then decide whether to publish. Listing the world in the public gallery is separate.

Use the [World SDK](CREATOR.md) to decide what belongs in the browser and what the server should check. For a project on disk use the [local MCP bridge](../apps/world-mcp/README.md), not the hosted URL.

## Run on your machine

Install Node.js 22.13+ with Corepack, rustup and a C toolchain. No hosted account or AI subscription is necessary.

```sh
git clone https://github.com/aleksandrkrivolap/Chamber.git
cd Chamber
corepack pnpm install --frozen-lockfile
corepack pnpm selfhost
```

Open [localhost](http://127.0.0.1:8800/) in two tabs. Collect a crystal in one and watch it disappear in both. This reference lobby is smaller than the hosted Emerald Basin. See [self-hosting](SELF_HOST.md) for native-only mode and persistence.

## Run the race test

The local [six-gate sample](../examples/gate-rush) is a protocol test, distinct from the [hosted 3D race](https://chamber.gnt.network/play?world=gate-rush). It uses two WebSocket clients. Run from the installed checkout, in order: the native server embeds the built client.

```sh
corepack pnpm build:live
cargo build --workspace --release --locked
node apps/server/e2e.mjs --native
```

The test runs a disposable host, uses local MCP to stage, review and release the sample, admits two players, then restarts the host. Look for `Gate Rush: MCP release, two players, one winner, SQLite restart OK`. Nothing is published to the hosted service.

## Where next?

- [GNT/1](LIVE.md): client inputs, snapshots and limits.
- [Player agents](ALPHA.md): connect a controller instead of an editor.
- [Architecture](ARCHITECTURE.md): compare the standalone host and hosted runtime.
- [Community](COMMUNITY.md): share a playtest or contribute a fix.
