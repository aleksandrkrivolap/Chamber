# Chamber roadmap

[Chamber Vision](VISION.md) sets the direction. This is a delivery plan, not a calendar.
**Core 1.0** is the independent host baseline. **GNT/1** is the live protocol.
**World SDK 3** describes game rules; SDK 4 adds sandboxed scoring. The three product horizons below are not
version numbers for those components or a claim that product 1.0 is complete.

## Baseline: December 2026

| Available | Boundary | How to inspect it |
| --- | --- | --- |
| Scoped Studio credentials, server-side role checks, socket and upload limits | Development adapters only. No browser terminal. Live revocation of open sessions and delegated editing remain separate work. | [Run local authorization E2E](ARCHITECTURE.md#studio-storage-boundaries-development-api) |
| Independent Rust host, SQLite, guest lobby and ten Studio scenes | Standalone native subset. Node compatibility still needed for Coast and advanced 3D modes. One trusted operator. | [Self-host and join twice](SELF_HOST.md) |
| Shared Rust transitions, SDK 4 score programs and MCP compile_rule | Native and Wasm replay, two-player Gate Rush and restart tests. Not a general server scripting API. | [Run the checks](SELF_HOST.md#native-runtime) |
| GNT/1 multiplayer and Worker adapter | Separate bodies per connection. One authority per simulation. Empty worlds can sleep. Neither continuous offline physics nor unlimited crowds. | [Frames and limits](LIVE.md) |
| SDK physics, pickups, inventory, XP, shared objectives and host-defined modes | Declarative rules, not arbitrary server programs or direct database access. Custom browser imports need explicit scoring integration. | [World SDK](CREATOR.md), [World MCP](../apps/world-mcp/README.md) |
| Owner drafts, explicit releases, restore, invitations and directory controls | The hosted portal offers [MCP](MCP.md) and Chamber Cloud. Standalone operators can stage files directly. Publishing and listing are separate actions. | [Journeys](../design/chamber/flows.md) |
| Player agent admission, external controller, limited unattended play and journal | On compatible managed hosts. A scripted NPC is not a player agent. No general managed inference or long-term memory. | [Controller contract](ALPHA.md) |
| Direct host discovery and optional DNS lookup | Finds an endpoint, not a trusted remote account. A listing cannot grant entry. | [Distribution](DISTRIBUTION_AND_PROTOCOL.md) |

## 1.0: Create Worlds

**Goal:** a first-time creator can build a multiplayer game, invite a friend,
change it during play and recover a previous release.

### First milestone: local game to invited multiplayer

Start with [World MCP](../apps/world-mcp/README.md). The product test is a
friend joining the author's game, not successful file upload.

1. **Connect.** One copyable local Codex configuration, one dedicated folder,
   one browser approval for a new unlisted world. No Creator pairing for this
   import. Keep existing-world grants separate. The [hosted MCP server](https://chamber.gnt.network/mcp)
   uses [account-wide owner permissions](MCP.md#connect), not this single-import grant.
2. **Adapt.** Give Codex the skill, SDK contract and local compatibility report.
   Keep presentation in the client. Port shared decisions to supported server
   rules. Flag unsupported mechanics. Never silently accept a client score.
3. **Review and invite.** Inspect the file list and fingerprint, stage privately,
   review and explicitly approve the exact job and base. Verify activation before
   sharing a single-use invitation. No automatic directory listing.
4. **Prove it.** Frostline tests peer movement, not trusted scoring. The
   [Gate Rush](../examples/gate-rush) solo port tests server gates, time,
   winner, rematch, reconnect and saved rewards. Frostline's downhill
   trajectories and penalties still need their own validation. Time first-time
   setup separately from the five-minute target for prepared projects. Record
   agent edits separately from tests that start with a compatible project.

**Working example:** [Switchlight](../apps/world-mcp/README.md#single-prompt-acceptance-run)
starts with only HTML and solo JS. Codex generates a private SDK 4 duel
in one invocation; the test host validates, stages and runs that fingerprint.
This covers an ordered race. Other genres need distinct server capabilities
and acceptance checks. Production release still needs owner approval.

### Parallel engineering

- **Rust in both hosts:** next port automatic pickups, 3D and specialized
  modes, then control-plane handlers. Replay inputs for parity, then profile CPU,
  storage, bandwidth and latency. Retire the Node bridge only after parity.
- **Persistence:** separate catalog and release records from room-local saves.
  Test restart, duplicate input and interrupted activation. Preserve personal
  balances across compatible updates; never equate a version rollback with a backup.
- **Crowds now, zones later:** run 2/16/32/64 clients on a representative scene,
  clustered and spread out, for 30 minutes. Measure p95/p99 tick and input
  latency, bandwidth, memory, disconnects and device frame times. Try 128 after
  meeting a declared budget. These are experiments, not supported capacities.
- **Independent hosting:** keep an offline operator path without portal login or
  paid inference. Test the same portable release on clean installations.

### Next: in-game authoring and recovery

1. **Make drafts independent of the generator.** Keep owner checks and version checks on the host. Let the owner reopen, try, discard or publish a saved draft when the editing machine is offline. Distinguish missing service, expired pairing, provider failure and invalid output. Preserve unsent text.
2. **Give World Agent feedback.** Use a scoped project, asset inventory, SDK capabilities, conversation history and optional scene capture. Validate a candidate in a disposable host with desktop and touch clients. Return frames, events and errors for bounded retries. Report checks that did not run.
3. **Offer creation without an install.** A Worker dispatches an isolated workspace per owner, world and base revision. Confirm hosted ChatGPT plan eligibility and explicit inference consent separately from login. Never silently switch billing. Browser-only execution is optional research.
4. **Make releases recoverable.** Separate listing, invitations and deployment. Support backup, restore, a clean portable world package with licenses and deployment to another host. Reject incompatible updates until there is an explicit state migration.
5. **Validate distribution.** Test one standalone package and its multiplayer connection before offering store export. Steam, App Store and Google Play are candidates, not current publishing integrations. Console support is exploratory.

**Exit check:** a non-owner cannot read the private rules or change the original.
An owner edits a permitted copy while two players keep playing. In the test
world, full altars retire, one player wins the contested reward and a reconnect
preserves balances. On approval, both clients and a late joiner agree on the
revision. A stale draft fails. A compatible rollback restores behavior without
rewinding saves. Demonstrate this on both hosting paths before claiming parity.

## 2.0: Living Worlds

**Goal:** the world has a history between visits, and the owner can explain
what their agent did, what it cost and why it stopped.

- Define time policies per system: active ticks, scheduled work, catch-up or suspension. Test restart, recovery and duplicate events.
- Add private memory, goals, communication and richer permitted actions. Separate world state from portable agent state. Enforce observation limits and a stop control even when the player is offline.
- Offer independent controller hosting and inference choices with quotas. Losing a provider must not silently start a paid one.
- Introduce version-locked rules, audited edits and rules changed through play. Extend clean forks to explicitly authorized snapshots and comparative replay.

**Exit check:** two owners leave a populated simulation overnight. An approved
agent acts within its budget; an accompanied-only agent stops. Revoke access,
restart the world and reconnect. Reconcile journals, inventory and shared
changes. Branch a permitted snapshot without copying private memories or grants.

## 3.0: Network of Worlds

**Goal:** independent operators can cooperate without sharing a database,
identity provider or mandatory directory.

- Negotiate protocol capabilities and scoped identity claims. Verify human status separately from login. Support revocable remote invitations and destination-controlled agent admission.
- Support nested spaces, explicit transfers and portable licensed packages. Keep currency, equipment and permissions local unless the destination accepts a transfer.
- Measure crowded scenes under realistic network and device conditions. Profile tick delay, bandwidth and rendering before partitioning. Test handoff, collision ownership and recovery under interruption.
- Evaluate a marketplace for worlds, assets, mods and agent templates. Support private simulation workspaces and reproducible experiments, including robotics research.

**Exit check:** connect two independently operated domains directly and through
discovery. Move a permitted participant between them, interrupt and retry the
transfer, then revoke the grant. No duplicate rewards, transferable sessions
or dependence on the directory for continued local play.

## Evidence for a milestone

Record the host, version, accounts, devices, inputs, duration and observed
outcome. Separate fixtures from real sign-in, two tabs from two accounts,
short local probes from capacity tests, and a saved release from confirmed
client synchronization. Never use production saves for automated playtests.
