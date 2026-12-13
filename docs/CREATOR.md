# Creator companion

Use Node 22.13+ and the [official Codex CLI](https://developers.openai.com/codex/cli/) on your own computer. The hosted portal needs a matching creator service. The local development terminal is not that service. No subscription is needed to play.

1. Choose Studio or clone a world you can enter. Sign in to the portal. Only use a trusted host and your own pairing code.
2. From the engine checkout run the login command shown by Studio: `node scripts/creator.mjs login https://your-host.example`. If needed, the CLI opens the official [ChatGPT sign-in](https://developers.openai.com/codex/auth/). Use an eligible account. A CLI set to API-key mode is not accepted. Enter the one-time Chamber code at the prompt, not in shell history. Check the connection in the portal.
3. Give the copy a name. Use Studio to describe a change. The prompt creates a pending draft, not a model request. Review the host and IDs, then run the generation command displayed for your draft on the paired computer: `node scripts/creator.mjs generate ORIGIN WORLD_ID JOB_ID`. Only run commands from your own trusted checkout. This invokes [Codex exec](https://developers.openai.com/codex/noninteractive/) once in a temporary, read-only workspace with a structured output schema. Usage depends on the signed-in account and its limits. No automatic API billing fallback.
4. Check the draft. The 3D preview shows the generated props, not a copy of live players. Publish explicitly or discard. Open Studio in a separate tab to stay in the game. Review a previous release to restore its settings as a new version.
5. Disconnect Codex from My worlds to revoke the Chamber device key. The local companion keeps its own per-origin device key under ~/.chamber-creator with owner-only permissions. Pairing lasts 30 days, one device per account. This is a device link, not proof of a paid subscription. Codex maintains its own credentials. Disconnecting Chamber does not sign out other Codex tools.

Instead of a checkout, download the standalone creator.mjs file in the portal. Run the same commands from the download directory using `node creator.mjs` instead of `node scripts/creator.mjs`. Review the file before running it.

## Scope
Allowed output is a palette, scenery kind/count/color, and speed as a percentage. See [manifest schema](../packages/protocol/manifest.js). The server rejects other fields, including executable source. Prompt changes require a new draft. One-room compatible releases only; no generated JavaScript, arbitrary game mechanics, room removal or automatic migration. Avatar and agent design screens describe later work. The service does not run a local AI process after your computer sleeps.

## Failure handling
If CLI generation fails, retry the pending command or discard the draft. A later submission cannot replace a completed review. If the version changed, reload before editing. A saved release that could not notify a live room can be picked up on the next connection. A restored version never moves participants back in time.
