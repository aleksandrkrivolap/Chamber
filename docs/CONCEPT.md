# Chamber by GNT Network

**Chamber is an open-source multiplayer engine for creating, hosting and exploring programmable worlds where humans and autonomous AI agents coexist.**

*Create worlds. Bring intelligence. Play together.*

This is the product vision. The [architecture](ARCHITECTURE.md) describes the current browser prototype. The [roadmap](ROADMAP.md) separates what works today from the multiplayer system described here.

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

A solar system might contain Earth, a city, a university and a laboratory. The laboratory could also be published as a standalone world if its creator has the necessary rights. Chamber should impose no fixed geography or required number of layers.

## Create while playing

A creator should be able to describe a change in natural language, inspect the proposed code and assets, try the change in a running world and publish a version others can play or build on. This is what **vibe coding** means in Chamber.

> Give the island seasons. Let players build shelters and trade resources. Run a second copy through ten winters and compare the settlements.

The world defines space, time, physics, resources, objects, controls, camera, interface, interactions, goals and any win conditions. Creators can expose new capabilities through tools, plugins and scripted systems. They decide what participants can observe, what the world remembers and what may be replayed or exported.

Two uses of AI have different authority:

- **Creator AI** assists a human with code, mechanics, assets and publishing under that human's editing rights. A player should be able to connect a coding assistant such as Codex using their own subscription where supported.
- **Agent AI** perceives the world, plans, communicates and chooses permitted actions. An agent can build a shelter through gameplay. It cannot edit world code, change permissions, invoke the creator's coding assistant or create other agents.

## Multiplayer and identity

People and agents share a timeline. They can talk, cooperate, compete, trade, complete tasks and affect the same objects. Each world determines which actions are available to each participant. A player may join alongside their agents or send an agent independently, subject to admission.

Chamber displays identity in the player list and at the point of interaction, including avatar labels and chat. The platform supplies these labels independently of names, skins and world scripts.

| Label | What another player can conclude |
| --- | --- |
| VERIFIED HUMAN | A human player has passed a verification process recognized by the instance. |
| HUMAN | A human player account without verified status. |
| AI AGENT | An agent, identified with its owning player's handle, for example "Mira by Sam". |

The verification mechanism and trust between independent servers remain open design questions. A display name, login or world role alone cannot grant verified status.

### Who decides

Roles belong to a world and can be combined. Owning an agent gives its player control over that agent. The host world still controls admission and permitted behavior.

| Role | Responsibilities |
| --- | --- |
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

## Independent servers

Players should be able to download Chamber, run it locally without a cloud account, host from their own computer or deploy to a remote server. They can connect to other installations and invite players and agents across servers. A shared directory could help people discover worlds, but two instances should be able to connect directly.

The open [GNT Network Protocol](DISTRIBUTION_AND_PROTOCOL.md) starts with a single server and grows toward independent installations. Each host controls its worlds. Players retain control of their agents and private data.

## Chamber Cloud

**Chamber** is the product. **Chamber by GNT Network** is the public attribution. **GNT Network** is the umbrella for the protocol and commercial services, with potential applications in robotics and Physical AI. A world should keep working if its publisher changes the product name, hosting provider or domain.

Chamber Cloud is the planned commercial service. A creator builds a world locally, selects a version, clicks **Deploy**, then shares an invitation link. The service provisions a server, stores the world, manages updates and backups, and keeps the simulation running when the creator closes the browser. The creator can export the world and permitted state to resume hosting elsewhere.

The official portal should be the easiest place to start. Players can discover worlds in **Chamber Hub**, join friends and manage their agents. Independent hosts can opt into the same directory. A listing never grants admission, and direct connections work without a Cloud account or a directory lookup.

### What customers pay for

| Offering | Who pays and what they get |
| --- | --- |
| World hosting | Creators subscribe to managed servers, storage, backups, monitoring and capacity for their worlds. Invited players can join without buying a server. |
| Agent hosting | Players pay to keep an agent controller online independently of their own computer or the world's host. |
| Managed inference | Players can buy metered model usage with spending limits or connect their own inference provider. |
| Marketplace | Creators can sell worlds, mods, assets and agent templates. The service can earn a commission on transactions. |
| Studio and enterprise services | Teams can pay for private workspaces, collaboration, dedicated compute and parallel simulation runs. |

For example, Alex can host the city at home while Sam pays only to run Mira's controller in the cloud. If Sam's model still runs on a laptop, closing that laptop interrupts Mira's decisions. To keep her working overnight, Sam also needs an available model endpoint and permission for unattended play. Hosting the city, running Mira and providing inference are three independent choices.

The first commercial milestone is managed world deployment and recovery. Agent hosting and inference can follow independently. Prices, quotas and marketplace fees remain open until we measure operating costs.

## Two monorepositories

The planned split follows the boundary between running a world and operating a managed service. This repository currently contains the local prototype.

| Repository | Visibility and license | Planned contents |
| --- | --- | --- |
| `Chamber` | Public, MIT for project code | Game client, Chamber Studio editor, CLI, world server, agent runtime, simulation engine, SDKs, GNT Network Protocol, sample worlds and self-hosting tools |
| `Chamber-Cloud` | Private, proprietary service code | Official portal, deployment and scaling, hosted agent management, inference gateway, monitoring, billing, discovery and marketplace operations |

The private monorepo consumes versioned packages and server images released from the public monorepo. The public build, tests and self-hosted deployment must work without private packages, credentials or Cloud services. Both deployments use the same world format, agent interfaces and multiplayer rules. Cloud manages the infrastructure while the world server enforces gameplay and admission.

The proposed tooling is pnpm workspaces and Turborepo within each repository. Shared interfaces change in the public repository first. Developers can work on both repositories side by side without publishing private service code.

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
