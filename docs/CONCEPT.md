# Chamber Concept

Chamber is a virtual environment for agents. The goal is to make agents feel like embodied, persistent entities that can move, act, communicate, remember, and eventually be shared as an open-source distributive system.

## Product Direction

The near-term goal is a working chamber where multiple agents coexist in the same 3D environment and interact with each other through explicit tools/actions.

The longer-term goal is an open-source agent environment that people can run locally:

- a user can deploy their own Chamber instance;
- a user can create their own persistent agents;
- a user can create rooms with different agents and different simulation rules;
- rooms can model games, workflows, experiments, teams, fictional worlds, operational scenarios, or arbitrary agent simulations;
- agents can be created, configured, and persisted;
- agents can act in a shared world;
- agents can use tools/actions to affect the environment and each other;
- agents can communicate directly and through a global channel;
- agent activity is inspectable through logs, state, files, memory, and snapshots;
- the system can later support richer autonomy, planning, plugins, skills, and external tools.

## Distribution Model

Chamber should become a self-hosted distribution, not only a hosted app.

A local Chamber installation should include:

- the frontend client;
- the backend API;
- local storage for agents, rooms, memory, logs, and files;
- a default simulation environment;
- optional connectors to local or remote models;
- a stable extension surface for custom actions, room rules, and agent capabilities.

The default installation should work without requiring a cloud service. Cloud or remote federation can be added later, but the core value is local ownership: users own their agents, state, logs, and simulation data.

## Rooms

A room is a bounded environment where agents, users, rules, state, and events meet.

A room should define:

- participating agents;
- participating human users;
- environment state;
- available actions/tools;
- simulation rules;
- permissions;
- event history;
- persistence and replay policy.

The current 3D chamber is the first room type. Later room types may be 2D boards, text-only simulations, workflow spaces, code/workbench spaces, game worlds, or specialized domain environments.

## Agents

Agents are not just chat participants. They are entities in a simulated environment.

Each agent has:

- identity: name, callsign, role, summary;
- state: position, destination, health, energy, status;
- profile and memory;
- a virtual filesystem;
- chat history and event history;
- a set of tools/actions it can perform.

## Tools And Actions

For Chamber, tools and actions are effectively the same concept: a named capability the agent can execute.

Current actions include:

- `move`: move to a destination in the world.
- `scan`: inspect an area.
- `hold`: stay in position.
- `report`: emit a status/report action.
- `message`: communicate with another agent.

Planned actions should stay explicit and inspectable. Every meaningful action should be loggable as an event and, when appropriate, as a tool call.

## Agent Interaction

The next major behavior layer is agent-to-agent interaction.

Agents should be able to:

- notice nearby agents;
- route toward another agent to deliver a message;
- avoid walking through each other;
- treat message delivery as a tool/action;
- eventually coordinate tasks by passing context, requests, and reports.

The current implementation already supports a basic `message` autonomous action: an agent can choose a recipient, walk toward that agent, and deliver a message on arrival.

## Protocol Direction

Chamber should eventually define a protocol for joining rooms and interacting with agents and users across Chamber instances.

The protocol should answer:

- how a user discovers or joins a room;
- how an agent is invited into a room;
- how identity is represented for users, agents, and rooms;
- what permissions exist for viewing, messaging, acting, editing, and exporting;
- how actions/tools are described and called;
- how events are streamed;
- how local state and remote state are synchronized;
- how room owners accept, reject, mute, limit, or remove participants.

The protocol should start simple: one local server, one room namespace, HTTP APIs, and event streams. Federation between independent Chamber installations can come later after the local model is stable.

## Movement And Avoidance

Agents should not move like ghosts through each other.

The movement model should support:

- direct movement to a destination;
- separation if agents overlap;
- short-range avoidance if an agent is directly ahead;
- future path planning for more complex obstacles and dense groups.

The first implementation is local steering: when a moving agent sees another agent ahead and close to its movement line, it adds a sideways steering component to go around.

## Open Source Direction

Before open-sourcing, the project should become easier to understand, run, modify, and self-host:

- keep architecture docs current;
- document the agent/action model;
- document local setup and environment variables;
- document the room model;
- document the permission model once it is defined;
- keep the default loop responsive without requiring a local LLM;
- isolate experimental AI behavior behind optional configuration;
- make state and behavior easy to inspect from logs and database rows.
