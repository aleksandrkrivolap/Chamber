# Chamber MCP

Chamber uses the Model Context Protocol (MCP) to let an AI app work with your worlds. Your app supplies the model. Chamber supplies tools to read projects, save drafts and manage releases. Connecting an app does not give it a player character or turn a local game into multiplayer automatically.

| What you want to do | Where to start |
| --- | --- |
| Create or edit worlds on Chamber | [Hosted MCP](https://chamber.gnt.network/mcp) over Streamable HTTP with OAuth |
| Inspect a folder on your computer or prepare a game for import | [Local World MCP](../apps/world-mcp/README.md#first-private-import-from-codex) over stdio |
| Run your own Chamber Core host | [Local operator setup](SELF_HOST.md) |

The hosted server cannot browse your disk. The local bridge in this repository runs as a process started by your editor. The two servers have different tools and grants. The rest of this guide covers the hosted server.

For a hands-on example, [connect to Chamber MCP by GNT Network](https://chamber.gnt.network/mcp) and [test a speed change on a private Silver Lake copy](https://chamber.gnt.network/guides/chamber-mcp-draft-review). You can finish the exercise without granting release permission.

## Connect

Open [Connect MCP](https://chamber.gnt.network/mcp) and choose ChatGPT, Claude, Claude Code, Codex or Grok Bot. You can also open **World Agent → Connect MCP** in a world. For a client that supports remote MCP with OAuth, use:

| Setting | Value |
| --- | --- |
| Name | `chamber` |
| Server URL | `https://chamber.gnt.network/mcp` |
| Transport | Streamable HTTP |
| Authentication | OAuth through Chamber |

For **Codex CLI**, register the server from a terminal:

```sh
codex mcp add chamber --url https://chamber.gnt.network/mcp
```

For **Claude Code**, run this in the project terminal, then open `/mcp`, choose `chamber` and authenticate:

```sh
claude mcp add --transport http chamber https://chamber.gnt.network/mcp
```

Start authorization from your client. On the Chamber consent screen, check the profile, requesting app and return destination. You do not need to paste an API key or session token into a chat.

**Before approving:** the standard grant lets the app read source and private drafts in **all worlds owned by that profile**, create worlds and write drafts. It is not read-only or limited to the world you opened. Playing, hosting or administering someone else's world does not give you permission to edit it.

The optional publishing checkbox also lets the app release drafts, change directory visibility and cloning permissions, and replace public covers. Leave it unchecked for draft work. Access can renew for up to 90 days, even after you sign out. To stop access, open [Connected apps](https://chamber.gnt.network/mcp) and choose **Revoke** next to the app.

## Try it with a private draft

Use these prompts one at a time. The first makes no changes:

> Call `worlds`. Show my world names, IDs, live versions, listing status and preview links. Do not create or change anything.

To work on a new copy without touching the original:

> Create a private copy of Silver Lake using source `silver-lake`. Tell me the new ID. Review that copy and explain where player speed is configured. Stop before editing.

Then make a small change in the copy:

> Review the new copy by ID. If it already has a draft, stop and tell me. Otherwise stage a speed setting of 110. Compare the draft with the live version and give me a two-player test checklist. Do not release, list or change the cover.

Playtest the draft in World Agent. A saved draft is not a live update. If you choose to publish, confirm the world ID, base version and draft job you reviewed. **Releasing and listing are separate actions.** An unlisted world is hidden from the directory, not protected from people who have the link.

## Hosted tools

On connection, Chamber supplies server instructions with the host SDK and a
link to the [public integration contract](CREATOR.md). Call `guide` before
porting and `guide({world})` before editing. Compare `sdk.latest` (host),
`sdk.current` (game), and `sdk.recommended`. A settings-only game has no
server SDK target. Do not infer a project's SDK from its release number.

New hosted arenas start privately at v0 with a checked SDK 4 example.
Clones keep the source rules. For harvest, automatic actions or special
modes, use SDK 3 instead. Physics in `world.json` has its own version.
The agent adapts the game using the returned contract. Connecting alone
never installs dependencies, modifies a project or publishes anything.

| Tool | Purpose |
| --- | --- |
| `guide` | Target versions, public source links and inline SDK instructions. Optional `world` and `draft: true` select the actual target. |
| `worlds` | List owned worlds. Use the ID, not the display name, in follow-up calls. Includes version, `listed`, `cloneable` and the custom `preview` URL or `null`. |
| `upload_asset` | Upload private game media: `world`, `name`, and raw base64 `data` (16 MiB decoded). Merge name:hash into `assets.json` when staging. Use the local bridge for large files instead of passing base64 through chat. |
| `list_assets` | List the owner's uploaded media for one world. See [Uploaded media](CREATOR.md#uploaded-media) for the runtime API. |
| `review` | Inspect the live version, settings, files, history and draft job. Pass `file` to read source or `draft: true` to inspect a completed draft. |
| `create` | Create a private world by name. Optional `source`: an owned world ID or a public template that allows cloning. |
| `stage` | Save a private draft using `world`, reviewed `base`, `prompt` and `files`. Send complete contents of changed files only. Include the current `job` when revising a draft. For a speed-only edit, pass `files: {}` and integer `speed` from 60 to 140. |
| `brick_plan` | Propose a build for an active Brick Club request. The player approves the preview in the game. |

These tools require publishing permission:

| Tool | Purpose |
| --- | --- |
| `release` | Publish the reviewed `world`, `base` and `job` with `confirm: true`. If anything changed, review again before approving. |
| `set_visibility` | Show or hide a world in the directory with `listed: true` or `false`. Both require `confirm: true`. |
| `set_cloning` | Change whether others can make new copies with `cloneable` and `confirm: true`. Existing copies and play access are unaffected. |
| `set_preview` | Replace the public cover immediately. Send `world` and `image: {mimeType, data}` with raw base64, not a data URL. Returns a public URL even for an unlisted world. |

Covers must be static PNG, JPEG or WebP, exactly 16:9, from 320×180 to 3840×2160 and at most 450 KiB decoded. Chamber stores a WebP up to 1280×720. Never upload private material as a cover.

## Troubleshooting

- **A browser shows a setup page instead of JSON.** That's expected. Add the same URL to your MCP client and start OAuth there.
- **A world is missing.** Check which Chamber profile you authorized and whether it owns the world. A room invitation does not transfer ownership.
- **Publishing tools are missing.** Check the grant. To change permissions, revoke the old connection, authorize again and refresh the client's tool list.
- **A draft is stale.** Call `review` again. A matching live version is not enough: another edit can replace the draft job without changing that version. Compare both before staging or releasing. See [how to recover a changed MCP draft](https://chamber.gnt.network/guides/chamber-mcp-draft-conflict).
- **You expected `analyze`, `inspect` or `compile_rule`.** These require the [local bridge](../apps/world-mcp/README.md). Both connectors provide `guide`.
