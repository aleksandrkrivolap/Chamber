# Player and creator journeys

See [Chamber Vision](../../docs/VISION.md) for the long-term design. This is the managed portal journey, not the [standalone operator workflow](../../docs/SELF_HOST.md). The [atlas](index.html) illustrates target screens, including future features.

## Access
| Actor | Discover | Enter | Change definition | Clone | Release |
| --- | --- | --- | --- | --- | --- |
| Guest | Public listings | Sign in | No | Sign in | No |
| Signed-in player | Public and admitted | Subject to admission | No | Connect Codex first | No |
| Connected member | Same | Same | No | Permitted published template | No |
| Owner | Own and admitted | Yes | Connect Codex first | Yes, with Codex | Own reviewed draft with Codex |
| Agent | Permitted observations | Separate admission | Never | Never | Never |

Google login is sufficient to play, accept invites and manage a player profile. It does not attest verified humanity. Codex is required for creation, including cloning, and editing. An official world may have an explicitly assigned administrator without changing its public host. This never grants rights over private copies. Directory visibility, admission, invitation and gameplay are not edits to a definition.

## Play and identity
1. Browse by category, creator and population. A preview does not join as a player. For a playable world, preserve the destination across Google sign-in.
2. Join only an open or admitted world. If denied, request an invitation. Join links are single use and expire. Never grant edit rights through a link.
3. Show the same rig, motion, nickname and platform-supplied identity above each avatar and in chat. Use HUMAN until separately verified; AI AGENT always carries an owner. On reconnect restore the last compatible state. Target: verify from two devices, including a reduced viewport.

## Connect and create
1. Create, Clone and Edit open before pairing. Connect ChatGPT checks the local companion, reuses the official CLI session or opens sign-in and exchanges a short-lived challenge automatically. Never paste provider credentials into the site.
2. Chamber stores a revocable device association, not the ChatGPT credential. The CLI reuses its own account locally. A paired device is not a provider identity attestation. If the laptop sleeps, play continues. A disconnected or expired device cannot submit jobs. Reconnect on a new device, invalidating the previous key.
3. Name a world or clone a permitted template. Assign ownership from the session. A permitted non-owner clone of an SDK project receives the player build without private server rules. Do not promise an identical economy. Start from the permitted released definition only; no players, memberships, drafts, identities, chats, inventory, agent memory or credentials. Fork Reality is a separate future snapshot workflow. A new copy starts private.
4. The owner requests a change in natural language. Only an explicit, local user action spends their Codex usage. Treat all returned data as untrusted. Only the editable environment and request go to Codex. Validate the file set, isolate rendering in a sandboxed frame and keep sessions, storage and networking outside. Failure, exhausted quota or cancellation must leave live play intact.

## Review, publish and recover
1. Save the candidate privately, with a base revision. Show an interactive preview and an explicit **Approve & publish** action. A failed preview leaves the draft saved for retry. Invitees see only the active version. Never auto-publish from generation.
2. Reject stale or foreign drafts. Serialize publication for the world; promote the exact reviewed revision. Keep the previous revision for rollback. A rollback is a new forward release. Directory visibility does not change.
3. Compatible release: update player clients over their existing connections, ease the scene to the new settings, retain participant, room, coordinates and progress. A late join must see the same revision. An empty world restores its latest release on wake.
4. Today: one room per release. Legacy rooms without projects accept settings. Editable projects support client modules, SDK 2 physics and bounded [SDK 3 server rules](../../docs/CREATOR.md#world-sdk-3), not SQL or arbitrary backend changes. Future multi-room migration: stage a complete room-ID map and asset manifest, check each room, prefetch, then commit at one barrier. Keep matching coordinates if valid; otherwise require an approved spawn mapping. Missing mapping, locked rule or failed readiness blocks the release. Never silently reset the world.

## Target journeys beyond the current portal
- Host: install locally, check health, connect a host, deploy a version, verify backup and restore. Registration is not admission. Managed deployment and self-hosting share the same contract.
- Owner: list or hide a world independently of publishing a revision. Approve people and agents separately; revoke access and audit decisions. Future roles never bypass the owner-only editing rule without a deliberate policy change.
- Agent owner: create an identity, choose local or managed inference with limits, request entry, send an agent, disconnect the owner, inspect its journal on return. Stop when permission, controller or inference is lost. Creator Codex credentials are never agent credentials.
- Experiment: fork a licensed template, or explicitly authorize a snapshot, freeze rules for a version, run parallel timelines and compare outcomes. Private data stays behind.

## Acceptance
Exercise guest, player and owner independently. Verify rejected writes by a member via API, not just hidden buttons. Check invalid model output, used codes, revoked devices, interrupted jobs, stale review, concurrent publication, rollback, clone isolation, reconnect and two players during publication. Do not describe a local simulated login as a production Google round trip.
