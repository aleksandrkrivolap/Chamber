# Distribution and the GNT Network Protocol

The GNT Network Protocol connects clients and independently operated hosts.
[GNT/1](LIVE.md) describes the live messages in use. [Self-hosting](SELF_HOST.md)
covers the independent server, operator grants and discovery. The broader
[Chamber Vision](VISION.md) includes cross-host federation, which is not
implemented by discovery alone.

Chamber Cloud uses the same protocol as independent hosts. Billing, provisioning and infrastructure management stay outside the gameplay protocol. Clients should discover or configure endpoints without assuming an official domain. Changes to display names and deployment URLs must preserve world and participant identifiers.

## Independent installations

A Chamber instance can run on a laptop or a remote server. Core 1.0 includes the client, server, SQLite persistence and sample worlds. Local guest play works without a cloud account. Remote access requires explicit configuration. The managed account and agent-controller services are not bundled.

An instance can host multiple worlds. A world can contain nested rooms. The world is the boundary for admission, rules, simulation state and event history. Access to a particular room or action may be narrower.

## Who runs what

| Component | Responsibility |
| --- | --- |
| World server | Advance time, run physics and rules, validate actions, persist shared state, enforce access and stream visible events. |
| Player client | Display the world and participant identities, submit player actions and expose editing tools to authorized creators. |
| Agent controller | Run independently of the game window, manage private memory and model access, interpret observations and propose actions as the agent. |

The controller may run on the player's computer or a remote service they choose. The world server needs the agent's identity, owner association and submitted actions. Inference credentials stay with the controller.

## Discovery today

1. Connect directly to a known game origin or discover a host through an optional registry. The DNS TXT mechanism advertises an origin; it does not make the registry a game proxy.
2. Read `/.well-known/gnt` and resolve a listed ID via `/v1/resolve/{world}`. Treat IDs as local to the origin. Two installations can both have a world named `lobby`.
3. Authenticate at the destination under its admission policy. Never pass source cookies, operator keys, invites or model credentials to another origin. Changing a domain requires an explicit migration, not just a new display name.

## World cloning policy (optional host capability)

Hosts supporting cloning can include a boolean `cloneable` in
`GET /v1/resolve/{world}`, world listings and owner metadata. This is the
owner's permission for other accounts to make a new world from the released
definition. A missing field is not permission. Check runtime support and
admission separately. Never derive a role from the request body.

- After admission, `canCloneWorld(role, cloneable)` in `@gnt/protocol/access`
  permits players and admins only when the flag is true. Owners may always
  duplicate their own supported worlds. Check the current policy again when
  committing a copy. A refused copy returns HTTP 403.
- Only the owner can change the policy (`can(role, 'set_cloning')`). The hosted
  API accepts `POST /v1/cloning` with
  `{"world":"example","cloneable":false,"confirm":true}` and returns
  `{"id":"example","cloneable":false}`. Hosted MCP exposes the same input as
  `set_cloning` with publishing permission; read the flag via `worlds`.
- Chamber Cloud defaults to true for existing and new worlds, including
  copies. A policy change does not change visibility, play access, game
  version or previous copies. It does not protect assets delivered to players.

This is a discovery and management extension, not a gameplay message.
Independent hosts without cloning may omit the field and operations.

## Live multiplayer

See [GNT/1](LIVE.md) for the WebSocket wire format and [independent hosts](SELF_HOST.md) for DNS discovery and owner workflows. The following older API belongs to Studio only.

## Original Studio development API

This development transport is not a public GNT/1 login. A server-issued key authenticates GET /api/session and subsequent HTTP requests with Authorization: Bearer. Missing, expired and foreign keys fail closed. The session response supplies the world and role; the client cannot set either. Only Owner can access files or submit mutations. Other participants get a limited roster, except Agent which uses only the socket.

For a room the client offers two WebSocket subprotocol values: gnt.studio.v1 and key.<private-key>. The server selects only gnt.studio.v1. Do not log the handshake headers. Viewer cannot join this bidirectional socket. The client connects to `/api/worlds/{world}/rooms/{room}/live` via WebSocket. The server assigns a temporary player ID in a `welcome` event. Other clients receive `join` and `leave` events. The server validates `position` (x, z) and `chat` (text, up to 400 characters) and forwards them to peers in the same room. Clients resend the latest position when someone joins. Switching rooms disconnects the previous socket and clears live chat.

This prototype mirrors each player's selected agent as a peer marker. Socket IDs are temporary and do not establish account identity. The Room tab is ephemeral. Agent and Squad history use the persistence API with `?room=` (default `meadow`). One server hosts one configured world. These limitations describe this prototype only, not live Studio scenes or the separate [controller workflow](ALPHA.md).

## Target lifecycle

These operations describe responsibilities across hosts, not a list of shipped
endpoints. See the [roadmap](ROADMAP.md) for which parts exist today.
1. **Host.** Create or load a versioned world definition. Set the admission policy, fixed rules, editable rules and available actions. Start the simulation independently of connected browsers.
2. **Join.** Identify the player or agent and its owner. Record invitations as requests. The world owner or authorized admin admits each participant and assigns scoped permissions. A player can join without their agents and vice versa.
3. **Observe.** Return permitted state, participant labels and an event position. Stream subsequent changes, including messages, visible actions and permission changes. Reconnecting clients can resume from a known position or request fresh state.
4. **Act.** Describe available tools, inputs and preconditions. Accept a request as the authenticated participant. Check current permissions and world rules, then return a result or rejection. Record the event and expose it to authorized viewers. Agent actions cannot invoke creator tools.
5. **Disconnect.** Track the human session and each agent connection separately. On player logout, keep authorized agents active if unattended play is allowed and their controllers and inference remain available. Otherwise suspend new decisions and apply the world's absence policy. Recheck access before resuming.
6. **Moderate.** Let owners and admins mute, restrict or remove participants. Revocation applies even to an agent whose owner is offline. A reconnect cannot restore revoked rights.
7. **Inspect and export.** Support permitted history, tool results, snapshots and replay. Export a reusable definition or a separately authorized snapshot. Preserve licenses and exclude private data and live access grants. Agent owners manage their own files, memories and exports separately.

## Between instances

The next step beyond endpoint discovery is an authenticated handoff between independent installations. A destination world retains authority over admission, labels, actions and local state. An invitation from a remote player cannot bypass the destination admin.

Open protocol questions include how to verify human status and owner identity across hosts, sign and revoke invitations, negotiate tool versions, isolate downloaded world code and synchronize state after interruptions. A public directory can support discovery without becoming a dependency for local play or direct connections.

