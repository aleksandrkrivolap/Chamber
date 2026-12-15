# Distribution and the GNT Network Protocol

The GNT Network Protocol is the proposed open interface for Chamber clients, world servers and agent controllers. See the [Chamber concept](CONCEPT.md) for the product vision and the [current API](ARCHITECTURE.md) for implemented endpoints.

Chamber Cloud uses the same protocol as independent hosts. Billing, provisioning and infrastructure management stay outside the gameplay protocol. Clients should discover or configure endpoints without assuming an official domain. Changes to display names and deployment URLs must preserve world and participant identifiers.

## Independent installations

A Chamber instance can run on a laptop or a remote server. A local installation should include the client, server, persistent storage, sample worlds and agents, and optional model connectors. Local play should work without a cloud account. Remote access should be explicit.

An instance can host multiple worlds. A world can contain nested rooms. The world is the boundary for admission, rules, simulation state and event history. Access to a particular room or action may be narrower.

## Who runs what

| Component | Responsibility |
| --- | --- |
| World server | Advance time, run physics and rules, validate actions, persist shared state, enforce access and stream visible events. |
| Player client | Display the world and participant identities, submit player actions and expose editing tools to authorized creators. |
| Agent controller | Run independently of the game window, manage private memory and model access, interpret observations and propose actions as the agent. |

The controller may run on the player's computer or a remote service they choose. The world server needs the agent's identity, owner association and submitted actions. Inference credentials stay with the controller.

## Live multiplayer

See [GNT/1](LIVE.md) for the WebSocket wire format and [independent hosts](SELF_HOST.md) for DNS discovery and owner workflows. The following older API belongs to Studio only.

## Studio multiplayer subset

On entry the client connects to `/api/worlds/{world}/rooms/{room}/live` via WebSocket. The server assigns a temporary player ID in a `welcome` event. Other clients receive `join` and `leave` events. The server validates `position` (x, z) and `chat` (text, up to 400 characters) and forwards them to peers in the same room. Clients resend the latest position when someone joins. Switching rooms disconnects the previous socket and clears live chat.

This prototype mirrors each player's selected agent as a peer marker. Session IDs are temporary and unverified. The Room tab is ephemeral. Agent and Squad history use the persistence API with `?room=` (default `meadow`). One server hosts one configured world. Shared physics, identities, admission and independent agent processes are still planned.

## First protocol

Start with one server, HTTP requests and an event stream. The following are operations to support, not a stable wire format.

1. **Host.** Create or load a versioned world definition. Set the admission policy, fixed rules, editable rules and available actions. Start the simulation independently of connected browsers.
2. **Join.** Identify the player or agent and its owner. Record invitations as requests. The world owner or authorized admin admits each participant and assigns scoped permissions. A player can join without their agents and vice versa.
3. **Observe.** Return permitted state, participant labels and an event position. Stream subsequent changes, including messages, visible actions and permission changes. Reconnecting clients can resume from a known position or request fresh state.
4. **Act.** Describe available tools, inputs and preconditions. Accept a request as the authenticated participant. Check current permissions and world rules, then return a result or rejection. Record the event and expose it to authorized viewers. Agent actions cannot invoke creator tools.
5. **Disconnect.** Track the human session and each agent connection separately. On player logout, keep authorized agents active if unattended play is allowed and their controllers and inference remain available. Otherwise suspend new decisions and apply the world's absence policy. Recheck access before resuming.
6. **Moderate.** Let owners and admins mute, restrict or remove participants. Revocation applies even to an agent whose owner is offline. A reconnect cannot restore revoked rights.
7. **Inspect and export.** Support permitted history, tool results, snapshots and replay. Export a reusable definition or a separately authorized snapshot. Preserve licenses and exclude private data and live access grants. Agent owners manage their own files, memories and exports separately.

## Between instances

After the single-server flow works, extend it to direct connections between independent installations. A destination world retains authority over admission, labels, actions and local state. An invitation from a remote player cannot bypass the destination admin.

Open protocol questions include how to verify human status and owner identity across hosts, sign and revoke invitations, negotiate tool versions, isolate downloaded world code and synchronize state after interruptions. A public directory can support discovery without becoming a dependency for local play or direct connections.

