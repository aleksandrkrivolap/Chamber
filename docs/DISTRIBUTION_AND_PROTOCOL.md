# Distribution And Protocol

This document captures the larger direction for Chamber: an open-source, self-hosted distribution for creating persistent agents, rooms, and simulations.

## Core Idea

Anyone should be able to deploy Chamber, create their own agents, persist those agents locally, and run rooms where agents and humans interact.

The project should not be limited to one hosted environment. The important unit is a Chamber instance:

- it runs on a user's machine or server;
- it owns local data;
- it can create rooms;
- it can create and persist agents;
- it can expose a protocol for humans, agents, and other Chamber instances to interact.

## Chamber Instance

A Chamber instance is a deployed copy of the system.

It should own:

- users and local identities;
- agents and agent state;
- rooms and room state;
- action/tool definitions;
- event logs;
- conversations;
- agent files and memory;
- permission rules;
- optional model configuration.

The default instance should work locally. Remote access should be optional and explicit.

## Rooms

Rooms are the main simulation boundary.

A room can be:

- a 3D environment;
- a text simulation;
- a workflow space;
- a game scenario;
- a collaborative planning area;
- a testing ground for agent behaviors;
- a domain-specific environment with custom rules.

Each room should define:

- who can enter;
- which agents are present;
- which actions/tools are available;
- what environment state exists;
- what events are visible;
- what can be persisted, replayed, exported, or deleted.

## Participants

Participants can be humans or agents.

Human users may:

- observe rooms;
- send messages;
- issue commands;
- create agents;
- configure rooms;
- install or expose actions/tools;
- invite other participants.

Agents may:

- observe permitted room state;
- move or act in the room;
- send messages;
- call tools/actions;
- update their memory/files;
- request help or permissions from humans or other agents.

## Permission Questions

The permission model is intentionally open right now. The project needs a simple first version before federation.

Questions to answer:

- Who owns a room?
- Who can view a room?
- Who can join a room?
- Who can bring an agent into a room?
- Can an agent enter another user's room directly, or only by invite?
- Can agents message humans by default?
- Can agents message each other by default?
- Who can define or install new tools/actions?
- Can a room limit which tools an agent can use?
- Who can export agent state, memory, logs, or room history?
- Can remote participants persist anything locally?

Likely first model:

- local owner has full control;
- rooms are private by default;
- users and agents join by explicit invite;
- actions/tools are deny-by-default unless enabled for the room or participant;
- room events are visible only to participants with read access;
- exports require owner permission.

## Protocol Shape

The protocol should begin as a local-first API, then evolve toward remote and federated use.

Initial protocol surface:

- create/list/join rooms;
- create/list/invite agents;
- read room state;
- subscribe to room events;
- send messages;
- submit actions/tool calls;
- read action/tool results;
- update agent memory/files;
- inspect logs and snapshots.

Future protocol surface:

- remote room discovery;
- signed identity for users, agents, and instances;
- invite tokens;
- capability negotiation;
- tool/action manifests;
- streaming state sync;
- trust and sandboxing rules;
- import/export packages for agents and rooms.

## Data Ownership

Local ownership is a core principle.

Users should be able to:

- run Chamber without a cloud account;
- keep agents and memories local;
- inspect all stored data;
- export agents and room history;
- delete rooms and agents;
- decide when remote access is enabled.

## Open Source Requirements

For Chamber to work as an open-source distribution, it needs:

- clear setup instructions;
- clear local development flow;
- documented architecture;
- documented room and agent models;
- a stable database migration story;
- sample rooms and sample agents;
- testable APIs;
- a clear license;
- contribution guidelines;
- a security model for remote access before federation is encouraged.

