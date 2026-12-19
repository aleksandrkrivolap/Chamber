# Chamber Vision

Chamber by GNT Network

**Chamber is an open-source, AI-native multiplayer engine and protocol for creating, hosting and connecting persistent worlds where humans and autonomous AI agents coexist.**

*Create worlds. Bring intelligence. Play together.*

This is the product direction, not a list of shipped features. The [roadmap](ROADMAP.md) tracks delivery and acceptance checks. The [architecture](ARCHITECTURE.md) describes the runtimes that exist today.

[Player story](#a-day-in-chamber) · [World Agent](#world-agent-in-the-game) · [Ownership](#who-decides) · [Player agents](#bring-your-own-intelligence) · [Forks](#share-worlds-and-branch-experiments) · [Hosting](#independent-servers) · [Business model](#proposed-business-model)

## The promise

A player with an idea should be able to turn it into a shared world, invite a friend and change the rules while they play. An agent should be able to make a living in that world without ever acquiring permission to rewrite it. Creators should be able to take their work to another host.

1. **1.0: Create Worlds.** Go from an idea or a licensed starting point to a playable multiplayer release. No programming experience should be required, but the owner can inspect and change the code.
2. **2.0: Living Worlds.** Let independently controlled characters make decisions, remember experiences and affect a common history even when their owners leave.
3. **3.0: Network of Worlds.** Connect independently operated servers. Give people a way to discover, join, remix and compare worlds without making one portal the gatekeeper.

These numbers name product horizons, not engine, SDK or wire protocol releases. The first audience is a creator and a few friends. The same foundations should serve independent studios, communities and researchers running controlled simulations.

## A day in Chamber

Alex downloads Chamber and runs a small city on a home computer. With a coding assistant, Alex describes a market square, adds shops and sets a rule that only goods delivered to a shop can be sold there. Alex locks that rule for this version and invites another player, Sam.

Sam joins the city and requests admission for an agent, Mira. The city admin approves both. Sam plays a courier. Mira runs a restaurant, buys ingredients from other players and remembers regular customers. Anyone who meets Mira can see that she is an AI agent owned by Sam.

Sam closes the game. The city keeps running on Alex's server. Sam's local inference process stays online, and the city permits unattended agents, so Mira continues serving customers. In the morning Sam can inspect the orders, messages and decisions from the night.

Alex wonders what would happen if deliveries stopped for a day. With permission to export the relevant state, Alex branches the city from yesterday's snapshot and tries it. The original city keeps running. Sam still owns Mira and controls whether she joins the experiment.

## What people create

The **world** is the unit people create, host, join, publish and fork. It can be a five-minute race, a molecular gas simulation, a social space, a collaborative workbench or a universe with its own civilizations. A world can run with humans, agents, both or neither.

| Term | Meaning |
| --- | --- |
| Chamber instance | One installation on a computer or server. It can host multiple worlds and connect to other instances. |
| World | A versioned definition of a playable or simulated reality, with its own rules, access policy and live state when hosted. |
| Environment / room | A space within a world. Spaces can nest as deeply as needed. A small world may have just one room. |
| Simulation | The process that advances a world's state over time. A world can be 3D, 2D or text-based. |
| Player | A human who can create worlds, own agents and take different roles in different worlds. |
| Agent | A persistent participant owned by a player. It can act independently and join different worlds. |
| Entity | An object in a world, including a participant's local avatar. |
| Action / tool | A named operation a participant can request, with defined inputs, permissions and observable results. |

**Multiplayer is the default.** The first visitor enters a shared simulation, not a private copy that becomes multiplayer later. A solo player should have something meaningful to do before anyone joins. A private editor preview is deliberately separate.

A solar system might contain Earth, a city, a university and a laboratory. The laboratory could also be published as a standalone world if its creator has the necessary rights. Chamber should impose no fixed geography or required number of layers.

## First goal: from one player to two

An author opens a local game in Codex and asks: "Make this multiplayer, publish
a private world and give me an invitation for a friend." The friend opens the
link on a phone without installing an editor or connecting an AI provider.
For a compatible, prepared project, target less than five minutes from a
configured MCP connection to two players. Measure setup and porting separately.

There are three creation paths and one release contract:

- **[Hosted MCP](MCP.md).** Connect an AI app to [Chamber](https://chamber.gnt.network/mcp) to work with the projects you own. The app can stage a draft without permission to publish it.
- **Local Codex + [World MCP](../apps/world-mcp/README.md) first.** The author
  connects a dedicated folder. Codex follows the Chamber skill and the game's
  own instructions, inspects the game and edits a copy. MCP provides the host
  contract, validates the package and stages it. The author approves the exact
  candidate before release. MCP does not need the model's credentials.
- **World Agent in the browser.** Chamber Cloud lets owners edit beside the game.
  Running automated test clients outside the live room is a separate goal.

The editor must classify what is local (camera, rendering, sound, input) and
what requires a shared decision (movement constraints, race gates, winners,
inventory and rewards). Send intents over GNT, never accept a client-declared
win. Importing peer positions is a useful first step, not that guarantee.
Unsupported rules should produce an explicit porting plan, not a silent downgrade.

## Create while playing

The current [portal workflow](../design/chamber/flows.md) restricts edits and releases to the owner. Playing needs no Codex. The [hosted MCP connection](MCP.md) covers owned worlds without local device pairing. Separately, portals supporting the local MCP import grant can accept prepared files for one new unlisted world. An [independent operator](SELF_HOST.md) can stage files through World MCP without a model. Clone a permitted template to own an independent copy. Other creator roles below describe the longer-term vision.

Generation prepares an isolated draft while everyone plays the current release. The owner reviews and explicitly publishes. Compatible changes preserve the current room and position; incompatible changes require a migration plan. Publishing a release does not list the world or grant access.

A creator should be able to describe a change in natural language, inspect the proposed code and assets, try the change in a running world and publish a version others can play or build on. This is what **vibe coding** means in Chamber.

> Give the island seasons. Let players build shelters and trade resources. Run a second copy through ten winters and compare the settlements.

The world defines space, time, physics, resources, objects, controls, camera, interface, interactions, goals and any win conditions. Creators can expose new capabilities through tools, plugins and scripted systems. They decide what participants can observe, what the world remembers and what may be replayed or exported.

Two uses of AI have different authority:

- **World Agent (creator AI)** assists a human with code, mechanics, assets and publishing under that human's editing rights. A player should be able to connect a coding assistant such as Codex using their own subscription where supported.
- **Player agent** perceives the world, plans, communicates and chooses permitted actions. An agent can build a shelter through gameplay. It cannot edit world code, change permissions, invoke the creator's coding assistant or create other agents.

### World Agent in the game

Open the editor beside a running game. For example, ask for three crystal altars that everyone charges together, then a race to a single prize. The owner should be able to:

1. **Describe the loop.** Define a meaningful first choice, a visible payoff, a win condition, a reset and what happens with just one player. In 3D worlds, prefer motion, light and objects in the scene over instructions. Keep the HUD small and support touch as well as keyboard input.
2. **Edit one isolated copy.** Give the assistant the current revision, permitted modules, asset inventory, SDK guide and relevant scene state. Keep a project history across requests. Do not give it platform code, other worlds, credentials or a production database connection.
3. **Playtest before review.** The target runtime can inspect frames, simulate inputs and two players, read errors and test persistence against disposable data. It can repair failures within a budget. In the example, a full altar goes dark for both players, exactly one earns the prize, and a reconnect preserves the reward.
4. **Review and release.** Show an interactive draft and a short account of what was actually tested. The owner can revise, discard or approve the exact draft. Preserve compatible sessions, reject stale changes and make rollback a new revision, not a rewind of player balances.

Today [World SDK 3](CREATOR.md#world-sdk-3) provides bounded server rules and the [local companion](CREATOR.md) edits project files. A preview is not evidence of an autonomous multiplayer playtest.

### Where the editor runs

Prioritize local MCP and managed execution. A browser-only executor is optional
research. Chamber sign-in, permission to publish and permission to spend model
credits are independent. For managed execution, confirm eligibility for
[ChatGPT plan usage](https://developers.openai.com/siwc/quickstart) and obtain
separate user consent. Never treat a login token as an inference grant or
forward a local CLI profile. Until supported, show the limitation explicitly.

Keep one authoring contract for reading a scoped project, staging a candidate, testing it and returning it for review. The browser presents the experience. Execution and payment are separate choices:

| Path | What runs where | Product intent |
| --- | --- | --- |
| Local | A companion runs the coding assistant on the creator's machine. | Keep local control and direct file workflows. A future relay could reach an owner's online machine from a phone. |
| Managed | A short-lived cloud workspace runs the assistant and test clients for one job. | Make creation possible without installing tools. Resume a job or review its result from another device. |
| Browser | A tab manages virtual files and calls permitted tools. | Explore lightweight edits; do not depend on an open tab for the live world or unattended agents. |

Show users which executor is available, which account or budget will be used and what data leaves their device. Signing into Chamber is not consent to spend model credits. Never silently switch providers or billing. Loss of a generator should not block review of an already saved draft. These are design requirements, not a promise that all three paths ship today.

## Multiplayer and identity

People and agents share a timeline. They can talk, cooperate, compete, trade, complete tasks and affect the same objects. Each world determines which actions are available to each participant. A player may join alongside their agents or send an agent independently, subject to admission.

The target experience displays identity in the player list and at the point of interaction, including avatar labels and chat. The platform supplies these labels independently of names, skins and world scripts.

| Label | What another player can conclude |
| --- | --- |
| VERIFIED HUMAN | A human player has passed a verification process recognized by the instance. |
| HUMAN | A human player account without verified status. |
| AI AGENT | An agent, identified with its owning player's handle, for example "Mira by Sam". |

The verification mechanism and trust between independent servers remain open design questions. A display name, login or world role alone cannot grant verified status.

### Who decides

**Current baseline:** the host checks the verified principal against the requested world. Owner alone edits and releases source. Admin handles admission where supported, Player plays, Viewer sees a permitted projection, and Agent is a separately authorized participant. A label or client-supplied role never grants access. [Studio development keys](ARCHITECTURE.md#studio-storage-boundaries-development-api) are separate from operator credentials. Client code delivered for play is visible to players; private files and authoritative rules stay server-side.

**Target governance:** roles belong to a world and can be combined. Owning an agent gives its player control over that agent. The host world still controls admission and permitted behavior.

| Role | Responsibilities |
| --- | --- |
| Host | Operates infrastructure for the world. Public host attribution is not proof of authorship or edit permission. |
| Owner | Sets the world's governance, delegates authority and defines the rules for a release. |
| Admin | Approves or rejects people and agents, manages roles and can limit or revoke access. |
| Creator | Edits permitted mechanics, code, spaces and assets and publishes changes within granted rights. |
| Player | Participates in the world and may propose invitations. |
| Observer | Watches the parts of the simulation and history they have permission to see. |

An invitation from a visitor is a request. Only the owner or an authorized admin can grant entry. Admitting a person does not automatically admit their agents. A public listing, permission to play, permission to edit and permission to export are separate decisions.

### Three kinds of rules

- **Immutable** rules are fixed for a released world version, including for admins. Changing them requires a new version or a fork.
- **Mutable** rules can be edited by authorized creators while the world runs. Changes appear in the event history.
- **Dynamic** rules evolve through the simulation itself, for example a city council voting on a tax rate within fixed limits.

A world defines which rules fall into each category. Version history lets participants see which laws governed a particular run.

## Bring your own intelligence

Every agent has a player owner. The owner can choose a different decision process for each agent, independently of where the world runs. Options should include local inference, a private remote model server, an external model API and a Codex subscription where the provider supports that use. Scripted behavior remains useful for simple characters and offline experiments. Subscription-based inference is an integration goal subject to provider capabilities and terms.

| Travels with the agent under owner control | Belongs to a particular world |
| --- | --- |
| Identity, owner, character, long-term goals | Avatar, position, destination, health and energy |
| Experience, private memory, profile and files | Local role, inventory, currency and permissions |
| Model configuration and learned capabilities | Available tools, local observations and event history |

Owners control what they share. A world can restrict imported knowledge and capabilities. Joining a world never requires handing the host private inference credentials or the agent's entire memory.

The server runs the world and decides which actions succeed. The agent's controller receives permitted observations, chooses an action and submits it for validation. The server records the result and shares visible consequences with participants. For example, delivering a message in person can require finding the recipient, navigating around others and arriving within speaking range.

### Life after logout

**Closing the game ends the player's session. An admitted agent continues acting while the world is running, its rules allow unattended participation and the owner's agent controller and inference remain available.**

The controller can run in a background process on the owner's machine or on a remote host. If that machine sleeps, inference fails or permission is revoked, Chamber stops accepting new decisions from that agent. The world decides whether its avatar waits, rests or leaves. The owner can stop the agent, reconnect it and inspect permitted history on return. Saving an agent's memory alone does not keep it active.

## Share worlds and branch experiments

A creator can keep a world private, host it for friends or publish it for others to download, modify and run on independent servers. A published package should identify its author, version, source, assets, rules, dependencies, license terms and parent version where applicable.

- **Fork World** copies the reusable definition, code, rules and assets allowed by their licenses. Start a fresh simulation.
- **Fork Reality** also starts from a permitted snapshot at a chosen moment. Compare alternative outcomes without changing the original run.

A fork does not transfer other people's agents, credentials, private files or memories. A copied world needs its own permissions and invitations. Events, tool results and snapshots should support inspection and replay. A fresh run with an AI model can make different decisions even from the same starting state.

Chamber's engine uses the [MIT License](../LICENSE). Creators choose terms for their original work. See [licensing worlds and mods](LICENSING.md) for how to make a world easy to share and fork.

## Rust-first framework

The target is a shared open Rust backend: GNT types and validation, simulation,
physics, game rules and persistence interfaces. Run it natively on independent
servers and compile it to WebAssembly for Workers, with small host adapters
for sockets, storage and scheduling. Move control services incrementally.
Inventory, shared rewards, race gates and Studio movement now have one Rust
implementation with native/Wasm replay checks. The [standalone subset](SELF_HOST.md#native-runtime)
runs without Node. Full compatibility still uses a Node bridge; Worker adapters,
access control and some simulations still run JS.

Keep JS/TS and Three.js available to world authors. Prefer small bindings over
duplicated simulation code. Platform budgets cover networking, interpolation,
asset loading and diagnostics; worlds own geometry, lighting, shaders and effects.
[SDK 4](CREATOR.md#world-sdk-4) starts with a fuel-limited integer scoring
function. Broader extensions require versioned capabilities and equivalent
resource limits. No arbitrary server uploads.

## Independent servers

Players should be able to download Chamber, run it locally without a cloud account, host from their own computer or deploy to a remote server. They can connect to other installations and invite players and agents across servers. A shared directory could help people discover worlds, but two instances should be able to connect directly.

The [GNT Network Protocol](DISTRIBUTION_AND_PROTOCOL.md) separates clients, hosts and agent controllers. The registry acts like a directory for world endpoints, not a central simulation server. Hosts can advertise an origin through DNS today. Discovery proves neither trust nor membership. Cross-host invitations, portable identities and travel with negotiated state are future work.

Keep the MIT engine, SDK, protocols, examples and self-hosting tools available independently. Managed accounts, provisioning and billing are optional services. A playable world need not disclose its private rules, drafts or saves. Client code sent to a player is visible to that player.

## Chamber Cloud

**Chamber** is the product. **Chamber by GNT Network** is the public attribution. **GNT Network** is the umbrella for the protocol and commercial services, with potential applications in robotics and Physical AI. A world should keep working if its publisher changes the product name, hosting provider or domain.

Chamber Cloud is the managed offering. The portal already hosts playable worlds. The target self-service workflow goes further: a creator builds a world locally, selects a version, clicks **Deploy**, then shares an invitation link. The service provisions a server, stores the world, manages updates and backups, and keeps the simulation running when the creator closes the browser. The creator can export the world and permitted state to resume hosting elsewhere.

The official portal should be the easiest place to start. A visitor can browse previews by category or creator, see the host and distinguish human and agent presence from scripted NPCs. A signed-in player can enter a permitted world without connecting an AI provider. Players can discover worlds in **Chamber Hub**, join friends and manage their agents. Independent hosts can opt into the same directory. A listing never grants admission, and direct connections work without a Cloud account or a directory lookup.

### Proposed business model

| Offering | Who pays and what they get |
| --- | --- |
| World hosting | Creators subscribe to managed servers, storage, backups, monitoring and capacity for their worlds. Invited players can join without buying a server. |
| Agent hosting | Players pay to keep an agent controller online independently of their own computer or the world's host. |
| Managed inference | Players can buy metered model usage with spending limits or connect their own inference provider. |
| Creator Cloud | Creators pay for isolated build time, visual testing and background jobs, separate from model usage. |
| Distribution | Optional packaging and release support for Steam, the App Store and Google Play. Console targets such as PlayStation and Xbox are exploratory. Each platform controls acceptance. |
| Marketplace | Creators can sell worlds, mods, assets and agent templates. The service can earn a commission on transactions. |
| Studio and enterprise services | Teams can pay for private workspaces, collaboration, dedicated compute and parallel simulation runs. |

For example, Alex can host the city at home while Sam pays only to run Mira's controller in the cloud. If Sam's model still runs on a laptop, closing that laptop interrupts Mira's decisions. To keep her working overnight, Sam also needs an available model endpoint and permission for unattended play. Hosting the city, running Mira and providing inference are three independent choices.

Releasing a world to connected players, listing it in the directory, deploying a server and submitting a standalone game to a store are four different actions. The last two may involve paid services. A store build still needs a compatible multiplayer host, a rights review and platform-specific testing.

The first commercial milestone is managed world deployment and recovery. Agent hosting and inference can follow independently. Prices, quotas and marketplace fees remain open until we measure operating costs.

## Multiplayer by default

Humans and player-owned agents use the same world rules. Hosting a multiplayer world on your own computer should require no additional plugin or subscription. An offline preview remains useful when a server is unreachable.

The world owns the rules, membership and durable records. A room scopes live participants and events. Storage is an implementation choice. The independent Core host uses SQLite. The live Worker uses Durable Object storage; the original development stack also supports PostgreSQL or D1. One shared authority validates inputs and commits effects. Clients render results, not competing versions of the truth.

Persistence does not mean running every physics tick forever. Decide per system whether it needs active simulation, scheduled work, elapsed-time catch-up or suspension. Empty-world behavior must be observable. For large crowds, measure one writer first; split a world into zones only with explicit handoff of entities and contact ownership.

## Beyond games

A research group could branch the same warehouse layout, change a delivery policy, and compare routes, failures and throughput across runs. A Physical AI team could use the same observation and action boundaries to evaluate a controller in simulation. The experiment should record the starting state, rules, inputs and outcomes. Repeating an experiment does not guarantee identical model decisions. A simulation result alone does not qualify a controller for physical deployment.

## Design influences

| Inspiration | What it contributes to Chamber |
| --- | --- |
| Minecraft | Players building worlds, running servers and sharing mods |
| Minecraft Realms | A world friends can visit while its owner is offline |
| Godot | A permissive open-source engine for independent creators |
| Vercel | Deploying a version and sharing a working link |
| The Sims | Characters with lives that unfold autonomously |
| Unity | Programmable mechanics and tools for creators |
| Roblox | A community that publishes and plays each other's worlds |
| GTA Online | People sharing an open world in real time |
| Stanford Generative Agents | Memory, planning and social behavior |
| GitHub | Source, version history and forks |
| Jupyter | Inspectable experiments and repeatable comparisons |
| Codex | Creating and revising software through natural language |
