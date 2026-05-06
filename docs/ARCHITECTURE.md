# Chamber Architecture

Chamber is a browser-based 3D environment for persistent agents. The current project is intentionally small: a Three.js frontend, a Node HTTP API, and a Postgres database schema.

## Current Stack

- Frontend: Vite, TypeScript, Three.js.
- Backend: Node.js HTTP server in `server/index.mjs`.
- Storage: Postgres, initialized from `db/init.sql`.
- Runtime assets: GLB agent models in `public/models`.
- Local development: Vite on port `5179`, API on port `8787`, Postgres through Docker Compose.

## Frontend

The frontend lives mostly in `src/main.ts`.

It owns:

- the 3D scene, camera, lighting, terrain, props, and agent models;
- input handling for RTS-style selection, movement, camera pan, rotation, and zoom;
- the HUD panels for agent state, roster, tools, chat, and agent files;
- local simulation ticks for motion, autonomous actions, collision resolution, visual effects, and labels;
- API calls for persistence, chat history, events, tool calls, snapshots, and agent filesystem nodes.

`src/styles.css` owns the HUD and panel styling. `index.html` defines the static DOM containers used by the TypeScript entrypoint.

## Backend

The backend lives in `server/index.mjs`.

It owns:

- schema bootstrapping from `db/init.sql`;
- health checks;
- agent upsert and delete operations;
- persisted event, chat, tool call, card, snapshot, and filesystem endpoints;
- state readback through `/api/state`;
- agent filesystem readback through `/api/agents/:id/fs`.

There is also an experimental AI action endpoint, `/api/ai/next-action`, which can call local Ollama. The frontend is currently not using this endpoint in the live loop. Agents choose autonomous actions locally for responsiveness.

## Database

The schema in `db/init.sql` models the project as a persistent agent environment:

- `agent_types`: templates for kinds of agents.
- `agents`: live agent identity, position, status, profile, and memory.
- `skills`: callable capabilities.
- `agent_skills`: skills enabled per agent.
- `agent_cards`: longer-form memory or profile cards.
- `conversations` and `conversation_messages`: agent and global chat.
- `tool_calls`: action/tool execution log.
- `wiki_pages`: shared environment knowledge.
- `agent_fs_nodes`: per-agent virtual filesystem.
- `agent_events`: event stream for movement, messaging, scanning, reports, and other actions.
- `agent_snapshots`: state snapshots for debugging and replay.

## Simulation Loop

The main animation loop updates:

1. GLB animation mixers.
2. Camera controls.
3. Agent movement toward destinations.
4. Agent collision and separation.
5. Autonomous action selection.
6. Agent labels and visual effects.
7. Three.js rendering.

Agent movement currently combines direct steering toward a destination, separation from overlapping agents, and short-range avoidance when another agent is directly ahead on the movement line.

## Runtime Model

An agent has persistent state and runtime state.

Persistent state includes identity, role, summary, health, energy, selected tool/action, position, profile, and memory.

Runtime state includes the Three.js object, animation mixer, animation actions, display color, next autonomous decision time, user control lockout, and pending message delivery.

This split keeps durable identity and history in the database while allowing the browser to run lightweight real-time simulation.

## Room and World Model

Rooms should become serializable world definitions rather than hard-coded scene branches. A room definition should include terrain settings, named sectors, static props, colliders, agent spawn points, routes, scripted systems, and interactive tools/actions. The current meadow and moon locations are still built in `src/main.ts`, but the intended direction is to persist those room definitions so a downloaded Chamber distribution can load, edit, export, and replay environments consistently.

Colliders should be part of the room data model, not just derived during rendering. That lets agents, tools, editor UI, and future servers agree on the same navigable world.
