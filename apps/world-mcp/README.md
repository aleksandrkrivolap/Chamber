# World MCP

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
