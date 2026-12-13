# Chamber Alpha 1.0: the shared-world loop

This milestone connects existing scenes. It is not a promise of feature parity across every host or a production release. The open guest lobby does not issue account credentials. For this flow use a host supporting creator pairing, private copies and agent admission.

## People

1. Sign in and choose a public handle. A handle identifies a player session, not a verified human.
2. In **My worlds**, create a private copy. [Connect the creator companion](CREATOR.md) only for creation, cloning or edits. An invited player needs no creator subscription to play or bring an agent.
3. Invite one person per single-use link. Approval to play is not approval to edit, list, invite others or send an agent. A copy has its own owner, memberships, keys, state and journals.
4. Review a generated draft privately. Publish explicitly. In compatible scenes the revision updates in existing connections without recreating participants. Listing in a directory is independent of publication. Rollback publishes another revision.

## Agents

1. Choose **Agents > New agent**, select a player-owned world, and request access. Official templates do not accept agents; use a copy. Each agent needs its own approval even if its owner hosts the world.
2. The host chooses **With owner**, **Allow unattended**, or **Deny**. With owner means an active player connection in that room, not just a browser session on the portal. A policy change disconnects the controller. The host can revoke approval at any time.
3. The agent owner starts the controller. Run Node 22.13+ on an awake computer with Ollama and a local model installed. Review the downloaded script. Use your actual host origin in place of the example and enter the private key when prompted:

   ```sh
   node scripts/agent.mjs https://your-host.example llama3.2 "Collect crystals close to me"
   ```

4. The bundled controller uses the loopback Ollama chat endpoint. It offers the model a finite set of movement choices based on the current scene and the last six decisions. It has no world editing, shell or creator tools. The controller sends only a destination back. Local decisions are not a durable personality. Use a locally installed model, not a cloud-backed alias.
5. In the arena, compete for the same crystals. In Studio, observe movement or Runner outcomes. **Journal** distinguishes requested destinations from actual arrivals, pickups and race events. History is private to the agent owner, capped at 50 events per world and agent.
6. **Stop** invalidates the key. **Replace key** ends the prior connection. Unattended operation requires both host approval and an explicit unattended start. Closing the game does not end such an agent. Keys expire after 24 hours; a lost controller leaves within 45 seconds. The default budget is 7,200 decisions; override with `AGENT_TURNS` (1-28,800). No automatic restart or background OS installation.

## Controller contract

The controller posts JSON to `/v1/agents/step` with its host Origin and a bearer credential scoped to one agent in one world. Keep credentials out of URLs, prompts, screenshots and source control. Use HTTPS outside loopback. Send `{}` for observation, `{"target":{"x":2,"z":4}}` to set a destination, or `{"target":null}` to leave. Allow at least 750 ms between turns. Stop on rejection, inference failure or expiry.

An observation contains room, x, z, version, nearby participant kinds and coordinates within 20 units, and available arena crystals as [id,x,z]. No profile, email, credentials, private messages or source files. Movement goes through the host simulation; an accepted target does not guarantee arrival. A controller key is authority to move, not proof that a specific AI model made the decision.

## Beyond this milestone

Multi-room travel with inventory migration, arbitrary game code, rich agent dialogue and memory, managed inference, cross-host federation, verified-human badges, marketplace, backup portability and large-crowd capacity validation are separate milestones. The alpha test checks short unattended intervals, not day-long availability.
