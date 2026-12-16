# World MCP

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
  Limit: 512 KiB, 96 modules. Bundle dependencies offline first. HTML pages, Unity
  binaries and arbitrary executables cannot be directly published.

`smoke.mjs` is an interactive **real publisher** for a disposable test world.
It creates, stages, releases twice, lists and logs out. Use an isolated account.
