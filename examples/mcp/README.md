# Build your first multiplayer game with AI

In **Twin Switch**, one player can light either switch, but only a pair can open the gate. You'll change where the switches sit, check both players' views, and prepare a private draft with Chamber's Model Context Protocol (MCP) tools.

| Start with | Game rule | Try changing |
| --- | --- | --- |
| [Twin Switch](twin-switch/scene.js) | Stand on both pads at once. Moving off either pad closes the gate. | Rotate the puzzle from diagonal to vertical. |
| [Beacon Duel](beacon-duel/scene.js) | Stand closer to a beacon than your rival to claim it. Control three of five to lead. Ties stay neutral. | Move the middle beacon off center and check who benefits. |
| [Gate Rush](../gate-rush/scene.js) | The server checks gates in order and awards the win. | Compare [solo input](../gate-rush/solo.js) with [server rules](../gate-rush/server.json). |

The two new starters use [SDK 2](../../docs/CREATOR.md#world-sdk-2) movement. Each client computes the current puzzle or lead from the same player positions. The gate is a **visual indicator**, not a collision barrier. Neither game stores scores or awards wins. For those features, study Gate Rush.

**Prefer to work entirely online?** Use [hosted Chamber MCP](https://chamber.gnt.network/mcp) and the [Silver Lake draft walkthrough](https://chamber.gnt.network/guides/chamber-mcp-draft-review). That path edits a hosted copy, not the files below.

## 1. Play both sides locally

From the Chamber repository root, serve only this example directory with Python 3:

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory examples/mcp
```

Open [the local preview](http://127.0.0.1:8080/). No Chamber account, AI credentials or build required. Each board controls a different player. In Twin Switch your marker is white and your partner is yellow.

1. Click or tap the upper-left pad on Player 1's board. Both views should light the same pad but still say **LOCKED**.
2. Tap the lower-right pad on Player 2's board. Both should say **OPEN**. Move either player away to close the gate.
3. Select **Beacon Duel**. Both players start at 2/5 with a neutral center. Move Player 1 onto the center. Check for 3/5 on the first board and 2/5 on the other.

The [preview](index.html) calls each game's real `render` twice. It sends both views the same local frame and moves markers instantly. It does **not** run server physics, networking or two signed-in sessions. Stop the preview with Ctrl+C.

## 2. Make one change with a coding assistant

Work on a copy, not the reference project. From the repository root on macOS or Linux:

```sh
cp -R examples/mcp/twin-switch examples/mcp/my-switch
```

Use a fresh destination. Ask a coding assistant with local file access:

> Edit only examples/mcp/my-switch/scene.js. Set the two pad centers to [0, -8] and [0, 8]. Keep the radius unchanged. Move the gate graphic to the right so it never covers a pad. Keep the same render signature, spectator guard and movement coordinates. Show the diff. Don't upload anything.

In your local [index.html](index.html), change the first import from `./twin-switch/scene.js` to `./my-switch/scene.js`. Reload and repeat the first two checks on the new pads. Keep the preview outside the game folder.

For a competitive variant, copy `beacon-duel` instead and change the second import:

> In my Beacon Duel copy, move only the central beacon to [3, 0]. Predict both starting scores for players at [-5, 0] and [5, 0]. Keep equal distances neutral. Check the prediction with owners() and report the result without publishing.

Player 2 should start ahead, 3 to 2. Swap the sign of the beacon's x coordinate to reverse the advantage.

## 3. Inspect the project with Local World MCP

Use Node.js 22.13+, Corepack and the repository dependencies. Run the tests on the **original** starters first. They check SDK packaging, pointer input, spectator behavior and game rules, not your edited copy.

```sh
corepack pnpm install --frozen-lockfile
node --test examples/mcp/starters.test.mjs
```

For Codex CLI, replace the example origin with a trusted Chamber portal that supports `import`. Use the portal origin, **not** the hosted `/mcp` endpoint.

```sh
node apps/world-mcp/connect.mjs https://your-portal.example ./examples/mcp/my-switch
```

Review the printed command before running it. If you already use the name `chamber` for hosted MCP, change the name in the printed command to `chamber-local`. Start a new Codex session and select the local connection. For other clients, see [Local World MCP](../../apps/world-mcp/README.md).

> Use only Local World MCP. Call guide, then analyze and inspect with `{"include":["world.json"]}` on both calls. Report compatibility, filenames and fingerprint. Stop before login or upload.

Expect exactly `scene.js` (input and drawing), `release.js` (version export) and `world.json` (movement rules). If the file list differs, check the folder and include list. A successful inspection validates the project structure; it doesn't play the game.

## 4. Stage a private draft

Only continue when you're ready to upload the inspected source. Use a new import destination. Never include credentials or material you don't have permission to share.

> Call login and wait for me to verify the portal, profile and code. After I approve the one-world import, call worlds and create a new unlisted world named Twin Switch Lab. Report its ID, guide and review results. Stop if there's a pending draft or any unexpected existing files. Don't stage or release yet.

Check the ID and base version. Then ask:

> For the new ID only, repeat inspect with `{"include":["world.json"]}`. Stop if the fingerprint changed. Stage the inspected project with that same include list, fingerprint, reviewed base and note "Vertical switches". Review with draft: true. Compare fingerprints and report the world ID, base, draft job and files. Don't release, invite or list.

A draft isn't live. **Unlisted** means hidden from the directory, not access-controlled. If the base, draft job or files change, review again instead of overwriting. See [import scope and expiry](../../apps/world-mcp/README.md#first-private-import-from-codex).

## 5. Verify multiplayer on a host

Use a compatible draft preview for a visual check. For real network testing, use a disposable host or a separately approved release of the exact reviewed job. A preview with simulated players isn't proof of multiplayer.

- Join with two distinct players. For invitation-only access, use a different one-use invitation for each guest.
- Move one player, then the other. Check that both clients agree after the host updates their positions. Movement should no longer be instant.
- Leave one pad and reconnect. The gate should reflect current occupancy, not remember a previous win.
- For Beacon Duel, compare beacon ownership from both sides. Your color changes with perspective; the identity of the nearest player should not.

[Hosted tool reference](../../docs/MCP.md) · [Codex setup](https://chamber.gnt.network/mcp/codex) · [Multiplayer guide](https://chamber.gnt.network/mcp/multiplayer) · [Browse games](https://chamber.gnt.network/games/)
