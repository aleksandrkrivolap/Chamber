# Chamber

Open-source, local-first prototype for creating persistent agents and running shared simulation rooms in a browser 3D environment.

## What is included

- A Three.js 3D chamber scene.
- Multiple selectable agents with explicit position, health, energy, status, selected tool, and destination state.
- RTS-like control: left click select, right click move, WASD camera pan, Q/E rotate, wheel zoom.
- Tool panel: move, scan, hold position, report.
- Hotkey command bar: select, stop, focus, patrol, agent chat.
- Private selected-agent chat and global squad broadcast chat.
- Persistent backend state for agents, chats, events, tool calls, snapshots, and virtual agent files.
- Local agent movement separation and short-range avoidance.

## Docs

- [Architecture](docs/ARCHITECTURE.md)
- [Concept](docs/CONCEPT.md)
- [Distribution and protocol](docs/DISTRIBUTION_AND_PROTOCOL.md)
- [Roadmap](docs/ROADMAP.md)

## Run

```bash
npm install
npm run dev
```

Then open the local URL printed by Vite.
