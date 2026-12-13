# Creator companion

Use Node 22.13+ and the [official Codex CLI](https://developers.openai.com/codex/cli/) on your own computer. The hosted portal needs a matching creator service. The local development terminal is not that service. No subscription is needed to play.

1. Choose Studio or clone a world you can enter. Sign in to the portal. You can open your projects and compose a request before pairing.
2. Run `node scripts/creator.mjs serve https://your-host.example` once per session with your trusted portal origin. Leave the process running. It listens only on 127.0.0.1:47821 and checks the browser Origin. Local programs are trusted. Only run this for a site you trust to initiate model requests. Stop it with Ctrl+C.
3. Choose **Connect ChatGPT** and allow local network access if prompted. The companion checks the local CLI session and opens the official [ChatGPT sign-in](https://developers.openai.com/codex/auth/) if needed. No provider credentials go to Chamber. **Send** saves the prompt on the host and asks the local companion for one [Codex exec](https://developers.openai.com/codex/noninteractive/) in a temporary workspace. The CLI sends your request, current scene settings and the arena source it reads to OpenAI for inference using your ChatGPT access and limits. No automatic API billing fallback. Only the validated project and settings are submitted back. Pending drafts can be resumed.
4. Check the draft. Arena previews run the edited client with synthetic players, movement and pickups; they cannot move live participants. Other previews show generated scenery. Publish explicitly or discard. Studio opens beside the live game. Follow-up messages use the previous draft as input; other players see only the published version. Review a previous release to restore its settings as a new version.
5. Disconnect ChatGPT from Connection & access to revoke the Chamber device key. The local companion keeps its own per-origin device key under ~/.chamber-creator with owner-only permissions. Pairing lasts 30 days, one device per account. This is a device link, not proof of a paid subscription. Codex maintains its own credentials. Disconnecting Chamber does not sign out other Codex tools.

Instead of a checkout, download the standalone creator.mjs file in the portal. Run the same commands from the download directory using `node creator.mjs` instead of `node scripts/creator.mjs`. Review the file before running it.

## Scope
Arena clones include editable scene.js, release.js and settings.json. The companion supplies SDK.md with the state and input contract. The local CLI receives a minimal filesystem profile with writes scoped to this temporary project; no fallback to unrestricted shell access. The device key, server implementation and other worlds are not included. Treat cloned source as untrusted. Review changes before publishing; published client code is readable by admitted players.

Use up to 32 flat lowercase JavaScript modules (160 KiB serialized total), import three or ./name.js, and preserve the render/update contract. Network, accounts, storage, authoritative movement and pickups remain platform code. Studio templates outside the arena still support only [settings](../packages/protocol/manifest.js). No new server rules or multi-room migrations.

## Failure handling
If CLI generation fails, retry the pending command or discard the draft. A later submission cannot replace a completed review. If the version changed, reload before editing. A saved release that could not notify a live room can be picked up on the next connection. A restored version never moves participants back in time.
