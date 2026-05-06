# Chamber Roadmap

## Now

- Keep the local chamber responsive with deterministic frontend simulation.
- Persist agent state, chat, events, tool calls, snapshots, and virtual files.
- Support multiple visible agents in the same 3D environment.
- Treat tools and actions as one inspectable capability model.
- Make agents avoid walking directly through each other.
- Document Chamber as a local-first open-source distribution, not just a single prototype app.

## Next

- Expand the action catalog beyond move, scan, hold, report, and message.
- Make agent-to-agent messages more visible in the world and in logs.
- Add richer proximity awareness: nearby agents, nearby objects, and local area state.
- Add action preconditions and results so tools/actions are easier to reason about.
- Add a clearer agent inspector for memory, files, actions, and recent history.
- Introduce a first-class room model in the database and API.
- Sketch the first permission model for local rooms.

## Later

- Reintroduce optional LLM-driven action selection with fast local models first.
- Add higher-level planning for agents while keeping the live loop non-blocking.
- Add replay/debug views from event and snapshot history.
- Support import/export of agents.
- Prepare the repo for open-source release with setup docs, contribution docs, and a stable extension model.
- Define a protocol for joining rooms, streaming events, submitting actions, and federating between Chamber instances.
