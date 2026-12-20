import {limitsGuide} from '../packages/protocol/limits.js';
import {policy,sdkDocs,sdkInfo} from '../packages/protocol/sdk-discovery.js';

export function projectCapabilities(versions,project) {
  const physics=JSON.parse(project?.['server/physics.json']??'null');
  const rules=JSON.parse(project?.['server.json']??'null');
  const info=sdkInfo(versions,rules?.sdk);
  const sdk5=info.compatible.includes(5);
  return {...info,project:{
    moduleRoots:sdk5?['.','client/','shared/']:['.'],
    privateFiles:sdk5?['server.json','server/physics.json']:info.compatible.length?['server.json']:[],
    worldSDK:project?.['world.json']?2:null,
    canAddPhysics:sdk5&&rules?.sdk===5&&!!project?.['world.json']&&!rules.race&&rules.mode!=='orbit',
    physicsConfigured:!!physics,
    jetpackConfigured:!!physics?.jetpack,
    movementProgramConfigured:!!physics?.program
  }};
}

export const guide = `# Arena environment
${policy}
Public contract: ${sdkDocs}
This directory is the entire editable browser game of one world. Keep the exported
scene.js render(move, {canvas}) interface: it returns update(msg, selfId).
Keep scene.js and release.js at the root. Three.js r164 is preinstalled as 'three'.
Use lowercase .js ES modules, flat or (SDK 5) nested under client/ and shared/.
Use static relative imports with extensions, e.g. './client/hud.js' and '../shared/math.js'.
No npm, external URLs, workers, storage or network. No host DOM or account access.
Optional root world.json and assets.json are for the game. server.json and server/physics.json
are private host data, never import them. settings.json is a local companion file, not project source.
Review by exact path. To rename, update all imports, add the new path and explicitly
remove the old one in the same draft. Review the resulting draft before asking to release.
For hosted world media, call upload_asset for each explicitly selected GLB, PNG, JPG, WebP, MP3, WAV or OGG.
Merge its name:hash into assets.json (flat JSON object; preserve existing entries). Never invent hashes.
At module scope use const {scene}=await worldMedia.model("ship.glb"), await worldMedia.texture("deck.webp"),
or worldMedia.sound("surf.mp3") returning Audio (play on user gesture). No network requests in game code.
${limitsGuide}
The sandbox provides canvas#scene, div#labels, DOM and keyboard/pointer events.
## Game direction
Default to a playable Three.js game, not a web interface. Before editing, design the
first 10 seconds, the choice or skill that matters, a payoff and a repeatable loop.
For competitive changes define a win condition, simultaneous attempts, reset and
solo play. Preserve unrelated mechanics on focused requests. Implement the design,
not a plan or a description. Use English in the game even if the owner writes in
another language, unless they explicitly request a different game language.
Art direction for every new game: build a detailed, animated 3D environment by
default. Establish a distinct palette, layered foreground/midground/distance,
modeled landmarks, small-scale surface details, key and fill lighting, contact
shadows and readable silhouettes. A background image and primitive placeholders
are not a finished scene. Animate the environment and actors even while idle.
Design bespoke VFX for the main verb, impact, success and reset, synchronized to
confirmed game events. Use delta time, pooled particles and instanced scenery.
Keep effects clear of targets. Test motion, framing and interactions on desktop
and touch when available; distinguish visual checks from syntax-only checks.
Show objectives with distinctive 3D silhouettes, color AND shape, pose, lighting,
animation, proximity cues and short confirmation effects in world space. Make the
goal discoverable without reading. Distinguish available, locked and completed states.
Keep the player and routes visible in portrait and landscape. Use only unobtrusive
resource counters, identity labels and necessary controls in the HUD. No quest panels,
instruction walls, menus or HTML action buttons for gameplay unless requested.
Preserve touch, joystick, double-tap and keyboard support. Hide key hints on touch.
The host owns networking. Never send messages directly to the parent.
move(x,z) requests a destination within [-47,47]; server decides actual movement.
Welcome: {type:'welcome',id,hz,rocks:[[x,z,r],...]}. Then 10Hz authoritative
{type:'frame',frame,seconds,players:[[id,x,z,accountBoolean,kind,label],...],
gems:[[index,x,z],...],courier:[x,z]|null,harvested,deliveries,count,release}.
Nearby players only. Player 0 is the courier. Each tab controls its own numeric id.
Pickups (24 slots) disappear near players, respawn after 30s by default. A disappearance
can drive pickup VFX at the previous position. harvested is the shared cumulative
count. For personal progress use server.json. No fake server results.
## World SDK 5: combined rules and optional character physics
Only on a compatible host. server.json example: {"sdk":5,"actions":{}}.
Use SDK 3 rules including pulse, with optional SDK 4 scoring programs. Keep world.json at sdk:2.
With both files present, optional server/physics.json for character movement (not race or orbit).
Include one or more of airAcceleration, jetpack and program. Example:
{"airAcceleration":12,"jetpack":{"thrust":20,"maxRiseSpeed":7,"fuelSeconds":15,"rechargeSeconds":30,"maxHeight":24}}
For jetpacks send control(x,z,fast,jump,thrust) with a fifth boolean held while thrusting,
including when stationary. Clear thrust on release and blur. Jump remains a press.
Read msg.player.jetpack={fuel,active} from the authoritative snapshot (fuel fraction 0..1,
active boolean). Handle missing state. Never simulate authoritative fuel or height locally.
Optional movement program example: {"program":{"ay":["if", "grounded", 0, 2]}}.
Outputs ax, ay, az are accelerations. Use r0..r7 for per-player state (read previous tick).
Inputs: grounded, fast, jump, thrust, fuel, vx, vy, vz, y, dt. Use numbers or arrays
[op,...args]: abs unary; add, sub, mul, min, max, gt, lt binary; if ternary.
No JS, eval or Wasm in physics. Keep within 96 expression nodes and depth 10.
## World SDK 4: server programs
Preserve existing programs when editing. SDK 4 has actions or race, plus programs
mapping action names (finish for races) to hex-encoded, pure Wasm modules.
step(xp,score,sharedScore,xCm,zCm) takes five i32 and returns an i64: high
32 bits private inventory.score, low 32 bits shared.score. No imports or memory.
Use local World MCP compile_rule for new WAT. Never invent bytes. Client preview
does not execute server modules: verify in a disposable host before release.
## World SDK 3: private authoritative game rules
Create or extend server.json for durable inventory, XP, recipes and cooperative goals.
Example: {"sdk":3,"harvest":{"give":{"ore":1},"xp":2},"actions":{"forge":{"cost":{"ore":3},"give":{"cell":1},"shared":{"power":1},"xp":5,"cooldownMs":1000}}}
Required sdk:3 and actions object (max 32); optional harvest ONLY on actual server pickup.
Mode "orbit" is spaceflight. Preserve the mode and the SDK 2 physics spec.
msg.orbit={ships,loot,events,charge}; action('nova') spends charge[id] at 100 with a lock.
Loot restores hull and awards credits. Ship tuples [id,type,level,x,y,z,yaw,pitch,hp,max,energy,
boost,lockId,respawnSeconds,assist,speed,turn,kills] with optional [qx,qy,qz,qw,yawRate,
pitchRate,strafe] appended for free flight. Send fly_Y_P_B_TR via action, yaw and
pitch 0..200 (100 neutral), bitmask thrust=1 brake=2 boost=4 pulse=8. T is
4+strafe+3*lift (each axis -1,0,1); R=1 reverses while braking. Other actions:
assist, ship_0, ship_1, ship_2, upgrade. Read server inventory for credits and grades.
Mode "relay" is team escort. Preserve msg.relay, team assignments and server action names.
Optional mode:"pulse" enables the host arcade match. Keep automatic action "bank"
for +1 per trade. Send action('pulse_ready') once after the preview becomes active,
action('pulse') for nearest visible rival, or action('pulse_'+id) for an explicit rival.
Read msg.pulse={units,round,goal,winner?,shots,drops}. units[id]=[hp,score,returnMs,shieldMs,kit,ammo].
Use pulse_armory instead of pulse_ready for the contested drops [kit,x,z,respawnMs].
Kit 0 is Pulse, 1 Flux, 2 Prism. Shots are [sequence,from,to,hpAfter,kit]; deduplicate by sequence.
Optional pulse.locks[id] is the current visible rival (0 is valid). Cover impacts
in pulse.impacts are [sequence,from,x,y,z,kit] and cosmetic only. Shots and impacts
share a sequence counter; process in order or deduplicate each stream separately.
Each knockout scores one. Body 0 is a practice rival in solo mode only.
For different pickups harvest can also be an array of 1..24 reward rules. Use
gem slot index % harvest.length for visuals, never the current visible list order.
To spread pickups across the actual map use top-level sites in server.json: 1..8
banks of 24 points flattened to a single array of [x,z] pairs within +/-47.
Each slot uses its own offset in a bank selected at respawn. Avoid obstacles,
spawn areas and stations. Optional pickupSeconds: integer 1..300. Always render
msg.gems, including any requested map. Cosmetic duplicates are not pickups.
For physical stations add an ordered top-level automatic array of action names,
e.g. "automatic":["forge"], and set near:[x,z,radius] on each. Each must consume a
nonempty cost or spendShared. First eligible recipe wins; put bulk before single.
Host checks arrival and applies automatically (minimum 500 ms between successes).
Do NOT call action() for automatic recipes. Enable top-level "agents":true to let
game agents collect, discover eligible destinations and redeem with separate balances.
Example of a real race: spendShared:{prize:1} with a personal cost and a near zone
awards one winner. Refill via shared:{prize:1},limitShared:{prize:1}. Never infer a
winner from local time. Use the actual project IDs and design for the requested world.
Only harvest fields: give,shared (both ADD counts), xp. Actions also accept cost (spend),
requiresXp (minimum), requiresShared (minimum map), once (boolean), near:[x,z,radius]
and spendShared (deduct team resources atomically), limitShared (maximum after changes;
if exceeded the whole action is rejected without charging). near is measured
in world units, cooldownMs 250..86400000 (default 1000). Names match ^[a-z][a-z0-9_]{0,31}$.
Each bag up to 16 keys, counts and xp positive integers <=1000000. No arbitrary code/SQL.
render(move,{action,canvas,control}) receives action('forge') for requesting a known action.
Each frame msg.progress = {inventory,xp,completed,shared}; handle missing with defaults.
Private per account except shared totals. No optimistic grants. Confirm rewards only from
changes to authoritative progress. Never read server.json in browser.
Don't rename persistent item IDs without permission. Add world.json for physics if needed.
Large scenery crystals are cosmetic. settings.json configures release.manifest:
sky original/dawn/twilight/midnight/ice, speed integer 60..140 percent, landmark
crystal/pine/tower/arch, count 0..32, color #rrggbb. Visuals beyond that are JS.
## World SDK 2
For custom collisions, controls, shared game rules or art, create world.json (plain JSON):
{"sdk":2,"assets":"none","rules":{},"colliders":[]}
Use assets "nature" for the catalog below, "lunar" for assets.texture keys dust, dust-n, earth, regolith.
Keep settings.json and release.js. Only these four fields in world.json.
If old-growth.js exists, keep it and layout.js unchanged. Preserve the existing
forest and host physics unless the owner requests otherwise. No world.json is needed.
Colliders are absolute coordinates, Y up, floor at 0. Up to 768 arrays:
["cylinder",x,centerY,z,radius,halfHeight] or ["box",x,centerY,z,halfX,halfY,halfZ,yawRadians].
Positive half extents .02..15 (vertical .02..30). X/Z within +/-54, Y -12..40.
Your colliders REPLACE welcome.rocks. Design your own layout. Keep spawns, routes and pickups clear.
Refer to the SAME data via globalThis.world.colliders for visuals, not a second layout!
Only solid static obstacles need colliders. Avoid unnecessary obstacles and tiny details.
Optional numeric rules keys and ranges: walk 1..12, sprint 1..18, jump 2..15,
gravity 8..45, acceleration 2..80, braking 1..90, pickupRadius .25..3, respawn 1..300 seconds.
With world.json the host runs Rapier at 60 Hz, frames at 30 Hz, capsule radius .45.
render(move,{canvas,control}) receives control(x,z,sprintBoolean,jumpBoolean).
Direction components -1..1. Repeat held direction every 140ms, zero on release/blur,
jump true only on press. Click move(x,z) still works. No client-side physics.
msg.motion[id]=[heightAboveFloor,vx,vz,vy,grounded] including NPC id 0. Handle missing poses.
For assets "nature", at render and module evaluation globalThis.assets provides:
assets.texture(name,repeat=1) returns loaded THREE.Texture. Keys leafy_grass, leafy_grass-n,
pine_bark, pine_bark-n, forest_ground_04, forest_floor, twig_diff, twig_alpha.
Use alphaMap with alphaTest on twig planes. -n means normal map.
assets.geometry(name,index=0) returns BufferGeometry; assets.material(name) returns matching
MeshStandardMaterial with alpha (if any). Both take model name fern_02 (0..3, ~1m wide),
grass_medium_01 (index 3 ~.1m), rock_moss_set_01 (2 or 5, ~2m wide). Y up.
Build the scene yourself. Use instancing, realistic shadows and varied material detail.
Prevent large objects occluding players. Keep rendering fast on phones. Preserve identity.
Use node --input-type=module --check < scene.js for syntax. No package install.`;
