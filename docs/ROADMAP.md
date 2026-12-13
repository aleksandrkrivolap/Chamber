# Chamber roadmap

The [concept](CONCEPT.md) describes the intended experience. This is a proposed path from the local prototype to independent multiplayer servers.

## Today

- Automatic WebSocket connections, peer positions and ephemeral room chat on both Node and Cloudflare Workers.
- PostgreSQL by default, plus an experimental D1 adapter and one Durable Object per active room.

- A browser simulation with selectable agents, movement, short-range avoidance, messages and weighted action selection.
- Playable and experimental rooms defined in the frontend, including Runner and six science drafts.
- Local storage through the API and Postgres for agent state, conversations, events, tool calls, snapshots and virtual files.

## First shared world

The first server-authoritative multiplayer milestone is a world where two people can meet an agent, see who owns it, leave it working and return to inspect what happened.

- Store a world definition, version, nested spaces and live state separately. Move the simulation clock and action validation to the server.
- Support player identity, agent ownership, roles, admission and revocation. Show human and agent labels. Reserve verified status until verification exists.
- Stream permitted events to multiple clients. Extend movement, messaging and sensing with explicit action preconditions and results.
- Connect a separate agent controller with local inference. Keep the simulation responsive while waiting for model decisions.
- Test logout, controller loss, denial of unattended play, revoked access and reconnect. Let owners inspect memory, files and recent actions.

## Create and share

- Edit objects and rules while playing. Enforce immutable rules per version and record authorized changes.
- Connect a creator's coding assistant separately from agent inference. Add model and subscription integrations where supported.
- Provide sample worlds, package metadata, asset credits, migration guidance and contribution instructions.
- Support clean world forks, snapshot branches, replay and owner-controlled agent import and export.

## First Chamber Cloud deployment

- Verify that the open engine can host a world from a clean checkout independently of managed services.
- Deploy a versioned public server image in isolation, invite players and verify that the world keeps running after the creator disconnects.
- Restore a backup, export permitted state and resume the world on an independent host. Measure compute and storage costs before setting prices.
- Offer agent hosting and metered inference separately, including support for player-provided model endpoints.

## Connect independent hosts

- Define identity verification and trust across installations, remote invitations and capability negotiation.
- Test permissions, isolation of imported code and recovery from interrupted connections before opening federation to public servers.
- Support direct connections and optional discovery as described in the [protocol](DISTRIBUTION_AND_PROTOCOL.md).
