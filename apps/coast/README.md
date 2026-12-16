# Sundown Drive

A game mode available on both live hosts. On [independent Core](../../docs/SELF_HOST.md), run `corepack pnpm selfhost` and open http://127.0.0.1:8800/?world=coast. For the Worker emulator: Run `corepack pnpm live` at the
repository root and open http://localhost:8790/?world=coast in two tabs. Each tab
is a separate local guest. A registered portal can route the `coast` room
through the same authenticated GNT session and live WebSocket as other games.
The server supplies participant names and roles. Local traffic and pedestrians
are NPCs; they do not count towards human or agent presence.

## Sunset Sprint

Take the red coupe on your right or intercept a car in traffic. Follow the pink
marker. Only a driver can score a gate. The first gate starts the clock, the
second checks the turn, and the third ends the run. Rewards are $100, $100 and
$500. Finishing clears pursuit and moves the next course farther into town.
Beat the shared time, compete for a car or leave the route and explore.

Theft draws a patrol. A damaged car can explode, ejecting its driver. Players
can fight on foot and respawn after a knockout. Cash belongs to the connection;
the world checkpoints its best time and finish count, not individual wallets.

## Controls

| Action | Desktop |
| --- | --- |
| Walk or drive | WASD |
| Sprint | Shift |
| Jump or handbrake | Space |
| Enter or leave a vehicle | E |
| Punch / arcade pulse | F / left click or Q |
| Turn camera | Right drag or Z / C |
| Toggle mouse look | V / Escape |
| Return to spawn | R |

On touch screens, use the left stick, drag on the right for the camera and use
the contextual action buttons.

## Runtime

Core runs Coast in its local Node process. The live Worker routes `/v1/live/coast` to its own Chamber World Durable Object.
The client submits sequenced inputs; the server simulates movement, collisions,
driver ownership, damage and race progress. It returns nearby entities and
personal race state via Chamber frames. City blocks use a shared deterministic
layout from `@gnt/protocol/coast`. Only nearby blocks are active. The grid has
no designed edge, but district assets and the race pattern repeat.

Run `node --test apps/coast/runtime.test.js` and
`corepack pnpm --filter @gnt/protocol test` from the repository root.
