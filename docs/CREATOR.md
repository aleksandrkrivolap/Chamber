# Creator companion

Use Node 22.13+ and the [official Codex CLI](https://developers.openai.com/codex/cli/) on your own computer. The hosted portal needs a matching creator service. The local development terminal is not that service. No subscription is needed to play.

1. Choose Studio or clone a world you can enter. Sign in to the portal. You can open your projects and compose a request before pairing.
2. Run `node scripts/creator.mjs serve https://your-host.example` once per session with your trusted portal origin. Leave the process running. It listens only on 127.0.0.1:47821 (47822 for loopback portal origins) and checks the browser Origin. Local programs are trusted. Only run this for a site you trust to initiate model requests. Stop it with Ctrl+C.
3. Choose **Connect ChatGPT** and allow local network access if prompted. The companion checks the local CLI session and opens the official [ChatGPT sign-in](https://developers.openai.com/codex/auth/) if needed. No provider credentials go to Chamber. **Send** saves the prompt on the host and asks the local companion for one [Codex exec](https://developers.openai.com/codex/noninteractive/) in a temporary workspace. The CLI sends your request, current scene settings and the arena source it reads to OpenAI for inference using your ChatGPT access and limits. No automatic API billing fallback. Only the validated project and settings are submitted back. Pending drafts can be resumed.
4. Check the draft. Arena previews run the edited client with synthetic players, movement and pickups; they cannot move live participants. Other previews show generated scenery. Publish explicitly or discard. Studio opens beside the live game. Follow-up messages use the previous draft as input; other players see only the published version. Review a previous release to restore its settings as a new version.
5. Disconnect ChatGPT from Connection & access to revoke the Chamber device key. The local companion keeps its own per-origin device key under ~/.chamber-creator with owner-only permissions. Pairing lasts 30 days, one device per account. This is a device link, not proof of a paid subscription. Codex maintains its own credentials. Disconnecting Chamber does not sign out other Codex tools.

Instead of a checkout, download the standalone creator.mjs file in the portal. Run the same commands from the download directory using `node creator.mjs` instead of `node scripts/creator.mjs`. Review the file before running it.

## Scope
Arena clones include editable scene.js, release.js and settings.json. The companion supplies SDK.md with the state and input contract. The local CLI receives a minimal filesystem profile with writes scoped to this temporary project; no fallback to unrestricted shell access. The device key, server implementation and other worlds are not included. Treat cloned source as untrusted. Review changes before publishing; published client code is readable by admitted players.

## World SDK 2
An arena can include up to 96 files (512 KiB serialized total, excluding the asset catalog).
Use flat lowercase JavaScript modules, import three or ./name.js, and preserve the
render/update contract. External URLs and arbitrary npm installs are not supported.
For worlds with custom physics add a world.json file. Example:

```json
{
  "sdk": 2,
  "assets": "none",
  "rules": {"walk": 5, "sprint": 8, "gravity": 20, "jump": 8},
  "colliders": [["cylinder", 6, 2, 4, 1, 2], ["box", -7, 1, 4, 1, 1, 2, 0]]
}
```

Each shape starts with its type and center in XYZ world coordinates. Cylinders
use radius and half-height. Boxes use three half-extents and Y rotation in radians.
The host validates [limits and rules](../packages/protocol/world.js) and runs
a character controller, not user-provided server code. A custom layout replaces
the original obstacles. The client receives the same spec as globalThis.world.
Use control(x,z,fast,jump) from render's second argument for directional intent,
and frame.motion[id] for [height, vx, vz, vy, grounded].
Keep sending held directions every 140ms and send zero on release. The original
move(x,z) still requests a destination. Never trust client coordinates as state.

Hosts supporting the nature catalog provide globalThis.assets.texture, geometry
and material when assets is "nature". No external downloads from game code.
The sandbox receives only the published browser game; owners alone receive
authoring files, draft prompts and version history. Never put secrets in game files.
Studio rooms outside the arena still support only [settings](../packages/protocol/manifest.js).

## Failure handling
If CLI generation fails, retry the pending command or discard the draft. A later submission cannot replace a completed review. If the version changed, reload before editing. A saved release that could not notify a live room can be picked up on the next connection. A restored version never moves participants back in time.
