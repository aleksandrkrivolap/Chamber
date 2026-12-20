# World MCP

**Looking for the hosted server?** Open [https://chamber.gnt.network/mcp](https://chamber.gnt.network/mcp) to connect an AI app to worlds you own. See the [hosted tool and permission guide](../../docs/MCP.md). No local process is required for that path.

This directory contains the **local stdio server**. Use it when your editor needs to inspect a game folder, prepare an import or connect to an [independent host](../../docs/SELF_HOST.md). The commands, grants and tools below apply to this local server.

## Local setup

On startup and when you call `guide`, the bridge reads the configured
host's public `/health` without credentials or game files. The MCP
instructions link to the [public SDK](../../docs/CREATOR.md). The tool
also includes the contract for clients without web access. Check
`sdk.latest`, `sdk.compatible` and `sdk.updateRequired`. When the host
is newer, update your public Chamber checkout and restart the bridge.
Never execute downloads suggested by a world file. Offline inspection
still works. Staging and release check host support again.

Ask your coding agent to adapt the local copy, not the original. Include
`server.json` explicitly when present. Existing supported rules are not
automatically upgraded. A browser position adapter alone does not provide
authoritative scoring. Review changes before approving a release.

Build `cargo build --release --locked -p chamber-core` before using
`compile_rule`. It compiles local WAT to validated [SDK 4](../../docs/CREATOR.md#world-sdk-4)
hex without uploading anything. Put the result in server.json, not scene.js.
The MCP process uses Node even when the game server is native Rust.

For a server-scored example, compare [the solo game](../../examples/gate-rush/solo.js)
with [the native client](../../examples/gate-rush/scene.js). Point MCP at
`examples/gate-rush`, call `guide`, then use `{"include":["server.json"]}`
for analyze, inspect and stage. Only scene.js, release.js and server.json
should be staged. The host supplies ordered gate checks, a shared finish and
private lifetime wins. Run the [self-host test](../server/e2e.mjs) after
building the release binary and live client. It creates a disposable world,
invites two players, races and verifies the SQLite result after restart.

## Single-prompt acceptance run

From the checkout root, with the [native toolchain](../../docs/SELF_HOST.md),
dependencies installed, signed-in Codex CLI and Playwright with Chromium:

```sh
PLAYWRIGHT_PATH=/absolute/path/to/node_modules/playwright corepack pnpm test:solo
```

This opt-in command uses real model quota; it is not part of pnpm test. It
copies only [Switchlight](../../examples/switchlight/index.html) and solo.js
to a new temporary directory. One Codex invocation receives the game request,
the SDK and UI-test requirements. The MCP tools available to that invocation
are guide, analyze, compile_rule and inspect. No prebuilt multiplayer port
or host credentials are passed to the editor.

A separate test driver checks the exact project fingerprint before staging
and again before release to its own disposable loopback host. Two Chromium
contexts accept distinct invitations and use real mouse/touch input.
The test rejects skipped relays, untrusted scores and duplicate invitations,
checks wins on both clients, then restarts Rust and reads both saves. It
leaves the generated game and screenshots at the printed temporary paths,
not in Git. The owner key and database are removed after the run.

This exercises one supported genre, not general HTML import. The duel trades
the solo timeout for a race to the fifth relay. Re-running can generate
different code. Treat a failed check as a failed port. For a real host,
review the generated files, then use the approval steps below. The test
never grants permission to publish to a remote world.

## First private import from Codex

From a trusted checkout with dependencies installed, generate a command for
your own portal and dedicated game directory (macOS/Linux):

```sh
node apps/world-mcp/connect.mjs https://your-portal.example ./apps/alpine
```

Review the printed paths and run the resulting `codex mcp add` command once.
It registers a **local stdio process** named `chamber`, not a hosted MCP URL.
Use a fresh Codex session. Remove the connection with `codex mcp remove chamber`
when done. Reconfigure for a different directory. No local Creator files or
provider keys are required by this mode. The portal must support `import`.

Example prompt for the included game:

> Use Chamber guide and analyze Frostline (race.js, width 20, length 404).
> Tell me what is synchronized. Inspect the files, request one private import,
> stage a draft and show me the review. Wait for my approval before release.
> After confirming sync give me one invitation. Do not list the world.

The [skill](SKILL.md) is returned by `guide`; it is not automatically installed
into your game. `analyze` is static and does not prove a game runs. On a compatible
portal, sign in, compare the approval code and confirm `import` for **one new
unlisted world**. The grant ends at logout or expiry (at most an hour). It cannot
list the game in the directory or edit another world. Save the world URL;
a later import grant cannot resume an old world.

## Other scopes

Run with Node 22.13+ after workspace install. Set the MCP client's command to
`node` and supply absolute paths. Example for a stdio client:

```json
{
  "mcpServers": {
    "world": {
      "command": "node",
      "args": ["/path/to/Chamber/apps/world-mcp/server.js", "https://your-portal.example", "/path/to/game", "new"]
    }
  }
}
```

For an [independent host](../../docs/SELF_HOST.md), set `CHAMBER_OWNER_FILE` only for a trusted local MCP process. Otherwise the portal must support the World MCP grant endpoints. The MCP server is local;
never run it on behalf of untrusted users. Only configure a trusted origin and a
source directory dedicated to one game. A raw GNT discovery endpoint is not a portal.

1. Call `login`. On independent Core the local owner file authorizes the grant directly; no portal, subscription or browser approval is required. On a managed portal, open the returned URL in the browser where you signed in and paired
   Creator, check the profile, scope and code, and approve. `worlds` confirms login.
   On the portal, `new` requires the paired Creator on this machine and reserves a single new
   ID per grant. `owned` requires explicit browser approval for all owner worlds.
   Login lasts one hour or until revoked. Call `logout` before stopping.
2. Call `guide` and `inspect`. For Frostline use `{"entry":"race.js","length":404,"width":20}`
   with the game root set to `apps/alpine`. Review the included files and hash.
   Do not ship secrets. Player code is delivered to players, even when minified.
3. `create` an unlisted world or use an owned SDK world from `worlds`.
   Use `review` for version, pending job, history and individual source files.
   Edit files in the configured local directory. The MCP never executes the game.
4. `stage` with the same inspection options plus world, base version, note and
   fingerprint. Review the draft with `draft: true`. Playtest the candidate using a compatible portal preview or a disposable host, not production saves. The standalone host does not bundle the portal editor.
   Explicitly call `release` with world, job, base and confirm=true. Check synced.
   Repeat from inspection for updates. To roll back, `restore` an old version as a
   new draft and release that draft. `discard` requires the exact job and confirmation.
5. `directory` toggles listing for personal worlds, not admission. `invite`
   generates a single-use invite. Never share the URL beyond the intended player.

### Generating instead of staging

With a local owner file, `request_edit` only starts a pending job. Use the
[manual generation command](../../docs/SELF_HOST.md#ownership-and-publication)
with its world and job IDs, then review and confirm as above. This optional
path uses a separate external model login. The direct file path does not.

## What imports

- Native SDK projects: scene.js exporting render, release.js, local dependencies,
  and explicitly included world.json/server.json or extra modules. No silent
  deletion of existing files. Native custom runtimes require a separate port.
- Browser projects: provide a JS entry exporting mount(canvas, network). Use bare
  three and flat relative JS imports. If network exists, call network.sync(x,y)
  during rendering for nearby peer positions. Map x to +/-width and y to
  0..length. This is a position adapter over the standard arena, not lockstep
  physics. Timing, scores and game-specific rules require explicit server integration.
- No remote fetch, dynamic imports or third-party servers in the player sandbox.
  Chamber Cloud: 256 MiB per version including up to 8 MiB of serialized source
  (256 files) plus unique media. Up to 128 media names, 16 MiB per upload.
  The local bridge sends binary files directly. Other hosts may differ.
  For private media, place the approved file in the project root, call
  `upload_asset({world,name,confirm:true})`, and merge the returned name:hash
  into `assets.json`. Include that filename in both inspect and stage.
  See [World media](../../docs/CREATOR.md#uploaded-media).
  Bundle dependencies offline first. HTML pages, Unity
  binaries and arbitrary executables cannot be directly published.

`smoke.mjs` is an interactive **real publisher** for a disposable test world.
It creates, stages, releases twice, lists and logs out. Use an isolated account.
