# Contributing to Chamber

Start with a small, reproducible change. For a new network message, save format or SDK capability, [open an issue](https://github.com/aleksandrkrivolap/Chamber/issues/new/choose) first. Describe what two players should see, which decisions belong to the host and what an older client should do.

## Find the right place

| Area | Code | Reference |
| --- | --- | --- |
| Rendering, camera and controls | [Browser client](apps/client/live) | [Live protocol](docs/LIVE.md) |
| Rules, scoring and persistence | [Shared protocol](packages/protocol), [Rust core](packages/core) | [World SDK](docs/CREATOR.md) |
| Sessions and simulation | [Independent host](apps/server), [Worker adapter](apps/worker) | [Runtime comparison](docs/ARCHITECTURE.md) |
| Game imports and local authoring | [Local MCP server](apps/world-mcp) | [Local setup](apps/world-mcp/README.md) |

The [hosted MCP service](docs/MCP.md) and the local bridge are different products. If reporting a connection problem, name the client and transport. Never include credentials, approval codes, private world files or invitation links.

## Check your change

Follow the [quickstart](README.md#run-locally). From the repository root, run the checks relevant to your changes:

```sh
corepack pnpm test
corepack pnpm build:live
```

For Rust changes, run `cargo test --workspace --locked --release`. For changes across runtime boundaries, see the [native and compatibility checks](docs/SELF_HOST.md#native-runtime). The [solo-to-multiplayer test](apps/world-mcp/README.md#single-prompt-acceptance-run) is optional and uses real model quota.

For multiplayer changes, use a disposable local world:

1. Join from two browser tabs. Verify that each player sees the other move.
2. Trigger the interaction from both tabs. Check who receives the reward and whether both views agree.
3. Reconnect one player. For saved state, restart the server as well. Note what persisted and what reset.

## Send a pull request

Explain the user-visible change, list the commands you ran and call out untested paths. Include before/after screenshots for UI changes. For new assets, include their source, license and attribution in the [licensing notes](docs/LICENSING.md).

Keep changes focused. Do not commit real player data, private deployment configuration, local databases or credentials. Use synthetic examples, and redact logs and screenshots before posting.
