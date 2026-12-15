import * as THREE from 'three';
import { liveScenery } from './release.js';
import { connectRoom, type StudioFrame } from './room';
import { obstacle } from '../../../packages/protocol/studio.js';
import type { RoomEvent } from '@gnt/protocol';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';

type ToolId = 'move' | 'scan' | 'hold' | 'report';
type ChannelId = 'agent' | 'global';
type AgentStatus = 'Idle' | 'Moving' | 'Scanning' | 'Holding' | 'Reporting' | 'Patrolling';
type MoveSource = 'user' | 'autonomous';
type LocationId =
  | 'meadow'
  | 'moon'
  | 'greece'
  | 'runner'
  | 'microworld'
  | 'cosmos'
  | 'waves'
  | 'decay'
  | 'pendulum'
  | 'field';

type Position = {
  x: number;
  y: number;
  z: number;
};

type WorldCollider = {
  x: number;
  z: number;
  radius: number;
  label: string;
  box?: {
    width: number;
    depth: number;
    rotation: number;
  };
};

type ClimbableSurface = {
  x: number;
  z: number;
  radius: number;
  label: string;
  heightAt: (x: number, z: number) => number;
  contains?: (x: number, z: number) => boolean;
};

type MoonDomeBarrier = {
  x: number;
  z: number;
  radius: number;
  thickness: number;
  entrances: Array<{
    angle: number;
    halfAngle: number;
  }>;
};

type ChatMessage = {
  from: string;
  text: string;
  channel: ChannelId;
};

type AutonomousAction = {
  id: string;
  label: string;
  kind: 'wander' | 'scan' | 'observe' | 'emote' | 'report' | 'message';
  weight: number;
};

type AgentState = {
  id: string;
  agentTypeId: string;
  name: string;
  callsign: string;
  role: string;
  summary: string;
  health: number;
  energy: number;
  status: AgentStatus;
  position: Position;
  destination: Position | null;
  selectedTool: ToolId;
  profile: Record<string, unknown>;
  memory: Record<string, unknown>;
};

type AgentRuntime = {
  object: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  activeAction: THREE.AnimationAction | null;
  actions: Map<string, THREE.AnimationAction>;
  color: number;
  nextAutonomousActionAt: number;
  userControlUntil: number;
  pendingMessage: PendingAgentMessage | null;
};

type PendingAgentMessage = {
  recipientId: string;
  actionId: string;
  text: string;
};

type MessageFlightEffect = {
  sprite: THREE.Sprite;
  from: THREE.Vector3;
  to: THREE.Vector3;
  age: number;
  duration: number;
};

type MoonCargoPod = {
  object: THREE.Group;
  start: THREE.Vector3;
  end: THREE.Vector3;
  launch: THREE.Vector3;
  curve?: THREE.CatmullRomCurve3;
  phase: number;
  lastPosition: THREE.Vector3;
};

type MoonAirlock = {
  outerDoor: THREE.Mesh;
  innerDoor: THREE.Mesh;
  outerBaseZ: number;
  innerBaseZ: number;
  worldOuter: THREE.Vector3;
  worldInner: THREE.Vector3;
  worldChamber: THREE.Vector3;
  openOffset: number;
  outerLampMaterial: THREE.MeshBasicMaterial;
  innerLampMaterial: THREE.MeshBasicMaterial;
  outerLight: THREE.PointLight;
  innerLight: THREE.PointLight;
};

type MoonRover = {
  object: THREE.Group;
  route: THREE.Vector2[];
  routeIndex: number;
  speed: number;
  scale: number;
  collider: WorldCollider;
};

type RunnerRocket = {
  object: THREE.Group;
  laneX: number;
  speed: number;
  radius: number;
  resetOffset: number;
};

type PanelDragState = {
  panel: HTMLElement;
  storageKey: string;
  handle: HTMLElement;
  pointerId: number;
  startTarget: EventTarget | null;
  x: number;
  y: number;
  left: number;
  top: number;
  moved: boolean;
};

type InspectedWorldObject = {
  object: THREE.Object3D;
  point: THREE.Vector3;
  distance: number;
};

type PersistedAgentRow = {
  id: string;
  agent_type_id?: string | null;
  name: string;
  callsign: string;
  role: string;
  summary?: string | null;
  status: AgentStatus;
  health: number;
  energy: number;
  selected_tool: ToolId;
  position_x: number;
  position_y: number;
  position_z: number;
  profile?: Record<string, unknown> | null;
  memory?: Record<string, unknown> | null;
};

type PersistedMessageRow = {
  channel: ChannelId;
  sender_label: string;
  body: string;
  created_at: string;
};

type PersistentMutation = {
  path: string;
  body: Record<string, unknown>;
};

type AgentFilesystemNode = {
  id?: string;
  agent_id: string;
  parent_id: string | null;
  node_type: 'folder' | 'file';
  name: string;
  path: string;
  content: string;
  mime_type: string;
  metadata: Record<string, unknown>;
};

const AGENT_MODEL_PREFABS = Array.from({ length: 10 }, (_, index) => `/models/AgentPrefab${String(index + 1).padStart(2, '0')}.glb`);
// Storage identifiers must survive a display-name change.
const hostedScene = document.body.dataset.scene;
const hostedWorld = document.body.dataset.id;
const hosted = !!hostedWorld && !!hostedScene;
const STORAGE_NAMESPACE = hosted ? 'chamber.' + hostedWorld : 'chamber';
const LOCATION_STORAGE_KEY = `${STORAGE_NAMESPACE}.location.v1`;

let agent: AgentState = {
  id: 'agent-01',
  agentTypeId: 'field-operator',
  name: 'Mira Vale',
  callsign: 'Valkyrie-01',
  role: 'Field Operator',
  summary: 'First persistent agent. Controls the meadow prototype and stores interaction history.',
  health: 100,
  energy: 88,
  status: 'Idle',
  position: { x: 0, y: 0, z: 0 },
  destination: null,
  selectedTool: 'move',
  profile: {
    temperament: 'calm, direct, responsive',
    visualAsset: 'RobotExpressive.glb',
    modelUrl: AGENT_MODEL_PREFABS[0],
  },
  memory: {
    knownScene: 'meadow',
    firstSpawnedBy: 'prototype',
  },
};

if (hosted) agent.name = 'You';
const agents: AgentState[] = [agent];
const agentRuntimes = new Map<string, AgentRuntime>();
const agentPalette = [0x46f2bc, 0xffcf5a, 0xff7a90, 0x79d9ff, 0xb48cff, 0x9ee36d, 0xff9b52, 0xf6f7ff];
const firstNames = ['Nova', 'Kira', 'Pip', 'Runa', 'Milo', 'Zara', 'Tavi', 'Luma', 'Niko', 'Vela', 'Bram', 'Sora'];
const lastNames = ['Sprout', 'Bright', 'Vale', 'Moss', 'Cloud', 'Ray', 'Stone', 'Bloom', 'Fox', 'Wisp'];

const chatMessages: ChatMessage[] = [
  {
    from: agent.callsign,
    text: 'Online. Position synced. Awaiting tactical command.',
    channel: 'agent',
  },
  {
    from: 'Command',
    text: `${document.title} control channel is open. Broadcast orders here for all future agents.`,
    channel: 'global',
  },
];

let activeChannel: ChannelId | 'room' = hosted ? 'room' : 'agent';
let historyVersion = 0;
let roomConnection: ReturnType<typeof connectRoom> | undefined;
const peers = new Map<string, THREE.Group>();
let peerPrefab: ReturnType<GLTFLoader['loadAsync']> | undefined;
const peerMotion = new Map<string, {mixer: THREE.AnimationMixer; walk?: THREE.AnimationAction; idle?: THREE.AnimationAction}>();
const roomChat: { from: string; text: string }[] = [];
let selected = true;
let scanPulse = 0;
let moveMarkerPulse = 0;
let cameraRotation = 0;
let persistentFlushTimer: number | null = null;

const WORLD_LIMIT = 98;
const WALK_LIMIT = 92;
const MAP_BOUNDARY = WALK_LIMIT + 1.4;
const TERRAIN_SIZE = 560;
const CAMERA_MIN_DISTANCE = 9;
const CAMERA_MAX_DISTANCE = 380;
const MEADOW_FOG_BASE_DENSITY = 0.0012;
const MEADOW_FOG_HIGH_DENSITY = 0.01;
const MOON_FOG_BASE_DENSITY = 0.00035;
const MOON_FOG_HIGH_DENSITY = 0.006;
const MOON_CITY_DOME_CENTER = new THREE.Vector2(-45, -45);
const MOON_CITY_DOME_RADIUS = 46;
const MOON_CITY_DOME_FOUNDATION_RADIUS = MOON_CITY_DOME_RADIUS + 4.2;
const GREECE_FOG_BASE_DENSITY = 0.00085;
const GREECE_FOG_HIGH_DENSITY = 0.007;
const RUNNER_ROOM_CONFIG = {
  title: 'Runner',
  subtitle: 'Direct control.',
  laneLimit: 11.2,
  trackLimit: 86,
  lateralSpeed: 17,
  forwardSpeed: 23,
  npcForwardSpeed: 10.5,
  finishZ: -82,
  startZ: 78,
  laneSpacing: 4.8,
  cameraDistance: 18,
  cameraPitch: 0.46,
  cameraRotation: 0,
  cameraLead: -7.5,
  cameraLag: 7.5,
  rocketSpeed: 12,
  rocketSpawnZ: -92,
  rocketResetZ: 92,
};
const SIMULATION_ROOMS: Record<
  Exclude<LocationId, 'meadow' | 'moon' | 'greece' | 'runner'>,
  {
    title: string;
    subtitle: string;
    floorColor: number;
    background: number;
    fog: number;
    accent: number;
  }
> = {
  microworld: {
    title: 'SIM-01 Microworld',
    subtitle: 'Molecular gas, Brownian track, Maxwell curve.',
    floorColor: 0x16222b,
    background: 0x05080d,
    fog: 0x0b151e,
    accent: 0x8ef9ff,
  },
  cosmos: {
    title: 'SIM-02 Cosmos',
    subtitle: 'N-body gravity draft with mergers and orbital trails.',
    floorColor: 0x080a17,
    background: 0x03040a,
    fog: 0x080a17,
    accent: 0xffcf5a,
  },
  waves: {
    title: 'SIM-03 Waves',
    subtitle: 'Interference room with source nodes and standing bands.',
    floorColor: 0x071f29,
    background: 0x041016,
    fog: 0x06222d,
    accent: 0x68f3ff,
  },
  decay: {
    title: 'DET-04 Decay',
    subtitle: 'Geiger counter lattice and exponential half-life curve.',
    floorColor: 0x101714,
    background: 0x050907,
    fog: 0x0c1711,
    accent: 0x8eff7c,
  },
  pendulum: {
    title: 'SIM-05 Pendulum',
    subtitle: 'Double pendulum chaos with ghost divergence trails.',
    floorColor: 0x17141f,
    background: 0x090712,
    fog: 0x13101d,
    accent: 0xff7ad9,
  },
  field: {
    title: 'SIM-06 Field',
    subtitle: 'Electrostatic charges, streamlines, potential bands.',
    floorColor: 0x111927,
    background: 0x050914,
    fog: 0x0b1322,
    accent: 0x9db7ff,
  },
};
const AGENT_COLLIDER_RADIUS = 0.72;
const AGENT_AVOIDANCE_LOOKAHEAD = 3.6;
const AGENT_AVOIDANCE_RADIUS = AGENT_COLLIDER_RADIUS * 2.5;
const AGENT_VERTICAL_CLIMB_SPEED = 2.2;
const AGENT_VERTICAL_DESCEND_SPEED = 3.4;
const AGENT_SLOPE_SPEED_PENALTY = 0.36;
const WORLD_COLLIDER_PADDING = 0.18;
const PORTAL_BASE_RADIUS = 2.75;
const PORTAL_BASE_APPROACH_RADIUS = PORTAL_BASE_RADIUS + 0.75;
const PORTAL_BASE_HEIGHT = 0.46;
const PORTAL_CAP_RADIUS = 2.05;
const PORTAL_CAP_APPROACH_RADIUS = PORTAL_CAP_RADIUS + 0.38;
const PORTAL_CAP_HEIGHT = 0.67;
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? (import.meta.env.DEV ? 'http://localhost:8787' : '')).replace(/\/+$/, '');
const PERSISTENT_BATCH_INTERVAL_MS = 700;
const PERSISTENT_BATCH_MAX_SIZE = 36;
const pendingPersistentMutations: PersistentMutation[] = [];
const pendingAgentUpserts = new Map<string, PersistentMutation>();
const CAMERA_STORAGE_KEY = `${STORAGE_NAMESPACE}.camera.v1`;
const CHAT_PANEL_STORAGE_KEY = `${STORAGE_NAMESPACE}.chatPanel.v1`;
const CHAT_PANEL_POSITION_KEY = `${STORAGE_NAMESPACE}.chatPanel.position.v1`;
const AGENT_PANEL_STORAGE_KEY = `${STORAGE_NAMESPACE}.agentPanel.v1`;
const AGENT_PANEL_POSITION_KEY = `${STORAGE_NAMESPACE}.agentPanel.position.v1`;
const AGENT_FILES_PANEL_STORAGE_KEY = `${STORAGE_NAMESPACE}.agentFilesPanel.v1`;
const AGENT_FILES_PANEL_POSITION_KEY = `${STORAGE_NAMESPACE}.agentFilesPanel.position.v1`;
const loader = new GLTFLoader();
const electricFenceMaterials: THREE.MeshBasicMaterial[] = [];
const portalGlowMaterials: THREE.MeshBasicMaterial[] = [];
const greekWaterMaterials: THREE.ShaderMaterial[] = [];
const portalFloaters: THREE.Object3D[] = [];
const autonomousActions: AutonomousAction[] = [
  { id: 'wander_to_flowers', label: 'Walk to a flower patch', kind: 'wander', weight: 5 },
  { id: 'wander_to_path', label: 'Return to the meadow path', kind: 'wander', weight: 6 },
  { id: 'wander_short_left', label: 'Take a short left patrol step', kind: 'wander', weight: 4 },
  { id: 'wander_short_right', label: 'Take a short right patrol step', kind: 'wander', weight: 4 },
  { id: 'wander_near_tree', label: 'Check a nearby tree', kind: 'wander', weight: 3 },
  { id: 'scan_meadow', label: 'Scan the meadow perimeter', kind: 'scan', weight: 3 },
  { id: 'scan_path', label: 'Scan the dirt path', kind: 'scan', weight: 2 },
  { id: 'observe_clouds', label: 'Look at cloud movement', kind: 'observe', weight: 2 },
  { id: 'observe_grass', label: 'Observe grass motion', kind: 'observe', weight: 3 },
  { id: 'observe_flowers', label: 'Inspect flowers', kind: 'observe', weight: 3 },
  { id: 'observe_stones', label: 'Check stone cover', kind: 'observe', weight: 2 },
  { id: 'emote_wave', label: 'Wave to command', kind: 'emote', weight: 2 },
  { id: 'emote_thumbs_up', label: 'Signal ready state', kind: 'emote', weight: 2 },
  { id: 'report_position', label: 'Quiet position report', kind: 'report', weight: 2 },
  { id: 'wander_north', label: 'Move north through grass', kind: 'wander', weight: 3 },
  { id: 'wander_south', label: 'Move south through grass', kind: 'wander', weight: 3 },
  { id: 'wander_east', label: 'Move east through grass', kind: 'wander', weight: 3 },
  { id: 'wander_west', label: 'Move west through grass', kind: 'wander', weight: 3 },
  { id: 'wander_diagonal_ne', label: 'Move to a north-east sightline', kind: 'wander', weight: 2 },
  { id: 'wander_diagonal_sw', label: 'Move to a south-west sightline', kind: 'wander', weight: 2 },
  { id: 'observe_sun', label: 'Check sun angle', kind: 'observe', weight: 1 },
  { id: 'observe_horizon', label: 'Watch the horizon', kind: 'observe', weight: 2 },
  { id: 'scan_nearby', label: 'Light nearby scan', kind: 'scan', weight: 3 },
  { id: 'emote_idle_shift', label: 'Shift stance', kind: 'emote', weight: 3 },
  { id: 'report_energy', label: 'Quiet energy report', kind: 'report', weight: 1 },
  { id: 'wander_small_loop', label: 'Walk a small patrol loop', kind: 'wander', weight: 4 },
  { id: 'observe_path_edge', label: 'Inspect path edge', kind: 'observe', weight: 2 },
  { id: 'scan_tree_line', label: 'Scan tree line', kind: 'scan', weight: 2 },
  { id: 'emote_nod', label: 'Nod to command', kind: 'emote', weight: 2 },
  { id: 'wander_open_space', label: 'Move into open space', kind: 'wander', weight: 3 },
  { id: 'message_nearest', label: 'Message nearest agent', kind: 'message', weight: 4 },
  { id: 'message_status_ping', label: 'Share status with nearby agent', kind: 'message', weight: 3 },
  { id: 'message_task_hint', label: 'Pass a task hint to nearby agent', kind: 'message', weight: 2 },
];

let cameraPitch = 0.72;
let lastCameraPersistAt = 0;
const mistLayers: THREE.Mesh[] = [];
const messageFlightEffects: MessageFlightEffect[] = [];
let pointerDownState:
  | {
      id: number;
      button: number;
      x: number;
      y: number;
      moved: boolean;
      mode: 'pending' | 'pan' | 'rotate';
      startGround: THREE.Vector3 | null;
    }
  | null = null;
let lastPointer = { x: 0, y: 0 };
let pointerInsideCanvas = false;
const activeTouches = new Map<number, { x: number; y: number }>();
let lastPinchDistance = 0;
let selectedFilePath = '';
let devTerminalEvents: EventSource | null = null;
let devTerminalOutput = '';
const moonCargoPods: MoonCargoPod[] = [];
const moonAirlocks: MoonAirlock[] = [];
const moonDomeBarriers: MoonDomeBarrier[] = [];
const moonRovers: MoonRover[] = [];
const runnerMotionObjects: THREE.Object3D[] = [];
const runnerRockets: RunnerRocket[] = [];
const simulationMotionObjects: THREE.Object3D[] = [];
let runnerWinnerId: string | null = null;
let inspectedObject: InspectedWorldObject | null = null;
let devTerminalDrag:
  | {
      mode: 'move';
      x: number;
      y: number;
      left: number;
      top: number;
    }
  | null = null;
let devTerminalResize:
  | {
      edge: string;
      x: number;
      y: number;
      left: number;
      top: number;
      width: number;
      height: number;
    }
  | null = null;
const agentFileCache = new Map<string, AgentFilesystemNode[]>();
let panelDrag: PanelDragState | null = null;
let suppressNextChatToggleClick = false;

const canvas = document.querySelector<HTMLCanvasElement>('#game');
const appLoaderEl = document.querySelector<HTMLElement>('#app-loader');
const deckTitleEl = document.querySelector<HTMLHeadingElement>('.brand-panel h1');
const deckSubtitleEl = document.querySelector<HTMLElement>('.brand-panel p');
const agentPanelEl = document.querySelector<HTMLElement>('#agent-panel');
const agentPanelHeaderEl = document.querySelector<HTMLElement>('#agent-panel-header');
const agentPanelToggleEl = document.querySelector<HTMLButtonElement>('#agent-panel-toggle');
const agentNameEl = document.querySelector<HTMLElement>('#agent-name');
const agentPositionEl = document.querySelector<HTMLElement>('#agent-position');
const agentStatusEl = document.querySelector<HTMLElement>('#agent-status');
const agentHealthEl = document.querySelector<HTMLElement>('#agent-health');
const agentEnergyEl = document.querySelector<HTMLElement>('#agent-energy');
const agentNameInputEl = document.querySelector<HTMLInputElement>('#agent-name-input');
const addAgentButtonEl = document.querySelector<HTMLButtonElement>('#add-agent-button');
const deleteAgentButtonEl = document.querySelector<HTMLButtonElement>('#delete-agent-button');
const renameAgentButtonEl = document.querySelector<HTMLButtonElement>('#rename-agent-button');
const agentRosterEl = document.querySelector<HTMLElement>('#agent-roster');
const agentFileListEl = document.querySelector<HTMLElement>('#agent-file-list');
const agentFilePathEl = document.querySelector<HTMLElement>('#agent-file-path');
const agentFilePathInputEl = document.querySelector<HTMLInputElement>('#agent-file-path-input');
const agentFileContentEl = document.querySelector<HTMLTextAreaElement>('#agent-file-content');
const agentFilesPanelEl = document.querySelector<HTMLElement>('#agent-files-panel');
const agentFilesHeaderEl = document.querySelector<HTMLElement>('#agent-files-header');
const agentFilesToggleEl = document.querySelector<HTMLButtonElement>('#agent-files-toggle');
const closeAgentFilesButtonEl = document.querySelector<HTMLButtonElement>('#close-agent-files-button');
const newAgentFileButtonEl = document.querySelector<HTMLButtonElement>('#new-agent-file-button');
const saveAgentFileButtonEl = document.querySelector<HTMLButtonElement>('#save-agent-file-button');
const chatLogEl = hosted ? null : document.querySelector<HTMLElement>('#chat-log');
const chatFormEl = hosted ? null : document.querySelector<HTMLFormElement>('#chat-form');
const chatInputEl = hosted ? null : document.querySelector<HTMLInputElement>('#chat-input');
const chatPanelEl = hosted ? null : document.querySelector<HTMLElement>('#chat-panel');
const chatPanelHeaderEl = hosted ? null : document.querySelector<HTMLElement>('#chat-panel-header');
const chatToggleEl = hosted ? null : document.querySelector<HTMLButtonElement>('#chat-toggle');
const toolButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.tool-button'));
const commandButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.command-key[data-command]'));
const chatTabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.chat-tab'));
const roomMenuToggleEl = document.querySelector<HTMLButtonElement>('#room-menu-toggle');
const roomMenuEl = document.querySelector<HTMLElement>('#room-menu');
const roomButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.room-button'));
const devTerminalToggleEl = document.querySelector<HTMLButtonElement>('#dev-terminal-toggle');
const devTerminalFloatingToggleEl = document.querySelector<HTMLButtonElement>('#dev-terminal-floating-toggle');
const devTerminalPanelEl = document.querySelector<HTMLElement>('#dev-terminal-panel');
const devTerminalHeaderEl = document.querySelector<HTMLElement>('#dev-terminal-header');
const devTerminalCloseEl = document.querySelector<HTMLButtonElement>('#dev-terminal-close');
const devTerminalStartEl = document.querySelector<HTMLButtonElement>('#dev-terminal-start');
const devTerminalStopEl = document.querySelector<HTMLButtonElement>('#dev-terminal-stop');
const devTerminalStatusEl = document.querySelector<HTMLElement>('#dev-terminal-status');
const devTerminalOutputEl = document.querySelector<HTMLElement>('#dev-terminal-output');
const devTerminalFormEl = document.querySelector<HTMLFormElement>('#dev-terminal-form');
const devTerminalInputEl = document.querySelector<HTMLInputElement>('#dev-terminal-input');
const devTerminalResizeHandles = Array.from(document.querySelectorAll<HTMLElement>('.dev-resize-handle'));

if (!canvas) {
  throw new Error('Canvas #game was not found.');
}

const gameCanvas = canvas;

const scene = new THREE.Scene();
const scenery = liveScenery(scene);
scene.background = new THREE.Color(0xbfe7ff);
scene.fog = new THREE.FogExp2(0xb8e8ff, 0.01);

const renderer = new THREE.WebGLRenderer({
  canvas: gameCanvas,
  antialias: true,
  powerPreference: 'high-performance',
});
// Limit fill rate on large high-DPI displays, especially with several tabs.
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6, hosted
  ? Math.sqrt(2_500_000 / (window.innerWidth * window.innerHeight)) : 1.6));
renderer.setSize(window.innerWidth, window.innerHeight, !hosted);
renderer.shadowMap.enabled = !hosted || (!getSimulationRoomConfig(hostedScene!) && window.innerWidth >= 768);
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;

const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 900);
const cameraTarget = new THREE.Vector3(0, 0, 0);
const cameraOffset = new THREE.Vector3(13, 12, 13);
restoreCameraState();

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const pointerWorld = new THREE.Vector3();

const keys = new Set<string>();
const clock = new THREE.Clock();
const tempTarget = new THREE.Vector3();
const tempDirection = new THREE.Vector3();
const tempForward = new THREE.Vector3();
const tempRight = new THREE.Vector3();
const tempRotatedOffset = new THREE.Vector3();
const tempLabelPosition = new THREE.Vector3();
const tempInspectPosition = new THREE.Vector3();
const tempSeparation = new THREE.Vector3();
const tempNavigablePoint = new THREE.Vector3();
const tempClearRoutePoint = new THREE.Vector3();
const worldColliders: WorldCollider[] = [];
const climbableSurfaces: ClimbableSurface[] = [];
let lastHudRenderAt = 0;

const worldGroup = new THREE.Group();
scene.add(worldGroup);
const skyGroup = new THREE.Group();
scene.add(skyGroup);
let moonEarthObject: THREE.Object3D | null = null;

const grassTexture = !hosted || hostedScene === 'meadow' ? makeGrassTexture() : null;
const moonTexture = !hosted || hostedScene === 'moon' ? makeMoonTexture() : null;
const greekTerrainTexture = !hosted || hostedScene === 'greece' ? makeGreekTerrainTexture() : null;
const floorMaterial = new THREE.MeshStandardMaterial({
  color: 0xa4d76b,
  map: grassTexture,
  metalness: 0,
  roughness: 0.94,
});

const floorGeometry = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, 128, 128);
const floor = new THREE.Mesh(floorGeometry, floorMaterial);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
floor.name = 'meadow-floor';
worldGroup.add(floor);

const grassNoise = new THREE.Mesh(
  new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, 1, 1),
  new THREE.MeshBasicMaterial({
    map: makeGrassNoiseTexture(),
    color: 0xffffff,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
  }),
);
grassNoise.rotation.x = -Math.PI / 2;
grassNoise.position.y = 0.012;
worldGroup.add(grassNoise);

const meadowPath = createPathRibbon(
  [
    new THREE.Vector2(-29, -20),
    new THREE.Vector2(-17, -9),
    new THREE.Vector2(-3, -3),
    new THREE.Vector2(10, 6),
    new THREE.Vector2(29, 19),
  ],
  4.8,
);
worldGroup.add(meadowPath);

const environmentGroup = new THREE.Group();
environmentGroup.name = 'environment-props';
worldGroup.add(environmentGroup);
let activeLocation: LocationId = hosted && isLocationId(hostedScene!) ? hostedScene! : restoreLocationState();
let serverClock: number | null = null;
let runnerInputAt = 0;
let followingRunner = false;
let receivedFrame = false;

const ringTexture = makeRingTexture();
const selectionRing = new THREE.Mesh(
  new THREE.PlaneGeometry(2.6, 2.6),
  new THREE.MeshBasicMaterial({
    map: ringTexture,
    transparent: true,
    depthWrite: false,
    color: 0x46f2bc,
  }),
);
selectionRing.rotation.x = -Math.PI / 2;
selectionRing.position.y = 0.04;
selectionRing.visible = selected;
worldGroup.add(selectionRing);

const moveMarker = new THREE.Mesh(
  new THREE.RingGeometry(0.42, 0.62, 64),
  new THREE.MeshBasicMaterial({ color: 0xffcf5a, transparent: true, opacity: 0.95, depthWrite: false }),
);
moveMarker.rotation.x = -Math.PI / 2;
moveMarker.position.y = 0.06;
moveMarker.visible = false;
worldGroup.add(moveMarker);

const moveMarkerCore = new THREE.Mesh(
  new THREE.CircleGeometry(0.18, 40),
  new THREE.MeshBasicMaterial({ color: 0xfff3a8, transparent: true, opacity: 0.7, depthWrite: false }),
);
moveMarkerCore.rotation.x = -Math.PI / 2;
moveMarkerCore.visible = false;
worldGroup.add(moveMarkerCore);

const moveMarkerPulseRing = new THREE.Mesh(
  new THREE.RingGeometry(0.5, 0.58, 80),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }),
);
moveMarkerPulseRing.rotation.x = -Math.PI / 2;
moveMarkerPulseRing.visible = false;
worldGroup.add(moveMarkerPulseRing);

const moveMarkerBeacon = new THREE.Mesh(
  new THREE.CylinderGeometry(0.035, 0.035, 1.25, 14),
  new THREE.MeshBasicMaterial({ color: 0xffe26f, transparent: true, opacity: 0.45, depthWrite: false }),
);
moveMarkerBeacon.visible = false;
worldGroup.add(moveMarkerBeacon);

const scanRing = new THREE.Mesh(
  new THREE.RingGeometry(1.5, 1.56, 96),
  new THREE.MeshBasicMaterial({ color: 0x46f2bc, transparent: true, opacity: 0 }),
);
scanRing.rotation.x = -Math.PI / 2;
scanRing.position.y = 0.08;
worldGroup.add(scanRing);

const objectInspectMarker = new THREE.Mesh(
  new THREE.RingGeometry(0.65, 0.82, 64),
  new THREE.MeshBasicMaterial({ color: 0x7bf4ff, transparent: true, opacity: 0.9, depthWrite: false }),
);
objectInspectMarker.rotation.x = -Math.PI / 2;
objectInspectMarker.visible = false;
worldGroup.add(objectInspectMarker);

let agentObject = createAgentModel(agent, agentPalette[0], true);
agent.position.y = getWalkableHeightAt(agent.position.x, agent.position.z);
agentObject.position.set(agent.position.x, agent.position.y, agent.position.z);
worldGroup.add(agentObject);
agentRuntimes.set(agent.id, {
  object: agentObject,
  mixer: null,
  activeAction: null,
  actions: new Map(),
  color: agentPalette[0],
  nextAutonomousActionAt: nextAutonomousDecisionTime(),
  userControlUntil: 0,
  pendingMessage: null,
});

createSkyDome();
applyLocation(activeLocation);
createElectricFence();
createLighting();
updateCamera();
renderHud(true);
renderChat();
renderRoster();
if (!hosted) hydratePersistentState();

window.addEventListener('resize', handleResize);
if (hosted) new ResizeObserver(handleResize).observe(gameCanvas);
window.addEventListener('keydown', handleKeyDown);
window.addEventListener('keyup', handleKeyUp);
window.addEventListener('blur', resetPointerTracking);
gameCanvas.addEventListener('pointerdown', handlePointerDown);
gameCanvas.addEventListener('pointermove', handlePointerMove);
gameCanvas.addEventListener('pointerup', handlePointerUp);
gameCanvas.addEventListener('pointercancel', handlePointerCancel);
gameCanvas.addEventListener('pointerenter', () => {
  pointerInsideCanvas = true;
});
gameCanvas.addEventListener('pointerleave', () => {
  pointerInsideCanvas = false;
  resetPointerTracking();
});
gameCanvas.addEventListener('wheel', handleWheel, { passive: false });
gameCanvas.addEventListener('contextmenu', (event) => event.preventDefault());
restoreUiPanelState();
hideAppLoader();

toolButtons.forEach((button) => {
  button.addEventListener('click', () => {
    const tool = button.dataset.tool as ToolId;
    setTool(tool);
    runTool(tool);
  });
});

commandButtons.forEach((button) => {
  button.addEventListener('click', () => runCommand(button.dataset.command ?? ''));
});

chatTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    activeChannel = tab.dataset.channel as typeof activeChannel;
    renderChat();
  });
});

roomMenuToggleEl?.addEventListener('click', () => {
  const visible = roomMenuEl?.classList.contains('is-hidden') ?? true;
  setRoomMenuVisible(visible);
});

roomButtons.forEach((button) => {
  button.addEventListener('click', () => {
    const location = button.dataset.location as LocationId;
    applyLocation(location);
    setRoomMenuVisible(false);
  });
});

chatFormEl?.addEventListener('submit', (event) => {
  event.preventDefault();
  sendChatMessage();
});

chatToggleEl?.addEventListener('click', () => {
  if (suppressNextChatToggleClick) {
    suppressNextChatToggleClick = false;
    return;
  }

  setChatCollapsed(!chatPanelEl?.classList.contains('is-collapsed'));
});

agentPanelToggleEl?.addEventListener('click', () => {
  setAgentPanelCollapsed(!agentPanelEl?.classList.contains('is-collapsed'));
});

agentFilesToggleEl?.addEventListener('click', () => {
  setAgentFilesVisible(agentFilesPanelEl?.classList.contains('is-hidden') ?? true);
});
closeAgentFilesButtonEl?.addEventListener('click', () => {
  setAgentFilesVisible(false);
});

devTerminalToggleEl?.addEventListener('click', () => {
  setDevTerminalVisible(devTerminalPanelEl?.classList.contains('is-hidden') ?? true);
});
devTerminalFloatingToggleEl?.addEventListener('click', () => {
  setDevTerminalVisible(devTerminalPanelEl?.classList.contains('is-hidden') ?? true);
});
devTerminalCloseEl?.addEventListener('click', () => {
  setDevTerminalVisible(false);
});
devTerminalStartEl?.addEventListener('click', () => {
  void startDevTerminal();
});
devTerminalStopEl?.addEventListener('click', () => {
  void stopDevTerminal();
});
devTerminalFormEl?.addEventListener('submit', (event) => {
  event.preventDefault();
  void sendDevTerminalInput();
});
devTerminalHeaderEl?.addEventListener('pointerdown', startDevTerminalDrag);
devTerminalResizeHandles.forEach((handle) => {
  handle.addEventListener('pointerdown', startDevTerminalResize);
});

agentPanelHeaderEl?.addEventListener('pointerdown', (event) => startPanelDrag(event, agentPanelEl, AGENT_PANEL_POSITION_KEY));
agentFilesHeaderEl?.addEventListener('pointerdown', (event) => startPanelDrag(event, agentFilesPanelEl, AGENT_FILES_PANEL_POSITION_KEY));
chatPanelHeaderEl?.addEventListener('pointerdown', (event) => {
  if (!chatPanelEl?.classList.contains('is-collapsed')) {
    startPanelDrag(event, chatPanelEl, CHAT_PANEL_POSITION_KEY);
  }
});
chatPanelEl?.addEventListener('pointerdown', (event) => {
  if (chatPanelEl.classList.contains('is-collapsed')) {
    startPanelDrag(event, chatPanelEl, CHAT_PANEL_POSITION_KEY, true, false);
  }
});
window.addEventListener('pointermove', dragPanel);
window.addEventListener('pointermove', dragDevTerminal);
window.addEventListener('pointermove', resizeDevTerminal);
window.addEventListener('pointerup', stopPanelDrag);
window.addEventListener('pointerup', stopDevTerminalDrag);
window.addEventListener('pointerup', stopDevTerminalResize);
window.addEventListener('pointercancel', stopPanelDrag);
window.addEventListener('pointercancel', stopDevTerminalDrag);
window.addEventListener('pointercancel', stopDevTerminalResize);
window.addEventListener('pagehide', () => flushPersistentMutations(true));
window.addEventListener('pagehide', () => roomConnection?.close());
if (hosted) window.addEventListener('room-chat-send', event => {
  roomConnection?.chat((event as CustomEvent<string>).detail);
});
window.addEventListener('pageshow', event => {
  if (event.persisted) joinLocation(activeLocation);
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    flushPersistentMutations(true);
  }
});

addAgentButtonEl?.addEventListener('click', createNewAgent);
deleteAgentButtonEl?.addEventListener('click', deleteSelectedAgent);
renameAgentButtonEl?.addEventListener('click', renameSelectedAgent);
newAgentFileButtonEl?.addEventListener('click', () => createAgentFileDraft());
saveAgentFileButtonEl?.addEventListener('click', saveSelectedAgentFile);
agentNameInputEl?.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    renameSelectedAgent();
  }
});
agentFilePathInputEl?.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    saveSelectedAgentFile();
  }
});

animate();

function hideAppLoader() {
  if (!appLoaderEl) {
    return;
  }

  window.setTimeout(() => {
    appLoaderEl.classList.add('is-hidden');
  }, 160);

  window.setTimeout(() => {
    appLoaderEl.remove();
  }, 780);
}

function setDevTerminalVisible(visible: boolean) {
  devTerminalPanelEl?.classList.toggle('is-hidden', !visible);
  if (visible) {
    connectDevTerminalEvents();
    void refreshDevTerminalStatus();
    appendDevTerminalOutput('\n[inspect mode] Click world objects to identify them. Agent click-to-move is paused while Project Terminal is open.\n');
    window.setTimeout(() => devTerminalInputEl?.focus(), 30);
  } else {
    clearInspectedWorldObject();
  }
}

function setRoomMenuVisible(visible: boolean) {
  roomMenuEl?.classList.toggle('is-hidden', !visible);
  roomMenuToggleEl?.setAttribute('aria-expanded', String(visible));
}

function startDevTerminalDrag(event: PointerEvent) {
  if (!devTerminalPanelEl || event.button !== 0 || event.target instanceof HTMLButtonElement) {
    return;
  }

  const rect = devTerminalPanelEl.getBoundingClientRect();
  devTerminalDrag = {
    mode: 'move',
    x: event.clientX,
    y: event.clientY,
    left: rect.left,
    top: rect.top,
  };
  devTerminalHeaderEl?.setPointerCapture(event.pointerId);
}

function dragDevTerminal(event: PointerEvent) {
  if (!devTerminalPanelEl || !devTerminalDrag) {
    return;
  }

  const left = devTerminalDrag.left + event.clientX - devTerminalDrag.x;
  const top = devTerminalDrag.top + event.clientY - devTerminalDrag.y;
  placeDevTerminal(left, top);
}

function stopDevTerminalDrag() {
  devTerminalDrag = null;
}

function startDevTerminalResize(event: PointerEvent) {
  if (!devTerminalPanelEl || event.button !== 0) {
    return;
  }

  event.preventDefault();
  event.stopPropagation();
  const handle = event.currentTarget as HTMLElement;
  const rect = devTerminalPanelEl.getBoundingClientRect();
  devTerminalResize = {
    edge: handle.dataset.resizeEdge ?? '',
    x: event.clientX,
    y: event.clientY,
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
  };
  handle.setPointerCapture(event.pointerId);
}

function resizeDevTerminal(event: PointerEvent) {
  if (!devTerminalPanelEl || !devTerminalResize) {
    return;
  }

  const dx = event.clientX - devTerminalResize.x;
  const dy = event.clientY - devTerminalResize.y;
  const edge = devTerminalResize.edge;
  let left = devTerminalResize.left;
  let top = devTerminalResize.top;
  let width = devTerminalResize.width;
  let height = devTerminalResize.height;

  if (edge.includes('e')) {
    width = devTerminalResize.width + dx;
  }
  if (edge.includes('s')) {
    height = devTerminalResize.height + dy;
  }
  if (edge.includes('w')) {
    width = devTerminalResize.width - dx;
    left = devTerminalResize.left + dx;
  }
  if (edge.includes('n')) {
    height = devTerminalResize.height - dy;
    top = devTerminalResize.top + dy;
  }

  placeDevTerminalFrame(left, top, width, height);
}

function stopDevTerminalResize() {
  devTerminalResize = null;
}

function placeDevTerminal(left: number, top: number) {
  if (!devTerminalPanelEl) {
    return;
  }

  const rect = devTerminalPanelEl.getBoundingClientRect();
  const clampedLeft = THREE.MathUtils.clamp(left, 12, Math.max(12, window.innerWidth - rect.width - 12));
  const clampedTop = THREE.MathUtils.clamp(top, 12, Math.max(12, window.innerHeight - rect.height - 12));
  devTerminalPanelEl.style.left = `${clampedLeft}px`;
  devTerminalPanelEl.style.top = `${clampedTop}px`;
  devTerminalPanelEl.style.right = 'auto';
  devTerminalPanelEl.style.bottom = 'auto';
  devTerminalPanelEl.style.transform = 'none';
}

function placeDevTerminalFrame(left: number, top: number, width: number, height: number) {
  if (!devTerminalPanelEl) {
    return;
  }

  const minWidth = Math.min(220, window.innerWidth - 24);
  const minHeight = 184;
  const maxWidth = window.innerWidth - 24;
  const maxHeight = window.innerHeight - 24;
  const clampedWidth = THREE.MathUtils.clamp(width, minWidth, maxWidth);
  const clampedHeight = THREE.MathUtils.clamp(height, minHeight, maxHeight);
  const clampedLeft = THREE.MathUtils.clamp(left, 12, Math.max(12, window.innerWidth - clampedWidth - 12));
  const clampedTop = THREE.MathUtils.clamp(top, 12, Math.max(12, window.innerHeight - clampedHeight - 12));

  devTerminalPanelEl.style.left = `${clampedLeft}px`;
  devTerminalPanelEl.style.top = `${clampedTop}px`;
  devTerminalPanelEl.style.width = `${clampedWidth}px`;
  devTerminalPanelEl.style.height = `${clampedHeight}px`;
  devTerminalPanelEl.style.right = 'auto';
  devTerminalPanelEl.style.bottom = 'auto';
  devTerminalPanelEl.style.transform = 'none';
}

function connectDevTerminalEvents() {
  if (devTerminalEvents) {
    return;
  }

  devTerminalEvents = new EventSource(`${API_BASE_URL}/api/dev-terminal/events`);
  devTerminalEvents.addEventListener('status', (event) => {
    const data = parseTerminalEvent(event);
    renderDevTerminalStatus(data.running ? `Running: ${data.command ?? 'terminal'}` : 'Ready');
  });
  devTerminalEvents.addEventListener('ready', (event) => {
    const data = parseTerminalEvent(event);
    renderDevTerminalStatus(`Running: ${data.command ?? 'terminal'}`);
  });
  devTerminalEvents.addEventListener('output', (event) => {
    const data = parseTerminalEvent(event);
    appendDevTerminalOutput(typeof data.text === 'string' ? data.text : '');
  });
  devTerminalEvents.addEventListener('error', (event) => {
    const data = parseTerminalEvent(event);
    appendDevTerminalOutput(`\n[terminal error] ${data.message ?? 'unknown error'}\n`);
  });
  devTerminalEvents.addEventListener('exit', (event) => {
    const data = parseTerminalEvent(event);
    renderDevTerminalStatus(`Exited: ${data.code ?? 0}`);
  });
  devTerminalEvents.onerror = () => {
    renderDevTerminalStatus('Disconnected');
  };
}

function parseTerminalEvent(event: Event) {
  const message = event as MessageEvent<string>;
  try {
    return JSON.parse(message.data) as Record<string, unknown>;
  } catch {
    return {};
  }
}

async function refreshDevTerminalStatus() {
  try {
    const response = await fetch(`${API_BASE_URL}/api/dev-terminal/status`);
    const status = await response.json() as { running?: boolean; command?: string; enabled?: boolean };
    if (status.enabled === false) {
      renderDevTerminalStatus('Disabled');
      return;
    }
    renderDevTerminalStatus(status.running ? `Running: ${status.command ?? 'terminal'}` : 'Ready');
  } catch {
    renderDevTerminalStatus('Disconnected');
  }
}

async function startDevTerminal() {
  connectDevTerminalEvents();
  try {
    const response = await fetch(`${API_BASE_URL}/api/dev-terminal/start`, { method: 'POST' });
    const result = await response.json() as { ok?: boolean; error?: string; command?: string };
    if (!result.ok) {
      appendDevTerminalOutput(`[connect failed] ${result.error ?? 'unknown error'}\n`);
      return;
    }
    renderDevTerminalStatus('Ready: codex exec');
  } catch (error) {
    appendDevTerminalOutput(`[connect failed] ${error instanceof Error ? error.message : String(error)}\n`);
  }
}

async function stopDevTerminal() {
  try {
    await fetch(`${API_BASE_URL}/api/dev-terminal/stop`, { method: 'POST' });
    renderDevTerminalStatus('Stopping');
  } catch (error) {
    appendDevTerminalOutput(`[stop failed] ${error instanceof Error ? error.message : String(error)}\n`);
  }
}

async function sendDevTerminalInput() {
  const input = devTerminalInputEl?.value ?? '';
  if (!input) {
    return;
  }

  devTerminalInputEl!.value = '';
  appendDevTerminalOutput(`\n> ${input}\n`);
  try {
    const response = await fetch(`${API_BASE_URL}/api/dev-terminal/input`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input }),
    });
    const result = await response.json() as { ok?: boolean; error?: string };
    if (!result.ok) {
      appendDevTerminalOutput(`[input failed] ${result.error ?? 'terminal is not running'}\n`);
    }
  } catch (error) {
    appendDevTerminalOutput(`[input failed] ${error instanceof Error ? error.message : String(error)}\n`);
  }
}

function renderDevTerminalStatus(text: string) {
  if (devTerminalStatusEl) {
    devTerminalStatusEl.textContent = text;
  }
}

function appendDevTerminalOutput(text: string) {
  if (!text || !devTerminalOutputEl) {
    return;
  }

  devTerminalOutput += text;
  if (devTerminalOutput.length > 50000) {
    devTerminalOutput = devTerminalOutput.slice(-50000);
  }
  devTerminalOutputEl.textContent = devTerminalOutput;
  devTerminalOutputEl.scrollTop = devTerminalOutputEl.scrollHeight;
}

function createAgentModel(agentState: AgentState, color: number, useAsset = false) {
  const container = new THREE.Group();
  container.name = agentState.id;

  const fallback = createFallbackAgentModel(color);
  container.add(fallback);
  if (useAsset) {
    loadCartoonAgentAsset(agentState, container, fallback);
  }

  const label = createAgentLabel(agentState.name, color);
  container.add(label);

  return container;
}

function createFallbackAgentModel(color: number) {
  const group = new THREE.Group();
  group.name = 'fallback-agent';

  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: 0x18463d,
    metalness: 0.35,
    roughness: 0.38,
    emissive: 0x08201b,
  });
  const armorMaterial = new THREE.MeshStandardMaterial({
    color,
    metalness: 0.2,
    roughness: 0.28,
    emissive: 0x103c33,
  });
  const visorMaterial = new THREE.MeshStandardMaterial({
    color: 0xffcf5a,
    metalness: 0.1,
    roughness: 0.12,
    emissive: 0x6b4d0d,
  });

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.82, 8, 18), bodyMaterial);
  body.position.y = 1.05;
  body.castShadow = true;
  group.add(body);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.42, 0.18), armorMaterial);
  chest.position.set(0, 1.17, 0.39);
  chest.castShadow = true;
  group.add(chest);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 28, 20), bodyMaterial);
  head.position.y = 1.78;
  head.castShadow = true;
  group.add(head);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.11, 0.08), visorMaterial);
  visor.position.set(0, 1.82, 0.29);
  visor.castShadow = true;
  group.add(visor);

  const leftArm = createLimb(-0.58, armorMaterial);
  const rightArm = createLimb(0.58, armorMaterial);
  group.add(leftArm, rightArm);

  const leftLeg = createLeg(-0.22, bodyMaterial);
  const rightLeg = createLeg(0.22, bodyMaterial);
  group.add(leftLeg, rightLeg);

  const beacon = new THREE.PointLight(0x46f2bc, 0.9, 4);
  beacon.position.set(0, 1.9, 0.2);
  group.add(beacon);

  return group;
}

function loadCartoonAgentAsset(agentState: AgentState, container: THREE.Group, fallback: THREE.Object3D) {
  const modelUrl = getAgentModelUrl(agentState);
  loader.load(
    modelUrl,
    (gltf) => {
      fallback.visible = false;

      const model = gltf.scene;
      model.name = 'agent-prefab';
      model.scale.setScalar(0.42);
      model.position.set(0, 0, 0);
      model.rotation.y = 0;
      tintAgentModel(model, agentRuntimes.get(agentState.id)?.color ?? agentPalette[0]);
      model.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = true;
          child.receiveShadow = true;
          child.frustumCulled = false;
        }
      });

      container.add(model);
      const runtime = agentRuntimes.get(agentState.id);
      if (!runtime) {
        return;
      }

      runtime.mixer = new THREE.AnimationMixer(model);
      gltf.animations.forEach((clip) => {
        runtime.actions.set(clip.name, runtime.mixer!.clipAction(clip));
      });
      playAgentAnimation('Idle', agentState);
      logEvent('asset_loaded', 'Cartoon agent asset loaded', {
        asset: modelUrl,
        animations: gltf.animations.map((clip) => clip.name),
      }, agentState);
    },
    undefined,
    (error) => {
      console.warn(`Failed to load ${modelUrl}. Using procedural fallback.`, error);
      logEvent('asset_load_failed', 'Using procedural fallback agent', { asset: modelUrl }, agentState);
    },
  );
}

function tintAgentModel(model: THREE.Object3D, color: number) {
  const tint = new THREE.Color(color);
  model.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) {
      return;
    }

    const materials = Array.isArray(child.material) ? child.material : [child.material];
    const tintedMaterials = materials.map((material) => {
      const nextMaterial = material.clone();
      if ('color' in nextMaterial && nextMaterial.color instanceof THREE.Color) {
        nextMaterial.color.lerp(tint, 0.48);
      }
      return nextMaterial;
    });
    child.material = Array.isArray(child.material) ? tintedMaterials : tintedMaterials[0];
  });
}

function getAgentModelUrl(agentState: AgentState) {
  const modelUrl = agentState.profile.modelUrl;
  if (typeof modelUrl === 'string' && modelUrl.endsWith('.glb')) {
    return modelUrl;
  }

  const index = Math.abs(hashString(agentState.id)) % AGENT_MODEL_PREFABS.length;
  const fallbackUrl = AGENT_MODEL_PREFABS[index];
  agentState.profile.modelUrl = fallbackUrl;
  const pathParts = fallbackUrl.split('/');
  agentState.profile.visualAsset = pathParts[pathParts.length - 1] ?? 'AgentPrefab.glb';
  return fallbackUrl;
}

function hashString(value: string) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0;
  }
  return hash;
}

function playAgentAnimation(name: string, targetAgent = agent) {
  const runtime = agentRuntimes.get(targetAgent.id);
  if (!runtime?.mixer || runtime.actions.size === 0) {
    return;
  }

  const lowerName = name.toLowerCase();
  const nextActionEntry =
    Array.from(runtime.actions.entries()).find(([clipName]) => clipName.toLowerCase() === lowerName) ??
    Array.from(runtime.actions.entries()).find(([clipName]) => clipName.toLowerCase().includes(lowerName)) ??
    Array.from(runtime.actions.entries())[0];

  if (!nextActionEntry) {
    return;
  }

  const nextAction = nextActionEntry[1];
  if (nextAction === runtime.activeAction) {
    return;
  }

  nextAction.reset().fadeIn(0.18).play();
  runtime.activeAction?.fadeOut(0.18);
  runtime.activeAction = nextAction;
}

function createLimb(x: number, material: THREE.Material) {
  const limb = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.58, 6, 12), material);
  limb.position.set(x, 1.05, 0.02);
  limb.rotation.z = x > 0 ? -0.22 : 0.22;
  limb.castShadow = true;
  return limb;
}

function createLeg(x: number, material: THREE.Material) {
  const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.5, 6, 12), material);
  leg.position.set(x, 0.42, 0);
  leg.castShadow = true;
  return leg;
}

function createAgentLabel(text: string, color: number) {
  const textureCanvas = document.createElement('canvas');
  textureCanvas.width = 256;
  textureCanvas.height = 64;
  const context = textureCanvas.getContext('2d');

  if (!context) {
    return new THREE.Group();
  }

  context.fillStyle = 'rgba(7, 22, 18, 0.62)';
  context.roundRect(8, 8, 240, 48, 18);
  context.fill();
  context.strokeStyle = `#${color.toString(16).padStart(6, '0')}`;
  context.lineWidth = 3;
  context.stroke();
  context.fillStyle = '#f7fff0';
  context.font = '700 20px Trebuchet MS';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  if (text.includes('\n')) {
    context.font = '700 17px Trebuchet MS';
    text.split('\n').forEach((line,i)=>context.fillText(line,128,22+i*20,224));
  } else context.fillText(text, 128, 32, 224);

  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
    }),
  );
  sprite.name = 'agent-label';
  if (hosted) {
    sprite.material.depthTest = false;
    sprite.renderOrder = 1000;
  }
  sprite.position.set(0, 2.65, 0);
  sprite.scale.set(1.9, 0.48, 1);
  return sprite;
}

function updateAgentLabels() {
  if (hosted) {
    // Keep names readable even with the overhead camera in science rooms.
    const occupied: Array<{x:number;y:number}> = [];
    const place = (group: THREE.Group, height: number) => {
      const label = group.getObjectByName('agent-label');
      if (!(label instanceof THREE.Sprite)) return;
      label.getWorldPosition(tempLabelPosition);
      tempLabelPosition.applyMatrix4(camera.matrixWorldInverse);
      const scale = -2 * tempLabelPosition.z / camera.projectionMatrix.elements[5] / gameCanvas.clientHeight;
      tempLabelPosition.applyMatrix4(camera.projectionMatrix);
      const x = (tempLabelPosition.x+1)*gameCanvas.clientWidth/2;
      const top = (1-tempLabelPosition.y)*gameCanvas.clientHeight/2;
      label.visible = scale>0 && x>=0 && x<=gameCanvas.clientWidth && top>0 && top<gameCanvas.clientHeight;
      if (!label.visible) return;
      label.scale.set(scale*height*4,scale*height,1);
      const offset = Math.max(height*2+3-x,Math.min(0,gameCanvas.clientWidth-height*2-3-x));
      let y = top-height/2;
      while (occupied.some(b=>Math.abs(b.x-x-offset)<136 && Math.abs(b.y-y)<31)) y-=32;
      label.visible = y>70;
      if (label.visible) occupied.push({x:x+offset,y});
      label.center.set(0.5-offset/(height*4),0.5+(y-top)/height);
    };
    peers.forEach(peer=>place(peer,38));
    place(agentObject,27);
    return;
  }
  const desiredScreenHeight = 38;
  const fovRadians = THREE.MathUtils.degToRad(camera.fov);

  agentRuntimes.forEach((runtime) => {
    const label = runtime.object.getObjectByName('agent-label');
    if (!label) {
      return;
    }

    label.getWorldPosition(tempLabelPosition);
    const distance = camera.position.distanceTo(tempLabelPosition);
    const visibleHeight = 2 * Math.tan(fovRadians / 2) * distance;
    const worldHeight = THREE.MathUtils.clamp((visibleHeight * desiredScreenHeight) / window.innerHeight, 0.32, 0.86);
    label.scale.set(worldHeight * 4.05, worldHeight, 1);
  });
}

function createSkyDome() {
  const skyTexture = makeSkyTexture();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(120, 48, 32),
    new THREE.MeshBasicMaterial({
      map: skyTexture,
      side: THREE.BackSide,
      fog: false,
    }),
  );
  skyGroup.add(sky);

  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(2.7, 32, 18),
    new THREE.MeshBasicMaterial({
      color: 0xfff0a8,
      transparent: true,
      opacity: 0.95,
      fog: false,
    }),
  );
  sun.position.set(-35, 38, -26);
  skyGroup.add(sun);

  const haze = new THREE.Mesh(
    new THREE.RingGeometry(50, 122, 128),
    new THREE.MeshBasicMaterial({
      color: 0xbbeeff,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false,
      fog: false,
    }),
  );
  haze.position.y = 2.2;
  haze.rotation.x = -Math.PI / 2;
  skyGroup.add(haze);

  const cloudMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.78,
    fog: false,
  });

  [
    [-24, 21, -30, 1.4],
    [15, 26, -38, 1.1],
    [31, 19, 14, 1.25],
    [-33, 24, 22, 0.95],
  ].forEach(([x, y, z, scale]) => {
    skyGroup.add(createCloud(x, y, z, scale, cloudMaterial));
  });
}

function createGroundMist() {
  const mistTexture = makeMistTexture();
  const mistConfigs: Array<[number, number, number, number, number]> = [
    [-8, -10, 22, 0.16, 0.004],
    [12, -4, 18, 0.12, -0.003],
    [-18, 12, 20, 0.1, 0.002],
    [8, 16, 24, 0.09, -0.0025],
  ];

  mistConfigs.forEach(([x, z, size, opacity, drift]) => {
    const mist = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size * 0.32),
      new THREE.MeshBasicMaterial({
        map: mistTexture,
        color: 0xe5fbff,
        transparent: true,
        opacity: opacity * 0.34,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      }),
    );
    mist.position.set(x, 0.18, z);
    mist.rotation.x = -Math.PI / 2;
    mist.userData.drift = drift;
    mist.userData.baseOpacity = opacity;
  mistLayers.push(mist);
  environmentGroup.add(mist);
  });
}

async function dressPeer(id: string, group: THREE.Group, fallback: THREE.Group, color: number) {
  peerPrefab ??= loader.loadAsync(AGENT_MODEL_PREFABS[0]);
  const asset = await peerPrefab;
  if (peers.get(id) !== group) return;
  const model = cloneSkeleton(asset.scene);
  tintAgentModel(model, color);
  model.scale.setScalar(0.42);
  model.traverse(mesh => {
    if (mesh instanceof THREE.Mesh) {
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      mesh.userData.sharedGeometry = true;
    }
  });
  group.add(model);
  fallback.visible = false;
  const mixer = new THREE.AnimationMixer(model);
  const action = (name:string) => {
    const clip = THREE.AnimationClip.findByName(asset.animations,name);
    return clip ? mixer.clipAction(clip).play() : undefined;
  };
  peerMotion.set(id,{mixer,idle:action('Idle'),walk:action('Walking')});
}

function removePeer(id: string) {
  const peer = peers.get(id);
  if (!peer) return;
  peer.removeFromParent();
  peer.traverse(child => {
    if (child instanceof THREE.Sprite) {
      child.material.map?.dispose();
      child.material.dispose();
    } else if (child instanceof THREE.Mesh) {
      if (!child.userData.sharedGeometry) child.geometry.dispose();
      if (child instanceof THREE.SkinnedMesh) child.skeleton.dispose();
      for (const m of Array.isArray(child.material) ? child.material : [child.material]) m.dispose();
    }
  });
  peers.delete(id);
  peerMotion.get(id)?.mixer.stopAllAction();
  peerMotion.delete(id);
}

function receiveRoomEvent(event: RoomEvent) {
  const label = peers.get(event.id)?.name || 'Player ' + event.id.slice(0, 5);
  if (event.type === 'leave') removePeer(event.id);
  if (event.type === 'chat') {
    roomChat.push({ from: label, text: event.text });
    if (roomChat.length > 60) roomChat.shift();
    if (activeChannel === 'room') renderChat();
  }
  if (event.type !== 'position') return;
  positionPeer(event);
}

function positionPeer(event: StudioFrame['players'][number]) {
  let peer = peers.get(event.id);
  if (!peer) {
    const ai = event.kind==='agent';
    const color = ai ? 0xff9b52 : 0x79d9ff;
    const label = event.label ? (ai ? 'AI · '+event.label.replace(' by @','\nby @') : '@'+event.label+'\nHuman') : 'Player '+event.id.slice(0,5);
    peer = new THREE.Group();
    peer.name = label.replace('\n',' ');
    const fallback = createFallbackAgentModel(color);
    const badge = createAgentLabel(label, color);
    badge.scale.set(3.2,0.8,1);
    peer.add(fallback,badge);
    worldGroup.add(peer);
    peers.set(event.id, peer);
    if (hosted) dressPeer(event.id,peer,fallback,color).catch(()=>{peerPrefab=undefined;});
  }
  const dx=event.x-peer.position.x, dz=event.z-peer.position.z;
  const moving=Math.hypot(dx,dz)>0.001;
  if (moving) peer.rotation.y = Math.atan2(dx,dz);
  const motion=peerMotion.get(event.id);
  motion?.idle?.setEffectiveWeight(moving ? 0 : 1);
  motion?.walk?.setEffectiveWeight(moving ? 1 : 0);
  peer.position.set(event.x, getWalkableHeightAt(event.x, event.z), event.z);
}

let rosterKey = '';
function receiveFrame(frame: StudioFrame, self: string) {
  const key = self + frame.players.map(p => p.id + ':' + p.label).join(',');
  if (key !== rosterKey) {
    rosterKey = key;
    const players = frame.players.map(({id,label,kind}) => ({id,label,kind}));
    window.dispatchEvent(new CustomEvent('room-roster', {detail:{players,self}}));
  }
  scenery.apply(frame.release);
  if (frame.release && (activeLocation === 'meadow' || activeLocation === 'greece'))
    skyGroup.visible = frame.release.manifest.sky === 'original';
  serverClock = frame.elapsed - performance.now() / 1000;
  const seen = new Set<string>();
  for (const player of frame.players) {
    const { id, x, z } = player;
    seen.add(id);
    if (id !== self) {
      positionPeer(player);
      continue;
    }
    const dx = x - agentObject.position.x, dz = z - agentObject.position.z;
    const moving = Math.hypot(dx, dz) > 0.001;
    if (moving) agentObject.rotation.y = Math.atan2(dx, dz);
    agentObject.position.set(x, getWalkableHeightAt(x, z), z);
    agent.position = vectorToPosition(agentObject.position);
    if (!receivedFrame && !getSimulationRoomConfig(activeLocation) && activeLocation !== 'runner') {
      cameraTarget.copy(agentObject.position);
      updateCamera();
    }
    if (!moving) hideMoveMarker();
    playAgentAnimation(moving ? 'Walking' : 'Idle');
  }
  peers.forEach((_, id) => { if (!seen.has(id)) removePeer(id); });
  receivedFrame = true;
  const status = document.getElementById('status');
  if (status && status.textContent !== 'Live') status.textContent = 'Live';
  const count = document.getElementById('online');
  const presence = frame.players.length + ' online';
  if (count && count.textContent !== presence) count.textContent = presence;
}

function joinLocation(location: LocationId) {
  roomConnection?.close();
  roomChat.length = 0;
  if (activeChannel === 'room') renderChat();
  roomConnection = connectRoom(API_BASE_URL, hostedWorld || import.meta.env.VITE_WORLD_ID || 'default', location, receiveRoomEvent, () => {
    peers.forEach((_, id) => removePeer(id));
    receivedFrame = false;
    const status = document.getElementById('status');
    if (status) status.textContent = 'Reconnecting';
  }, hosted ? {
    onFrame: receiveFrame,
    onRace: result => {
      const notice = document.getElementById('race');
      if (notice) {
        notice.textContent = result === 'finish' ? 'Finished!' : 'Back to start';
        notice.animate([{opacity:1}, {opacity:0}], {duration:2000, fill:'forwards'});
      }
    },
  } : undefined);
}

function applyLocation(location: LocationId) {
  if (activeLocation !== location) {
    flushPersistentMutations();
    chatMessages.length = 0;
    renderChat();
    void hydrateRoomHistory(location);
  }
  activeLocation = location;
  joinLocation(location);
  localStorage.setItem(LOCATION_STORAGE_KEY, location);
  environmentGroup.clear();
  worldColliders.length = 0;
  climbableSurfaces.length = 0;
  mistLayers.length = 0;
  moonCargoPods.length = 0;
  moonAirlocks.length = 0;
  moonDomeBarriers.length = 0;
  moonRovers.length = 0;
  runnerMotionObjects.length = 0;
  runnerRockets.length = 0;
  simulationMotionObjects.length = 0;
  runnerWinnerId = null;
  greekWaterMaterials.length = 0;

  roomButtons.forEach((button) => {
    button.classList.toggle('is-active', button.dataset.location === location);
  });
  const simulationRoom = getSimulationRoomConfig(location);
  if (deckTitleEl) {
    deckTitleEl.textContent =
      simulationRoom
        ? simulationRoom.title
        : location === 'moon'
        ? 'Moon Base Deck'
        : location === 'greece'
          ? 'Ancient Greece Deck'
          : location === 'runner'
            ? RUNNER_ROOM_CONFIG.title
            : 'Earth Control Deck';
  }
  if (deckSubtitleEl) {
    deckSubtitleEl.textContent =
      simulationRoom
        ? simulationRoom.subtitle
        : location === 'moon'
        ? 'RTS-style 3D agent control across a lunar base.'
        : location === 'greece'
          ? 'RTS-style 3D agent control across a sunlit temple hill.'
          : location === 'runner'
            ? RUNNER_ROOM_CONFIG.subtitle
          : 'RTS-style 3D agent control across an open Earth field.';
  }

  if (location === 'moon') {
    applyMoonLocation();
  } else if (location === 'greece') {
    applyGreekLocation();
  } else if (location === 'runner') {
    applyRunnerLocation();
  } else if (simulationRoom) {
    applySimulationLocation(location, simulationRoom);
  } else {
    applyMeadowLocation();
  }

  agents.forEach((agentState) => {
    const runtime = agentRuntimes.get(agentState.id);
    if (!runtime) {
      return;
    }
    projectOutOfWorldColliders(runtime.object.position);
    agentState.position = vectorToPosition(runtime.object.position);
  });
  renderHud();
}

function applyMeadowLocation() {
  skyGroup.visible = true;
  scene.background = new THREE.Color(0xbfe7ff);
  scene.fog = new THREE.FogExp2(0xb8e8ff, MEADOW_FOG_BASE_DENSITY);
  floor.name = 'earth-floor';
  shapeFloorSurface('meadow');
  floorMaterial.color.set(0xa4d76b);
  floorMaterial.map = grassTexture;
  floorMaterial.roughness = 0.94;
  floorMaterial.needsUpdate = true;
  grassNoise.visible = true;
  meadowPath.visible = true;
  createGroundMist();
  createMeadowProps();
}

function applyMoonLocation() {
  skyGroup.visible = false;
  scene.background = new THREE.Color(0x05070d);
  scene.fog = new THREE.FogExp2(0x0a1020, MOON_FOG_BASE_DENSITY);
  floor.name = 'moon-regolith-floor';
  shapeFloorSurface('moon');
  floorMaterial.color.set(0xaeb0ad);
  floorMaterial.map = moonTexture;
  floorMaterial.roughness = 0.98;
  floorMaterial.needsUpdate = true;
  grassNoise.visible = false;
  meadowPath.visible = false;
  createMoonProps();
  window.setTimeout(() => logSceneRenderStats('moon'), 500);
}

function applyGreekLocation() {
  skyGroup.visible = true;
  scene.background = new THREE.Color(0x9fd9ff);
  scene.fog = new THREE.FogExp2(0xcfe9f2, GREECE_FOG_BASE_DENSITY);
  floor.name = 'ancient-greece-floor';
  shapeFloorSurface('greece');
  floorMaterial.color.set(0xd6c08a);
  floorMaterial.map = greekTerrainTexture;
  floorMaterial.roughness = 0.91;
  floorMaterial.needsUpdate = true;
  grassNoise.visible = false;
  meadowPath.visible = false;
  createGreekProps();
}

function applyRunnerLocation() {
  skyGroup.visible = false;
  scene.background = new THREE.Color(0x080b16);
  scene.fog = new THREE.FogExp2(0x111a32, 0.0018);
  floor.name = 'runner-void-floor';
  shapeFloorSurface('runner');
  floorMaterial.color.set(0x141b2c);
  floorMaterial.map = null;
  floorMaterial.roughness = 0.74;
  floorMaterial.needsUpdate = true;
  grassNoise.visible = false;
  meadowPath.visible = false;
  placeAgentsForRunnerRoom();
  applyRunnerCameraPreset();
  createRunnerProps();
}

function applySimulationLocation(location: LocationId, config: NonNullable<ReturnType<typeof getSimulationRoomConfig>>) {
  skyGroup.visible = false;
  scene.background = new THREE.Color(config.background);
  scene.fog = new THREE.FogExp2(config.fog, 0.0011);
  floor.name = `${location}-simulation-floor`;
  shapeFloorSurface(location);
  floorMaterial.color.set(config.floorColor);
  floorMaterial.map = null;
  floorMaterial.roughness = 0.82;
  floorMaterial.needsUpdate = true;
  grassNoise.visible = false;
  meadowPath.visible = false;

  cameraRotation = -0.62;
  cameraPitch = 0.84;
  setCameraDistance(96);
  cameraTarget.set(0, 4, 0);
  updateCamera();

  createSimulationRoomProps(location, config);
}

function applyRunnerCameraPreset() {
  cameraRotation = RUNNER_ROOM_CONFIG.cameraRotation;
  cameraPitch = RUNNER_ROOM_CONFIG.cameraPitch;
  setCameraDistance(RUNNER_ROOM_CONFIG.cameraDistance);
  updateRunnerCameraTarget(1);
}

function placeAgentsForRunnerRoom() {
  const sortedRuntimes = Array.from(agentRuntimes.values());
  sortedRuntimes.forEach((runtime, index) => {
    const lane = (index % 3) - 1;
    const row = Math.floor(index / 3);
    const x = lane * RUNNER_ROOM_CONFIG.laneSpacing;
    const z = RUNNER_ROOM_CONFIG.startZ + row * 4.2;
    runtime.object.position.set(x, getWalkableHeightAt(x, z), z);
    runtime.object.rotation.y = Math.PI;
    runtime.object.userData.runnerLaneX = x;
    runtime.object.userData.runnerSeed = index * 1.37;
  });

  agents.forEach((agentState, index) => {
    const lane = (index % 3) - 1;
    const row = Math.floor(index / 3);
    const x = lane * RUNNER_ROOM_CONFIG.laneSpacing;
    const z = RUNNER_ROOM_CONFIG.startZ + row * 4.2;
    agentState.destination = null;
    agentState.position = { x, y: getWalkableHeightAt(x, z), z };
    agentState.status = 'Idle';
  });
}

function updateRunnerCameraTarget(alpha: number) {
  const runtime = agentRuntimes.get(agent.id);
  if (!runtime) {
    return;
  }

  tempTarget.set(
    runtime.object.position.x,
    runtime.object.position.y + 1.35,
    runtime.object.position.z + RUNNER_ROOM_CONFIG.cameraLead,
  );
  cameraTarget.lerp(tempTarget, alpha);
}

function shapeFloorSurface(location: LocationId) {
  const positions = floorGeometry.attributes.position;
  for (let index = 0; index < positions.count; index += 1) {
    const x = positions.getX(index);
    const y = positions.getY(index);
    positions.setZ(index, getFloorSurfaceHeight(location, x, y));
  }
  positions.needsUpdate = true;
  floorGeometry.computeVertexNormals();
}

function getFloorSurfaceHeight(location: LocationId, x: number, z: number) {
  const distance = Math.hypot(x, z);
  const edgeFalloff = smoothstep(MAP_BOUNDARY * 1.45, TERRAIN_SIZE * 0.48, distance);
  const radialNoise = Math.sin(x * 0.13 + z * 0.071) * 0.04 + Math.sin(x * 0.031 - z * 0.056) * 0.075;

  if (location === 'moon') {
    return -(edgeFalloff ** 2) * 4.2 + radialNoise * edgeFalloff;
  }

  if (location === 'greece') {
    return Math.max(0, 1 - distance / 72) ** 2 * 1.15 + radialNoise * 0.18;
  }

  if (location === 'runner') {
    const corridorDip = -Math.max(0, 1 - Math.abs(x) / 36) * 0.18;
    return corridorDip + radialNoise * 0.03;
  }

  if (getSimulationRoomConfig(location)) {
    const labGrid = Math.sin(x * 0.42) * Math.sin(z * 0.42) * 0.018;
    return labGrid - Math.max(0, distance - 78) * 0.006;
  }

  return 0;
}

function restoreLocationState(): LocationId {
  const storedLocation = localStorage.getItem(LOCATION_STORAGE_KEY);
  return isLocationId(storedLocation) ? storedLocation : 'meadow';
}

function isLocationId(location: string | null): location is LocationId {
  return (
    location === 'meadow' ||
    location === 'moon' ||
    location === 'greece' ||
    location === 'runner' ||
    Boolean(getSimulationRoomConfig(location))
  );
}

function getSimulationRoomConfig(location: string | null) {
  if (
    location === 'microworld' ||
    location === 'cosmos' ||
    location === 'waves' ||
    location === 'decay' ||
    location === 'pendulum' ||
    location === 'field'
  ) {
    return SIMULATION_ROOMS[location];
  }

  return null;
}

function addWorldCollider(x: number, z: number, radius: number, label: string) {
  worldColliders.push({ x, z, radius, label });
}

function addWorldBoxCollider(x: number, z: number, width: number, depth: number, label: string, rotation = 0) {
  worldColliders.push({
    x,
    z,
    radius: Math.hypot(width, depth) / 2,
    label,
    box: { width, depth, rotation },
  });
}

function addMoonDomeBarrier(barrier: MoonDomeBarrier) {
  moonDomeBarriers.push(barrier);
}

function addClimbableSurface(surface: ClimbableSurface) {
  climbableSurfaces.push(surface);
}

function addFlatClimbableSurface(x: number, z: number, radius: number, height: number, label: string) {
  addClimbableSurface({
    x,
    z,
    radius,
    label,
    heightAt: () => height,
  });
}

function addBoxClimbableSurface(x: number, z: number, width: number, depth: number, height: number, label: string, rotation = 0) {
  addClimbableSurface({
    x,
    z,
    radius: Math.hypot(width, depth) / 2,
    label,
    contains: (worldX, worldZ) => isPointInsideRotatedBox(worldX, worldZ, x, z, width, depth, rotation, AGENT_COLLIDER_RADIUS * 0.35),
    heightAt: () => height,
  });
}

function getNavigablePoint(point: THREE.Vector3) {
  tempNavigablePoint.set(
    THREE.MathUtils.clamp(point.x, -WALK_LIMIT, WALK_LIMIT),
    point.y,
    THREE.MathUtils.clamp(point.z, -WALK_LIMIT, WALK_LIMIT),
  );
  projectOutOfWorldColliders(tempNavigablePoint);
  tempNavigablePoint.y = getWalkableHeightAt(tempNavigablePoint.x, tempNavigablePoint.z);
  return tempNavigablePoint.clone();
}

function getClearNavigablePoint(origin: Position | THREE.Vector3, desired: THREE.Vector3) {
  const originX = origin.x;
  const originZ = origin.z;
  const direct = getNavigablePoint(desired);
  if (isRouteSegmentClear(originX, originZ, direct.x, direct.z)) {
    return direct;
  }

  const distance = Math.max(2.4, Math.min(14, Math.hypot(direct.x - originX, direct.z - originZ)));
  const baseAngle = Math.atan2(direct.z - originZ, direct.x - originX);
  for (let ring = 0; ring < 3; ring += 1) {
    const ringDistance = distance * (1 - ring * 0.22);
    for (let index = 0; index < 12; index += 1) {
      const offset = (index % 2 === 0 ? 1 : -1) * Math.ceil(index / 2) * (Math.PI / 9);
      tempClearRoutePoint.set(
        originX + Math.cos(baseAngle + offset) * ringDistance,
        0,
        originZ + Math.sin(baseAngle + offset) * ringDistance,
      );
      const candidate = getNavigablePoint(tempClearRoutePoint);
      if (isRouteSegmentClear(originX, originZ, candidate.x, candidate.z)) {
        return candidate;
      }
    }
  }

  return direct;
}

function isRouteSegmentClear(
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  padding = AGENT_COLLIDER_RADIUS + 0.22,
  ignoredCollider: WorldCollider | null = null,
) {
  const distance = Math.hypot(toX - fromX, toZ - fromZ);
  const samples = Math.max(4, Math.ceil(distance / 1.15));
  for (let index = 1; index <= samples; index += 1) {
    const t = index / samples;
    const x = THREE.MathUtils.lerp(fromX, toX, t);
    const z = THREE.MathUtils.lerp(fromZ, toZ, t);
    if (isPointBlockedByWorldCollider(x, z, padding, ignoredCollider) || isPointInsideMoonDomeBarrier(x, z, padding)) {
      return false;
    }
  }
  return true;
}

function isPointBlockedByWorldCollider(x: number, z: number, padding: number, ignoredCollider: WorldCollider | null = null) {
  return worldColliders.some((collider) => {
    if (collider === ignoredCollider) {
      return false;
    }

    if (collider.box) {
      const local = worldToRotatedBoxLocal(x, z, collider.x, collider.z, collider.box.rotation);
      return Math.abs(local.x) <= collider.box.width / 2 + padding && Math.abs(local.z) <= collider.box.depth / 2 + padding;
    }

    return Math.hypot(x - collider.x, z - collider.z) <= collider.radius + padding;
  });
}

function isPointInsideMoonDomeBarrier(x: number, z: number, padding: number) {
  return moonDomeBarriers.some((barrier) => {
    const dx = x - barrier.x;
    const dz = z - barrier.z;
    const distance = Math.hypot(dx, dz);
    const angle = Math.atan2(dz, dx);
    const isEntrance = barrier.entrances.some((entrance) => angleDistance(angle, entrance.angle) <= entrance.halfAngle);
    return !isEntrance && Math.abs(distance - barrier.radius) <= barrier.thickness * 0.5 + padding;
  });
}

function projectOutOfWorldColliders(position: THREE.Vector3, snapToWalkableHeight = true) {
  for (let pass = 0; pass < 3; pass += 1) {
    for (const collider of worldColliders) {
      if (collider.box) {
        projectOutOfWorldBoxCollider(position, collider);
        continue;
      }

      const minDistance = collider.radius + AGENT_COLLIDER_RADIUS + WORLD_COLLIDER_PADDING;
      const dx = position.x - collider.x;
      const dz = position.z - collider.z;
      const distance = Math.hypot(dx, dz);
      if (distance >= minDistance) {
        continue;
      }

      const nx = distance > 0.001 ? dx / distance : 1;
      const nz = distance > 0.001 ? dz / distance : 0;
      position.x = collider.x + nx * minDistance;
      position.z = collider.z + nz * minDistance;
    }

    for (const barrier of moonDomeBarriers) {
      projectOutOfMoonDomeBarrier(position, barrier);
    }
  }

  position.x = THREE.MathUtils.clamp(position.x, -WALK_LIMIT, WALK_LIMIT);
  position.z = THREE.MathUtils.clamp(position.z, -WALK_LIMIT, WALK_LIMIT);
  if (snapToWalkableHeight) {
    position.y = getWalkableHeightAt(position.x, position.z);
  }
  return position;
}

function projectOutOfMoonDomeBarrier(position: THREE.Vector3, barrier: MoonDomeBarrier) {
  const dx = position.x - barrier.x;
  const dz = position.z - barrier.z;
  const distance = Math.hypot(dx, dz);
  if (distance <= 0.001) {
    return;
  }

  const angle = Math.atan2(dz, dx);
  const isEntrance = barrier.entrances.some((entrance) => angleDistance(angle, entrance.angle) <= entrance.halfAngle);
  if (isEntrance) {
    return;
  }

  const innerLimit = barrier.radius - barrier.thickness * 0.5 - AGENT_COLLIDER_RADIUS;
  const outerLimit = barrier.radius + barrier.thickness * 0.5 + AGENT_COLLIDER_RADIUS;
  if (distance < innerLimit || distance > outerLimit) {
    return;
  }

  const targetDistance = distance < barrier.radius ? innerLimit : outerLimit;
  position.x = barrier.x + (dx / distance) * targetDistance;
  position.z = barrier.z + (dz / distance) * targetDistance;
}

function angleDistance(first: number, second: number) {
  return Math.abs(Math.atan2(Math.sin(first - second), Math.cos(first - second)));
}

function projectOutOfWorldBoxCollider(position: THREE.Vector3, collider: WorldCollider) {
  if (!collider.box) {
    return;
  }

  const padding = AGENT_COLLIDER_RADIUS + WORLD_COLLIDER_PADDING;
  const local = worldToRotatedBoxLocal(position.x, position.z, collider.x, collider.z, collider.box.rotation);
  const halfWidth = collider.box.width / 2 + padding;
  const halfDepth = collider.box.depth / 2 + padding;
  if (Math.abs(local.x) >= halfWidth || Math.abs(local.z) >= halfDepth) {
    return;
  }

  const pushX = halfWidth - Math.abs(local.x);
  const pushZ = halfDepth - Math.abs(local.z);
  if (pushX < pushZ) {
    local.x = Math.sign(local.x || 1) * halfWidth;
  } else {
    local.z = Math.sign(local.z || 1) * halfDepth;
  }

  const world = rotatedBoxLocalToWorld(local.x, local.z, collider.x, collider.z, collider.box.rotation);
  position.x = world.x;
  position.z = world.z;
}

function isPointInsideRotatedBox(
  x: number,
  z: number,
  centerX: number,
  centerZ: number,
  width: number,
  depth: number,
  rotation: number,
  padding = 0,
) {
  const local = worldToRotatedBoxLocal(x, z, centerX, centerZ, rotation);
  return Math.abs(local.x) <= width / 2 + padding && Math.abs(local.z) <= depth / 2 + padding;
}

function worldToRotatedBoxLocal(x: number, z: number, centerX: number, centerZ: number, rotation: number) {
  const dx = x - centerX;
  const dz = z - centerZ;
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  return {
    x: dx * cos - dz * sin,
    z: dx * sin + dz * cos,
  };
}

function rotatedBoxLocalToWorld(x: number, z: number, centerX: number, centerZ: number, rotation: number) {
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  return {
    x: centerX + x * cos + z * sin,
    z: centerZ - x * sin + z * cos,
  };
}

function getWalkableHeightAt(x: number, z: number) {
  if (activeLocation === 'greece') {
    return getFloorSurfaceHeight('greece', x, z) + getClimbableSurfaceHeightAt(x, z);
  }

  const portalDistance = Math.hypot(x, z);
  const baseBlend = 1 - smoothstep(PORTAL_BASE_RADIUS, PORTAL_BASE_APPROACH_RADIUS, portalDistance);
  const capBlend = 1 - smoothstep(PORTAL_CAP_RADIUS, PORTAL_CAP_APPROACH_RADIUS, portalDistance);
  const baseHeight = PORTAL_BASE_HEIGHT * baseBlend;
  const capLift = (PORTAL_CAP_HEIGHT - PORTAL_BASE_HEIGHT) * capBlend;

  return baseHeight + capLift + getClimbableSurfaceHeightAt(x, z);
}

function getClimbableSurfaceHeightAt(x: number, z: number) {
  let height = 0;

  climbableSurfaces.forEach((surface) => {
    const isOnSurface = surface.contains
      ? surface.contains(x, z)
      : Math.hypot(x - surface.x, z - surface.z) <= surface.radius + AGENT_COLLIDER_RADIUS;
    if (!isOnSurface) {
      return;
    }

    height = Math.max(height, surface.heightAt(x, z));
  });

  return height;
}

function smoothstep(edge0: number, edge1: number, value: number) {
  const t = THREE.MathUtils.clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function createMeadowProps() {
  environmentGroup.add(createMeadowOuterWildlands());
  createGrassBlades();
  environmentGroup.add(createStonePortalTotem());

  const treePositions: Array<[number, number, number]> = [
    [-25, -16, 1.2],
    [-29, 7, 1.45],
    [-18, 25, 1.1],
    [19, -23, 1.25],
    [27, -8, 1.55],
    [23, 20, 1.18],
    [4, 28, 1.35],
    [-7, -28, 1.12],
  ];

  treePositions.forEach(([x, z, scale]) => {
    addWorldCollider(x, z, 0.78 * scale, 'tree');
    environmentGroup.add(createTree(x, z, scale));
  });

  const flowerColors = [0xffdf62, 0xffffff, 0xf68fba, 0x79d9ff];
  const random = mulberry32(26);
  for (let index = 0; index < 54; index += 1) {
    const x = randomRange(random, -22, 22);
    const z = randomRange(random, -22, 22);
    const color = flowerColors[index % flowerColors.length];
    environmentGroup.add(createFlower(x, z, color, randomRange(random, 0.75, 1.25)));
  }

  const rockMaterial = new THREE.MeshStandardMaterial({
    color: 0x9aa390,
    metalness: 0,
    roughness: 0.86,
  });
  const randomRocks = mulberry32(91);

  for (let index = 0; index < 16; index += 1) {
    const rockRadius = randomRange(randomRocks, 0.28, 0.75);
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rockRadius, 0), rockMaterial);
    rock.position.set(randomRange(randomRocks, -25, 25), randomRange(randomRocks, 0.12, 0.3), randomRange(randomRocks, -25, 25));
    rock.scale.set(randomRange(randomRocks, 1, 1.8), randomRange(randomRocks, 0.45, 0.9), randomRange(randomRocks, 0.8, 1.5));
    rock.rotation.set(randomRange(randomRocks, 0, Math.PI), randomRange(randomRocks, 0, Math.PI), randomRange(randomRocks, 0, Math.PI));
    rock.castShadow = true;
    rock.receiveShadow = true;
    addWorldCollider(rock.position.x, rock.position.z, rockRadius * Math.max(rock.scale.x, rock.scale.z) + 0.22, 'rock');
    environmentGroup.add(rock);
  }

  environmentGroup.add(createTerrainRavine({
    name: 'earth-rocky-ravine',
    points: [
      new THREE.Vector2(-78, -34),
      new THREE.Vector2(-62, -22),
      new THREE.Vector2(-54, -4),
      new THREE.Vector2(-37, 9),
      new THREE.Vector2(-31, 30),
    ],
    width: 5.4,
    floorColor: 0x496a39,
    rockColor: 0x87907e,
    accentColor: 0x56604f,
    seed: 771,
  }));

  environmentGroup.add(createTerrainRavine({
    name: 'earth-cliff-cut',
    points: [
      new THREE.Vector2(58, 52),
      new THREE.Vector2(72, 34),
      new THREE.Vector2(66, 12),
      new THREE.Vector2(81, -8),
    ],
    width: 4.6,
    floorColor: 0x3f6337,
    rockColor: 0x95a088,
    accentColor: 0x596554,
    seed: 932,
  }));
}

function createRunnerProps() {
  const runner = new THREE.Group();
  runner.name = 'runner-room-speed-corridor';

  const trackMaterial = new THREE.MeshStandardMaterial({
    color: 0x20283f,
    roughness: 0.62,
    metalness: 0.18,
    emissive: 0x071224,
    emissiveIntensity: 0.35,
  });
  const sideMaterial = new THREE.MeshStandardMaterial({
    color: 0x10182c,
    roughness: 0.72,
    metalness: 0.28,
    emissive: 0x0c2447,
    emissiveIntensity: 0.45,
  });
  const cyanMaterial = new THREE.MeshStandardMaterial({
    color: 0x52f1ff,
    roughness: 0.32,
    metalness: 0.24,
    emissive: 0x19bfff,
    emissiveIntensity: 1.9,
  });
  const magentaMaterial = new THREE.MeshStandardMaterial({
    color: 0xff5ed7,
    roughness: 0.36,
    metalness: 0.2,
    emissive: 0xff2ebd,
    emissiveIntensity: 1.55,
  });
  const amberMaterial = new THREE.MeshStandardMaterial({
    color: 0xffd166,
    roughness: 0.42,
    metalness: 0.18,
    emissive: 0xffa826,
    emissiveIntensity: 1.35,
  });
  const hazardMaterial = new THREE.MeshStandardMaterial({
    color: 0x252b3d,
    roughness: 0.56,
    metalness: 0.32,
    emissive: 0xff4f4f,
    emissiveIntensity: 0.6,
  });
  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x77dcff,
    roughness: 0.12,
    metalness: 0,
    transparent: true,
    opacity: 0.22,
    transmission: 0.45,
  });

  const track = new THREE.Mesh(new THREE.BoxGeometry(28, 0.42, 178), trackMaterial);
  track.name = 'runner-main-three-lane-track';
  track.position.set(0, -0.05, 0);
  track.receiveShadow = true;
  runner.add(track);
  addWorldBoxCollider(-16.2, 0, 2.2, 178, 'runner-left-wall');
  addWorldBoxCollider(16.2, 0, 2.2, 178, 'runner-right-wall');

  [-15.3, 15.3].forEach((x, index) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.4, 178), sideMaterial);
    rail.name = index === 0 ? 'runner-left-raised-wall' : 'runner-right-raised-wall';
    rail.position.set(x, 0.68, 0);
    rail.castShadow = true;
    rail.receiveShadow = true;
    runner.add(rail);

    const glow = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 176), cyanMaterial);
    glow.name = 'runner-wall-neon-strip';
    glow.position.set(x * 0.98, 1.52, 0);
    runner.add(glow);
  });

  [-4.7, 4.7].forEach((x) => {
    const lane = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 172), cyanMaterial);
    lane.name = 'runner-lane-guide-strip';
    lane.position.set(x, 0.2, 0);
    runner.add(lane);
  });

  for (let index = 0; index < 18; index += 1) {
    const markerZ = -84 + index * 10;
    const marker = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.07, 0.36), index % 3 === 0 ? amberMaterial : cyanMaterial);
    marker.name = 'runner-speed-marker';
    marker.position.set(index % 2 === 0 ? -9.2 : 9.2, 0.24, markerZ);
    runner.add(marker);
    runnerMotionObjects.push(marker);
  }

  [
    { z: -62, width: 21, height: 7.8, material: cyanMaterial },
    { z: -26, width: 18, height: 6.2, material: magentaMaterial },
    { z: 18, width: 23, height: 8.6, material: cyanMaterial },
    { z: 58, width: 17, height: 6.6, material: amberMaterial },
  ].forEach((gate, index) => {
    const group = new THREE.Group();
    group.name = 'runner-boost-gate';
    group.position.z = gate.z;
    const leftPost = new THREE.Mesh(new THREE.BoxGeometry(0.55, gate.height, 0.65), gate.material);
    const rightPost = leftPost.clone();
    leftPost.position.set(-gate.width / 2, gate.height / 2, 0);
    rightPost.position.set(gate.width / 2, gate.height / 2, 0);
    const crossbar = new THREE.Mesh(new THREE.BoxGeometry(gate.width, 0.5, 0.65), gate.material);
    crossbar.position.set(0, gate.height, 0);
    group.add(leftPost, rightPost, crossbar);

    const pane = new THREE.Mesh(new THREE.BoxGeometry(gate.width - 2.0, gate.height - 1.8, 0.08), glassMaterial);
    pane.name = 'runner-transparent-speed-field';
    pane.position.set(0, gate.height / 2 + 0.25, 0.05);
    group.add(pane);

    runner.add(group);
    runnerMotionObjects.push(group);
    if (index % 2 === 0) {
      addWorldBoxCollider(0, gate.z, 1.2, 0.8, 'runner-boost-gate-center');
    }
  });

  [
    [-8.4, -45, 3.4, 2.1],
    [7.6, -8, 4.0, 2.7],
    [0, 36, 5.2, 1.9],
    [-7.8, 73, 3.2, 3.2],
  ].forEach(([x, z, width, depth], index) => {
    const obstacle = new THREE.Mesh(new THREE.BoxGeometry(width, 1.7 + index * 0.16, depth), hazardMaterial);
    obstacle.name = 'runner-lane-obstacle';
    obstacle.position.set(x, 1.02, z);
    obstacle.castShadow = true;
    obstacle.receiveShadow = true;
    runner.add(obstacle);
    runnerMotionObjects.push(obstacle);
    addWorldBoxCollider(x, z, width + 0.8, depth + 0.8, 'runner-obstacle');
  });

  [-51, -19, 13, 45, 77].forEach((z, index) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.0, 0.13, 10, 36), index % 2 === 0 ? amberMaterial : magentaMaterial);
    ring.name = 'runner-collectible-energy-ring';
    ring.position.set(index % 2 === 0 ? 6.4 : -6.4, 3.0, z);
    ring.rotation.x = Math.PI / 2;
    runner.add(ring);
    runnerMotionObjects.push(ring);
  });

  const cityMaterial = new THREE.MeshStandardMaterial({
    color: 0x18243d,
    roughness: 0.78,
    metalness: 0.18,
    emissive: 0x071225,
    emissiveIntensity: 0.46,
  });
  const random = mulberry32(4407);
  [-28, 28].forEach((side) => {
    for (let index = 0; index < 26; index += 1) {
      const height = randomRange(random, 4, 18);
      const tower = new THREE.Mesh(new THREE.BoxGeometry(randomRange(random, 2.0, 5.2), height, randomRange(random, 3.0, 8.5)), cityMaterial);
      tower.name = 'runner-background-tower';
      tower.position.set(side + randomRange(random, -7, 7), height / 2 - 0.1, randomRange(random, -88, 88));
      tower.castShadow = true;
      tower.receiveShadow = true;
      runner.add(tower);
    }
  });

  const startPad = new THREE.Mesh(new THREE.CylinderGeometry(10.5, 12.2, 0.34, 48), amberMaterial);
  startPad.name = 'runner-start-pad';
  startPad.position.set(0, 0.22, RUNNER_ROOM_CONFIG.startZ + 8);
  startPad.scale.z = 0.45;
  startPad.receiveShadow = true;
  runner.add(startPad);

  const finishPortal = new THREE.Mesh(new THREE.TorusGeometry(9.6, 0.42, 14, 72), magentaMaterial);
  finishPortal.name = 'runner-far-finish-portal';
  finishPortal.position.set(0, 8.6, RUNNER_ROOM_CONFIG.finishZ - 7);
  finishPortal.rotation.x = Math.PI / 2;
  runner.add(finishPortal);
  runnerMotionObjects.push(finishPortal);

  const finishLine = new THREE.Mesh(new THREE.BoxGeometry(25, 0.08, 0.62), magentaMaterial);
  finishLine.name = 'runner-finish-line';
  finishLine.position.set(0, 0.32, RUNNER_ROOM_CONFIG.finishZ);
  runner.add(finishLine);

  [-RUNNER_ROOM_CONFIG.laneSpacing, 0, RUNNER_ROOM_CONFIG.laneSpacing].forEach((laneX, laneIndex) => {
    for (let index = 0; index < 3; index += 1) {
      const rocket = createRunnerRocket(cyanMaterial, magentaMaterial);
      rocket.object.position.set(
        laneX,
        1.65 + index * 0.48,
        RUNNER_ROOM_CONFIG.rocketSpawnZ - index * 26 - laneIndex * 9,
      );
      rocket.object.rotation.y = -Math.PI / 2;
      rocket.object.userData.runnerPhase = laneIndex * 1.2 + index * 0.47;
      runner.add(rocket.object);
      runnerRockets.push({
        object: rocket.object,
        laneX,
        speed: RUNNER_ROOM_CONFIG.rocketSpeed + index * 1.8 + laneIndex * 0.7,
        radius: 1.35,
        resetOffset: index * 26 + laneIndex * 9,
      });
    }
  });

  environmentGroup.add(runner);
}

function createRunnerRocket(bodyMaterial: THREE.Material, flameMaterial: THREE.Material) {
  const rocket = new THREE.Group();
  rocket.name = 'runner-incoming-rocket';

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 2.6, 18), bodyMaterial);
  body.rotation.z = Math.PI / 2;
  body.castShadow = true;
  rocket.add(body);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.82, 18), bodyMaterial);
  nose.position.x = 1.7;
  nose.rotation.z = -Math.PI / 2;
  nose.castShadow = true;
  rocket.add(nose);

  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.9, 14), flameMaterial);
  flame.name = 'runner-rocket-flame';
  flame.position.x = -1.65;
  flame.rotation.z = Math.PI / 2;
  rocket.add(flame);

  [-0.22, 0.22].forEach((z) => {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.54), flameMaterial);
    fin.position.set(-0.95, -0.36, z);
    fin.rotation.x = z > 0 ? 0.35 : -0.35;
    rocket.add(fin);
  });

  const light = new THREE.PointLight(0xff5ed7, 0.75, 5);
  light.position.set(-1.8, 0, 0);
  rocket.add(light);
  return { object: rocket };
}

function updateRunnerRoom(delta: number) {
  if (activeLocation !== 'runner') {
    return;
  }

  runnerMotionObjects.forEach((object, index) => {
    object.userData.runnerPhase ??= index * 0.61;
    if (object.name === 'runner-speed-marker') {
      object.position.z += delta * 18;
      if (object.position.z > 90) {
        object.position.z = -90;
      }
      const material = object instanceof THREE.Mesh ? object.material as THREE.MeshStandardMaterial : null;
      if (material?.emissiveIntensity !== undefined) {
        material.emissiveIntensity = 1.2 + Math.sin(clock.elapsedTime * 6 + object.userData.runnerPhase) * 0.45;
      }
      return;
    }

    if (object.name === 'runner-collectible-energy-ring' || object.name === 'runner-far-finish-portal') {
      object.rotation.z += delta * (1.8 + index * 0.08);
      object.position.y += Math.sin(clock.elapsedTime * 2.2 + object.userData.runnerPhase) * delta * 0.24;
      return;
    }

    if (object.name === 'runner-boost-gate') {
      object.position.y = Math.sin(clock.elapsedTime * 1.4 + object.userData.runnerPhase) * 0.18;
      return;
    }

    if (object.name === 'runner-lane-obstacle') {
      object.rotation.y = Math.sin(clock.elapsedTime * 1.2 + object.userData.runnerPhase) * 0.08;
    }
  });

  if (hosted) {
    runnerRockets.forEach(({object}, i) => {
      const {x,z} = obstacle(i, clock.elapsedTime);
      object.position.set(x, 1.65, z);
    });
    return;
  }
  updateRunnerRace(delta);
  updateRunnerRockets(delta);
  checkRunnerRocketHits();
  checkRunnerFinish();
}

function updateRunnerRace(delta: number) {
  agents.forEach((agentState, index) => {
    if (agentState.id === agent.id) {
      return;
    }

    const runtime = agentRuntimes.get(agentState.id);
    if (!runtime || runnerWinnerId) {
      return;
    }

    const laneX = typeof runtime.object.userData.runnerLaneX === 'number' ? runtime.object.userData.runnerLaneX : ((index % 3) - 1) * RUNNER_ROOM_CONFIG.laneSpacing;
    const sway = Math.sin(clock.elapsedTime * 0.9 + (runtime.object.userData.runnerSeed ?? index)) * 0.42;
    runtime.object.position.x = THREE.MathUtils.damp(runtime.object.position.x, laneX + sway, 4.5, delta);
    runtime.object.position.z = THREE.MathUtils.clamp(
      runtime.object.position.z - (RUNNER_ROOM_CONFIG.npcForwardSpeed + (index % 3) * 1.1) * delta,
      RUNNER_ROOM_CONFIG.finishZ,
      RUNNER_ROOM_CONFIG.startZ + 16,
    );
    runtime.object.position.y = getWalkableHeightAt(runtime.object.position.x, runtime.object.position.z);
    runtime.object.rotation.y = Math.PI;
    agentState.position = vectorToPosition(runtime.object.position);
    if (agentState.status !== 'Moving') {
      agentState.status = 'Moving';
    }
  });
}

function updateRunnerRockets(delta: number) {
  runnerRockets.forEach((rocket, index) => {
    rocket.object.position.z += rocket.speed * delta;
    rocket.object.position.x = rocket.laneX + Math.sin(clock.elapsedTime * 0.82 + index) * 0.18;
    rocket.object.position.y = 1.65 + Math.sin(clock.elapsedTime * 2.1 + index) * 0.18;
    const flame = rocket.object.getObjectByName('runner-rocket-flame');
    if (flame) {
      flame.scale.setScalar(0.82 + Math.sin(clock.elapsedTime * 9 + index) * 0.16);
    }

    if (rocket.object.position.z > RUNNER_ROOM_CONFIG.rocketResetZ) {
      rocket.object.position.z = RUNNER_ROOM_CONFIG.rocketSpawnZ - rocket.resetOffset;
    }
  });
}

function checkRunnerRocketHits() {
  agents.forEach((agentState, index) => {
    const runtime = agentRuntimes.get(agentState.id);
    if (!runtime) {
      return;
    }

    const hit = runnerRockets.some((rocket) => {
      const dx = runtime.object.position.x - rocket.object.position.x;
      const dz = runtime.object.position.z - rocket.object.position.z;
      const dy = Math.abs(runtime.object.position.y + 1.1 - rocket.object.position.y);
      return Math.hypot(dx, dz) < rocket.radius + AGENT_COLLIDER_RADIUS && dy < 2.1;
    });

    if (!hit) {
      return;
    }

    resetRunnerAgentToStart(agentState, index);
    if (agentState.id === agent.id) {
      addAgentReply('Rocket hit. Restarting from the start line.');
      logEvent('runner_rocket_hit', 'Runner agent was hit by rocket', { room: 'runner' }, agentState);
      renderHud();
    }
  });
}

function checkRunnerFinish() {
  if (runnerWinnerId) {
    return;
  }

  const winner = agents.find((agentState) => {
    const runtime = agentRuntimes.get(agentState.id);
    return runtime ? runtime.object.position.z <= RUNNER_ROOM_CONFIG.finishZ + 0.1 : false;
  });

  if (!winner) {
    return;
  }

  runnerWinnerId = winner.id;
  const winnerRuntime = agentRuntimes.get(winner.id);
  if (winnerRuntime) {
    winnerRuntime.object.position.z = RUNNER_ROOM_CONFIG.finishZ;
  }
  winner.status = 'Holding';
  addAgentReply(`${winner.name} wins the Runner room.`);
  logEvent('runner_finished', `${winner.name} won the Runner room`, { winnerId: winner.id, room: 'runner' }, winner);
  renderHud();
}

function resetRunnerAgentToStart(agentState: AgentState, index: number) {
  const runtime = agentRuntimes.get(agentState.id);
  if (!runtime) {
    return;
  }

  const lane = (index % 3) - 1;
  const x = lane * RUNNER_ROOM_CONFIG.laneSpacing;
  const z = RUNNER_ROOM_CONFIG.startZ + Math.floor(index / 3) * 4.2;
  runtime.object.position.set(x, getWalkableHeightAt(x, z), z);
  runtime.object.rotation.y = Math.PI;
  runtime.object.userData.runnerLaneX = x;
  agentState.position = vectorToPosition(runtime.object.position);
  agentState.destination = null;
  agentState.status = 'Idle';
}

function createSimulationRoomProps(location: LocationId, config: NonNullable<ReturnType<typeof getSimulationRoomConfig>>) {
  const room = new THREE.Group();
  room.name = `${location}-draft-simulation-room`;
  environmentGroup.add(room);

  room.add(createSimulationBoundary(config));
  room.add(createSimulationSignalMasts(config));

  if (location === 'microworld') {
    room.add(createMicroworldDraft(config));
  } else if (location === 'cosmos') {
    room.add(createCosmosDraft(config));
  } else if (location === 'waves') {
    room.add(createWavesDraft(config));
  } else if (location === 'decay') {
    room.add(createDecayDraft(config));
  } else if (location === 'pendulum') {
    room.add(createPendulumDraft(config));
  } else if (location === 'field') {
    room.add(createFieldDraft(config));
  }
}

function createSimulationBoundary(config: NonNullable<ReturnType<typeof getSimulationRoomConfig>>) {
  const group = new THREE.Group();
  group.name = 'simulation-room-boundary';
  const ringMaterial = new THREE.MeshBasicMaterial({ color: config.accent, transparent: true, opacity: 0.2, side: THREE.DoubleSide });
  const outer = new THREE.Mesh(new THREE.RingGeometry(76, 77.4, 128), ringMaterial);
  outer.name = 'simulation-room-outer-ring';
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = 0.04;
  group.add(outer);

  for (let index = 0; index < 48; index += 1) {
    const angle = (index / 48) * Math.PI * 2;
    const radius = index % 2 === 0 ? 56 : 68;
    const tick = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.08, index % 2 === 0 ? 5.2 : 2.8),
      new THREE.MeshBasicMaterial({ color: config.accent, transparent: true, opacity: index % 2 === 0 ? 0.28 : 0.16 }),
    );
    tick.name = 'simulation-room-boundary-tick';
    tick.position.set(Math.cos(angle) * radius, 0.08, Math.sin(angle) * radius);
    tick.rotation.y = -angle;
    group.add(tick);
  }

  return group;
}

function createSimulationSignalMasts(config: NonNullable<ReturnType<typeof getSimulationRoomConfig>>) {
  const group = new THREE.Group();
  group.name = 'simulation-room-signal-masts';
  const mastMaterial = new THREE.MeshStandardMaterial({ color: 0x23323a, roughness: 0.7, metalness: 0.35 });
  const glowMaterial = new THREE.MeshBasicMaterial({ color: config.accent, transparent: true, opacity: 0.74 });

  [
    [-66, -66],
    [66, -66],
    [66, 66],
    [-66, 66],
  ].forEach(([x, z], index) => {
    const mast = new THREE.Group();
    mast.name = 'simulation-room-signal-mast';
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 7.2, 8), mastMaterial);
    pole.position.y = 3.6;
    mast.add(pole);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.7, 16, 10), glowMaterial.clone());
    beacon.position.y = 7.42;
    beacon.userData.motion = 'pulse';
    beacon.userData.phase = index * 0.8;
    beacon.userData.baseOpacity = 0.58;
    mast.add(beacon);
    simulationMotionObjects.push(beacon);
    mast.position.set(x, getFloorSurfaceHeight('meadow', x, z), z);
    group.add(mast);
  });

  return group;
}

function createMicroworldDraft(config: NonNullable<ReturnType<typeof getSimulationRoomConfig>>) {
  const group = new THREE.Group();
  group.name = 'sim-01-microworld-molecular-gas';
  const moleculeMaterial = new THREE.MeshBasicMaterial({ color: config.accent, transparent: true, opacity: 0.78 });
  const brownianMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const trackMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.24 });
  const random = mulberry32(101);

  const chamber = new THREE.Mesh(
    new THREE.BoxGeometry(52, 0.18, 34),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.045 }),
  );
  chamber.position.y = 0.2;
  group.add(chamber);

  for (let index = 0; index < 90; index += 1) {
    const molecule = new THREE.Mesh(new THREE.SphereGeometry(randomRange(random, 0.12, 0.24), 8, 6), moleculeMaterial.clone());
    molecule.name = 'microworld-gas-molecule';
    molecule.position.set(randomRange(random, -24, 24), randomRange(random, 1.0, 4.4), randomRange(random, -15, 15));
    molecule.userData.motion = 'molecule';
    molecule.userData.velocity = new THREE.Vector3(randomRange(random, -8, 8), randomRange(random, -1.6, 1.6), randomRange(random, -8, 8));
    molecule.userData.bounds = { x: 25, z: 16, minY: 0.8, maxY: 4.8 };
    simulationMotionObjects.push(molecule);
    group.add(molecule);
  }

  const brownian = new THREE.Mesh(new THREE.SphereGeometry(1.45, 24, 16), brownianMaterial);
  brownian.name = 'microworld-brownian-particle';
  brownian.position.set(0, 2.1, 0);
  brownian.userData.motion = 'brownian';
  brownian.userData.phase = 0;
  simulationMotionObjects.push(brownian);
  group.add(brownian);

  const trackPoints = [
    new THREE.Vector3(-14, 0.42, 3),
    new THREE.Vector3(-10, 0.42, 5),
    new THREE.Vector3(-6, 0.42, 2),
    new THREE.Vector3(-2, 0.42, 4),
    new THREE.Vector3(2, 0.42, -1),
    new THREE.Vector3(7, 0.42, 1),
    new THREE.Vector3(11, 0.42, -4),
    new THREE.Vector3(15, 0.42, -2),
  ];
  group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(trackPoints), trackMaterial));

  return group;
}

function createCosmosDraft(config: NonNullable<ReturnType<typeof getSimulationRoomConfig>>) {
  const group = new THREE.Group();
  group.name = 'sim-02-cosmos-n-body';
  const star = new THREE.Mesh(new THREE.SphereGeometry(3.4, 32, 20), new THREE.MeshBasicMaterial({ color: 0xfff1a8 }));
  star.name = 'cosmos-primary-star';
  star.position.y = 4.6;
  group.add(star);

  [11, 19, 30, 43].forEach((radius, index) => {
    const orbit = new THREE.Mesh(
      new THREE.RingGeometry(radius - 0.04, radius + 0.04, 128),
      new THREE.MeshBasicMaterial({ color: config.accent, transparent: true, opacity: 0.18, side: THREE.DoubleSide }),
    );
    orbit.rotation.x = -Math.PI / 2;
    orbit.position.y = 0.7 + index * 0.06;
    group.add(orbit);

    const planet = new THREE.Mesh(
      new THREE.SphereGeometry(0.75 + index * 0.18, 18, 12),
      new THREE.MeshBasicMaterial({ color: [0x68f3ff, 0xff7ad9, 0x8eff7c, 0xffcf5a][index] }),
    );
    planet.name = 'cosmos-orbiting-body';
    planet.userData.motion = 'orbit';
    planet.userData.radius = radius;
    planet.userData.speed = 0.18 + index * 0.07;
    planet.userData.phase = index * 1.4;
    planet.userData.height = 2.0 + index * 0.35;
    simulationMotionObjects.push(planet);
    group.add(planet);
  });

  return group;
}

function createWavesDraft(config: NonNullable<ReturnType<typeof getSimulationRoomConfig>>) {
  const group = new THREE.Group();
  group.name = 'sim-03-waves-interference';
  const sourceMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const ringMaterial = new THREE.MeshBasicMaterial({ color: config.accent, transparent: true, opacity: 0.18, side: THREE.DoubleSide });

  [-13, 13].forEach((x, sourceIndex) => {
    const source = new THREE.Mesh(new THREE.SphereGeometry(1.1, 18, 12), sourceMaterial);
    source.name = 'waves-point-source';
    source.position.set(x, 1.4, 0);
    source.userData.motion = 'pulse';
    source.userData.phase = sourceIndex * Math.PI;
    source.userData.baseOpacity = 0.8;
    simulationMotionObjects.push(source);
    group.add(source);

    for (let ringIndex = 0; ringIndex < 6; ringIndex += 1) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(4 + ringIndex * 5, 4.14 + ringIndex * 5, 96), ringMaterial.clone());
      ring.name = 'waves-expanding-ring';
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, 0.38, 0);
      ring.userData.motion = 'waveRing';
      ring.userData.phase = ringIndex * 0.68 + sourceIndex * 0.4;
      ring.userData.baseScale = 1;
      simulationMotionObjects.push(ring);
      group.add(ring);
    }
  });

  for (let index = 0; index < 15; index += 1) {
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 0.04, 62),
      new THREE.MeshBasicMaterial({ color: index % 2 === 0 ? config.accent : 0xffffff, transparent: true, opacity: 0.08 }),
    );
    stripe.position.set((index - 7) * 4.2, 0.22, 0);
    stripe.userData.motion = 'waveStripe';
    stripe.userData.phase = index * 0.35;
    simulationMotionObjects.push(stripe);
    group.add(stripe);
  }

  return group;
}

function createDecayDraft(config: NonNullable<ReturnType<typeof getSimulationRoomConfig>>) {
  const group = new THREE.Group();
  group.name = 'det-04-decay-geiger-lattice';
  const nucleusGeometry = new THREE.BoxGeometry(0.62, 0.1, 0.62);
  const random = mulberry32(404);

  for (let xIndex = 0; xIndex < 38; xIndex += 1) {
    for (let zIndex = 0; zIndex < 24; zIndex += 1) {
      const age = random();
      const nucleus = new THREE.Mesh(
        nucleusGeometry,
        new THREE.MeshBasicMaterial({ color: age > 0.68 ? 0x3d4b39 : config.accent, transparent: true, opacity: age > 0.68 ? 0.28 : 0.72 }),
      );
      nucleus.name = 'decay-nucleus-cell';
      nucleus.position.set((xIndex - 18.5) * 1.1, 0.32, (zIndex - 11.5) * 1.1);
      nucleus.userData.motion = 'decayCell';
      nucleus.userData.phase = randomRange(random, 0, Math.PI * 2);
      nucleus.userData.live = age <= 0.68;
      simulationMotionObjects.push(nucleus);
      group.add(nucleus);
    }
  }

  const graphMaterial = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.72 });
  const points: THREE.Vector3[] = [];
  for (let index = 0; index <= 34; index += 1) {
    const x = -20 + index * 1.2;
    const z = 25 - Math.exp(-index / 11) * 17;
    points.push(new THREE.Vector3(x, 1.2, z));
  }
  group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), graphMaterial));

  return group;
}

function createPendulumDraft(config: NonNullable<ReturnType<typeof getSimulationRoomConfig>>) {
  const group = new THREE.Group();
  group.name = 'sim-05-chaotic-double-pendulum';
  const anchor = new THREE.Mesh(new THREE.SphereGeometry(0.55, 18, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  anchor.position.set(0, 14, 0);
  group.add(anchor);

  const armGroup = new THREE.Group();
  armGroup.name = 'pendulum-active-armature';
  armGroup.userData.motion = 'pendulum';
  armGroup.userData.phase = 0;
  simulationMotionObjects.push(armGroup);
  group.add(armGroup);

  const rodMaterial = new THREE.MeshBasicMaterial({ color: config.accent, transparent: true, opacity: 0.84 });
  const bobMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const rod1 = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 10, 8), rodMaterial);
  rod1.name = 'pendulum-rod-1';
  const rod2 = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 8, 8), rodMaterial.clone());
  rod2.name = 'pendulum-rod-2';
  const bob1 = new THREE.Mesh(new THREE.SphereGeometry(0.72, 18, 12), bobMaterial);
  bob1.name = 'pendulum-bob-1';
  const bob2 = new THREE.Mesh(new THREE.SphereGeometry(1.0, 22, 14), bobMaterial.clone());
  bob2.name = 'pendulum-bob-2';
  armGroup.add(rod1, rod2, bob1, bob2);

  for (let index = 0; index < 32; index += 1) {
    const ghost = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 8, 6),
      new THREE.MeshBasicMaterial({ color: config.accent, transparent: true, opacity: 0.08 + index * 0.01 }),
    );
    ghost.name = 'pendulum-ghost-trail';
    ghost.userData.motion = 'pendulumGhost';
    ghost.userData.phase = index * 0.19;
    simulationMotionObjects.push(ghost);
    group.add(ghost);
  }

  return group;
}

function createFieldDraft(config: NonNullable<ReturnType<typeof getSimulationRoomConfig>>) {
  const group = new THREE.Group();
  group.name = 'sim-06-electrostatic-field';
  const plusMaterial = new THREE.MeshBasicMaterial({ color: 0xff6b6b });
  const minusMaterial = new THREE.MeshBasicMaterial({ color: 0x68f3ff });
  const lineMaterial = new THREE.LineBasicMaterial({ color: config.accent, transparent: true, opacity: 0.28 });

  [
    { x: -18, z: 0, sign: 1 },
    { x: 18, z: 0, sign: -1 },
    { x: 0, z: -18, sign: 1 },
    { x: 0, z: 18, sign: -1 },
  ].forEach((charge, index) => {
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(1.6, 24, 16), charge.sign > 0 ? plusMaterial : minusMaterial);
    sphere.name = charge.sign > 0 ? 'field-positive-charge' : 'field-negative-charge';
    sphere.position.set(charge.x, 1.8, charge.z);
    sphere.userData.motion = 'pulse';
    sphere.userData.phase = index * 0.7;
    sphere.userData.baseOpacity = 0.9;
    simulationMotionObjects.push(sphere);
    group.add(sphere);
  });

  for (let index = 0; index < 28; index += 1) {
    const angle = (index / 28) * Math.PI * 2;
    const points: THREE.Vector3[] = [];
    for (let step = 0; step < 42; step += 1) {
      const t = step / 41;
      const radius = 8 + t * 40;
      const curl = Math.sin(t * Math.PI * 2 + index * 0.4) * 5;
      points.push(new THREE.Vector3(Math.cos(angle + t * 0.85) * radius, 0.72 + t * 2.2, Math.sin(angle + t * 0.85) * radius + curl));
    }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), lineMaterial.clone());
    line.name = 'field-streamline';
    line.userData.motion = 'fieldLine';
    line.userData.phase = index * 0.24;
    simulationMotionObjects.push(line);
    group.add(line);
  }

  return group;
}

function createGreekProps() {
  environmentGroup.add(createGreekOuterHighlands());
  environmentGroup.add(createGreekPathNetwork());
  environmentGroup.add(createGreekDeepRiver());
  environmentGroup.add(createGreekTemple(0, -10, 1.05));
  environmentGroup.add(createGreekFountain(17, 4, 1.0));
  environmentGroup.add(createGreekHangingGardens(48, -31, 1.0, -0.36));
  environmentGroup.add(createGreekAgora(0, 18, 1.0));
  environmentGroup.add(createGreekAmphitheater(-50, 24, 0.92, 1.18));
  environmentGroup.add(createGreekHarborEdge());

  const oliveTreePositions: Array<[number, number, number]> = [
    [-18, -29, 1.0],
    [-28, -18, 1.18],
    [24, -25, 1.08],
    [34, -10, 1.22],
    [-44, 28, 1.0],
    [42, 27, 0.95],
    [16, 42, 1.12],
    [-14, 41, 1.06],
  ];

  oliveTreePositions.forEach(([x, z, scale]) => {
    addWorldCollider(x, z, 1.15 * scale, 'olive-tree');
    environmentGroup.add(createOliveTree(x, z, scale));
  });

  [
    [-20, 12, -0.2, 0.82],
    [20, 12, 0.22, 0.82],
    [-8, 32, 0.14, 0.72],
    [10, 31, -0.18, 0.72],
  ].forEach(([x, z, rotation, scale]) => {
    environmentGroup.add(createGreekStatue(x, z, rotation, scale));
    addWorldCollider(x, z, 0.72 * scale, 'marble-statue');
  });

  const random = mulberry32(7301);
  const shardMaterial = new THREE.MeshStandardMaterial({ color: 0xd8d1bf, roughness: 0.86, metalness: 0.02 });
  for (let index = 0; index < 28; index += 1) {
    const shard = new THREE.Mesh(new THREE.DodecahedronGeometry(randomRange(random, 0.18, 0.48), 0), shardMaterial);
    shard.position.set(randomRange(random, -55, 55), randomRange(random, 0.08, 0.24), randomRange(random, -42, 52));
    shard.scale.set(randomRange(random, 1, 2.2), randomRange(random, 0.28, 0.65), randomRange(random, 0.7, 1.7));
    shard.rotation.set(randomRange(random, 0, Math.PI), randomRange(random, 0, Math.PI), randomRange(random, 0, Math.PI));
    shard.castShadow = true;
    shard.receiveShadow = true;
    environmentGroup.add(shard);
  }
}

function createGreekDeepRiver() {
  const river = new THREE.Group();
  river.name = 'ancient-greece-deep-river';
  const riverPoints = [
    new THREE.Vector2(-75, 65),
    new THREE.Vector2(-68, 49),
    new THREE.Vector2(-63, 29),
    new THREE.Vector2(-56, 8),
    new THREE.Vector2(-44, -12),
    new THREE.Vector2(-32, -31),
    new THREE.Vector2(-17, -49),
    new THREE.Vector2(1, -63),
    new THREE.Vector2(25, -74),
  ];

  const bedMaterial = new THREE.MeshStandardMaterial({
    color: 0x34565a,
    roughness: 0.96,
    metalness: 0,
  });
  const shadowMaterial = new THREE.MeshBasicMaterial({
    color: 0x062537,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const bankMaterial = new THREE.MeshStandardMaterial({
    color: 0xa68f66,
    roughness: 0.98,
    metalness: 0,
  });
  const wetBankMaterial = new THREE.MeshStandardMaterial({
    color: 0x58746a,
    roughness: 0.92,
    metalness: 0,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  });

  const riverBed = createGreekPathRibbon(riverPoints, 9.7, bedMaterial, -0.46);
  riverBed.name = 'river-recessed-bed';
  river.add(riverBed);

  const deepChannel = createGreekPathRibbon(riverPoints, 4.45, shadowMaterial, -0.18);
  deepChannel.name = 'river-deep-center-shadow';
  river.add(deepChannel);

  const waterSurface = createGreekPathRibbon(riverPoints, 7.55, createGreekRiverWaterMaterial(0.84), 0.072);
  waterSurface.name = 'river-depth-water-surface';
  waterSurface.renderOrder = 2;
  river.add(waterSurface);

  [-4.95, 4.95].forEach((offset, index) => {
    const bank = createGreekPathRibbon(createOffsetGreekPolyline(riverPoints, offset), 1.25, bankMaterial, 0.12);
    bank.name = index === 0 ? 'river-left-raised-bank' : 'river-right-raised-bank';
    river.add(bank);

    const wetEdge = createGreekPathRibbon(createOffsetGreekPolyline(riverPoints, offset * 0.72), 0.34, wetBankMaterial, 0.082);
    wetEdge.name = index === 0 ? 'river-left-wet-edge' : 'river-right-wet-edge';
    river.add(wetEdge);
  });

  const foamMaterial = new THREE.MeshBasicMaterial({
    color: 0xe9ffff,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  [-1.15, 0.8, 1.85].forEach((offset, index) => {
    const streak = createGreekPathRibbon(createOffsetGreekPolyline(riverPoints, offset), 0.12 + index * 0.025, foamMaterial, 0.095 + index * 0.006);
    streak.name = 'river-flow-highlight';
    streak.renderOrder = 3;
    river.add(streak);
  });

  const pebbleMaterial = new THREE.MeshStandardMaterial({ color: 0x8a8170, roughness: 0.9, metalness: 0 });
  const random = mulberry32(1548);
  for (let index = 0; index < 34; index += 1) {
    const segment = Math.floor(randomRange(random, 0, riverPoints.length - 1.001));
    const pointA = riverPoints[segment];
    const pointB = riverPoints[segment + 1];
    const t = random();
    const side = random() > 0.5 ? -1 : 1;
    const edgeOffset = randomRange(random, 4.7, 6.35) * side;
    const offsetSegment = createOffsetGreekPolyline([pointA, pointB], edgeOffset);
    const offsetPoint = offsetSegment[0].clone().lerp(offsetSegment[1], t);
    const pebble = new THREE.Mesh(new THREE.DodecahedronGeometry(randomRange(random, 0.12, 0.36), 0), pebbleMaterial);
    pebble.position.set(offsetPoint.x, getFloorSurfaceHeight('greece', offsetPoint.x, offsetPoint.y) + randomRange(random, 0.12, 0.24), offsetPoint.y);
    pebble.scale.set(randomRange(random, 1.0, 1.9), randomRange(random, 0.32, 0.72), randomRange(random, 0.8, 1.55));
    pebble.rotation.set(randomRange(random, 0, Math.PI), randomRange(random, 0, Math.PI), randomRange(random, 0, Math.PI));
    pebble.castShadow = true;
    pebble.receiveShadow = true;
    river.add(pebble);
    addWorldCollider(pebble.position.x, pebble.position.z, 0.34, 'river-bank-stone');
  }

  return river;
}

function createMoonProps() {
  environmentGroup.add(createMoonStarfield());
  environmentGroup.add(createMoonPlanet());
  environmentGroup.add(createMoonSun());

  const random = mulberry32(2401);
  const craterMaterial = new THREE.MeshStandardMaterial({
    color: 0x898c88,
    metalness: 0,
    roughness: 0.98,
  });
  const craterShadowMaterial = new THREE.MeshBasicMaterial({
    color: 0x2d3442,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });

  [
    [-21, 11, 2.2, 0.65],
    [5, 4, 1.8, 0.42],
    [19, -18, 2.4, 0.72],
    [-6, 19, 1.5, 0.38],
    [-42, 38, 3.1, 0.72],
    [34, 43, 2.6, 0.58],
    [51, -39, 3.4, 0.8],
    [-56, -32, 2.5, 0.52],
  ].forEach(([x, z, radius, depth]) => {
    if (isInsideMoonCityDomeClearance(x, z, radius + 2)) {
      return;
    }
    environmentGroup.add(createMoonCrater(x, z, radius, depth, craterMaterial, craterShadowMaterial));
  });

  for (let index = 0; index < 86; index += 1) {
    const radius = randomRange(random, 0.18, 0.7);
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(radius, 0), craterMaterial);
    rock.position.set(randomRange(random, -70, 70), randomRange(random, 0.08, 0.22), randomRange(random, -70, 70));
    moveMoonRockOutsideCityDome(rock.position, random);
    rock.scale.set(randomRange(random, 1.0, 2.0), randomRange(random, 0.35, 0.78), randomRange(random, 0.8, 1.7));
    rock.rotation.set(randomRange(random, 0, Math.PI), randomRange(random, 0, Math.PI), randomRange(random, 0, Math.PI));
    rock.castShadow = true;
    rock.receiveShadow = true;
    if (radius > 0.34) {
      addWorldCollider(rock.position.x, rock.position.z, radius * Math.max(rock.scale.x, rock.scale.z) + 0.18, 'moon-rock');
    }
    environmentGroup.add(rock);
  }

  environmentGroup.add(createTerrainRavine({
    name: 'moon-canyon-west',
    points: [
      new THREE.Vector2(-82, 54),
      new THREE.Vector2(-67, 36),
      new THREE.Vector2(-73, 16),
      new THREE.Vector2(-88, 5),
      new THREE.Vector2(-96, -18),
    ],
    width: 6.8,
    floorColor: 0x777974,
    rockColor: 0xa8aaa5,
    accentColor: 0x696c67,
    seed: 1441,
  }));

  environmentGroup.add(createTerrainRavine({
    name: 'moon-launch-scarp',
    points: [
      new THREE.Vector2(40, -72),
      new THREE.Vector2(58, -65),
      new THREE.Vector2(78, -70),
      new THREE.Vector2(92, -56),
    ],
    width: 5.8,
    floorColor: 0x747671,
    rockColor: 0xb0b2ad,
    accentColor: 0x686b66,
    seed: 1882,
  }));

  environmentGroup.add(createMoonOuterHighlands());
  environmentGroup.add(createMoonPathNetwork());
  environmentGroup.add(createMoonExplorationBlock());
  environmentGroup.add(createMoonBaseBlock());
  environmentGroup.add(createMoonCityDome(MOON_CITY_DOME_CENTER.x, MOON_CITY_DOME_CENTER.y, 1.0));
  environmentGroup.add(createMoonLogisticsBlock());
  environmentGroup.add(createBuriedRocket(-13, 11, -0.45, 1.0));
  environmentGroup.add(createBuriedRocket(15, -7, 0.56, 0.86));
  environmentGroup.add(createMoonRover(-78, -64, 0.18, 1.0, [
    [-78, -64],
    [-34, -78],
    [24, -66],
    [76, -35],
    [82, 18],
    [34, 68],
    [-24, 78],
    [-76, 38],
  ], 5.4));
  environmentGroup.add(createMoonRover(72, 66, -0.62, 0.9, [
    [72, 66],
    [84, 26],
    [50, -6],
    [26, -42],
    [-18, -78],
    [-72, -56],
    [-84, -8],
    [-42, 34],
    [10, 60],
  ], 4.7));
  environmentGroup.add(createMoonRover(-12, 76, 0.82, 0.78, [
    [-12, 76],
    [34, 42],
    [78, 6],
    [54, -52],
    [4, -82],
    [-56, -70],
    [-82, -24],
    [-58, 28],
  ], 4.2));

}

function moveMoonRockOutsideCityDome(position: THREE.Vector3, random: () => number) {
  const dx = position.x - MOON_CITY_DOME_CENTER.x;
  const dz = position.z - MOON_CITY_DOME_CENTER.y;
  const distance = Math.hypot(dx, dz);
  const clearance = MOON_CITY_DOME_FOUNDATION_RADIUS + randomRange(random, 4, 18);
  if (distance >= clearance) {
    return;
  }

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const angle = randomRange(random, -0.22, Math.PI / 2 + 0.22);
    const nextX = MOON_CITY_DOME_CENTER.x + Math.cos(angle) * clearance;
    const nextZ = MOON_CITY_DOME_CENTER.y + Math.sin(angle) * clearance;
    if (Math.abs(nextX) <= WALK_LIMIT && Math.abs(nextZ) <= WALK_LIMIT && !isInsideMoonCityDomeClearance(nextX, nextZ, 0)) {
      position.x = nextX;
      position.z = nextZ;
      return;
    }
  }

  position.x = randomRange(random, 12, 76);
  position.z = randomRange(random, -74, 28);
}

function isInsideMoonCityDomeClearance(x: number, z: number, extraClearance: number) {
  return Math.hypot(x - MOON_CITY_DOME_CENTER.x, z - MOON_CITY_DOME_CENTER.y) < MOON_CITY_DOME_FOUNDATION_RADIUS + extraClearance;
}

function createMoonOuterHighlands() {
  const highlands = new THREE.Group();
  highlands.name = 'moon-outer-highlands-beyond-electric-fence';
  const random = mulberry32(9184);
  const hillMaterial = new THREE.MeshStandardMaterial({
    color: 0x9b9d98,
    metalness: 0.01,
    roughness: 0.98,
  });
  const ridgeMaterial = new THREE.MeshStandardMaterial({
    color: 0x8d908b,
    metalness: 0.02,
    roughness: 0.96,
  });
  const darkRockMaterial = new THREE.MeshStandardMaterial({
    color: 0x686b67,
    metalness: 0.02,
    roughness: 0.99,
  });
  const outerShelf = new THREE.Mesh(
    new THREE.CircleGeometry(420, 160),
    new THREE.MeshStandardMaterial({
      color: 0x92948f,
      metalness: 0,
      roughness: 0.99,
      transparent: true,
      opacity: 0.92,
    }),
  );
  outerShelf.name = 'moon-outer-regolith-shelf-beyond-map';
  outerShelf.rotation.x = -Math.PI / 2;
  outerShelf.position.y = -0.18;
  outerShelf.receiveShadow = true;
  highlands.add(outerShelf);

  [
    { x: -123, z: -76, rotation: 0.35, scale: 1.18, count: 11 },
    { x: -118, z: 96, rotation: -0.62, scale: 1.28, count: 13 },
    { x: 112, z: 88, rotation: 0.78, scale: 1.08, count: 10 },
    { x: 126, z: -72, rotation: -0.48, scale: 1.32, count: 14 },
    { x: -18, z: 122, rotation: 0.04, scale: 1.18, count: 12 },
    { x: 58, z: -126, rotation: -0.2, scale: 1.06, count: 10 },
  ].forEach((cluster) => {
    highlands.add(createMoonHighlandCluster(cluster.x, cluster.z, cluster.rotation, cluster.scale, cluster.count, random, hillMaterial, ridgeMaterial, darkRockMaterial));
  });

  const ridgePoints = [
    new THREE.Vector2(-142, -112),
    new THREE.Vector2(-105, -122),
    new THREE.Vector2(-58, -130),
    new THREE.Vector2(-10, -124),
    new THREE.Vector2(42, -132),
    new THREE.Vector2(96, -118),
    new THREE.Vector2(142, -106),
  ];
  highlands.add(createMoonDistantRidge('moon-southern-distant-ridge', ridgePoints, 1.05, random, ridgeMaterial, darkRockMaterial));

  const northernRidgePoints = [
    new THREE.Vector2(-150, 118),
    new THREE.Vector2(-108, 132),
    new THREE.Vector2(-62, 123),
    new THREE.Vector2(-14, 135),
    new THREE.Vector2(48, 126),
    new THREE.Vector2(104, 134),
    new THREE.Vector2(150, 116),
  ];
  highlands.add(createMoonDistantRidge('moon-northern-distant-ridge', northernRidgePoints, 0.92, random, ridgeMaterial, darkRockMaterial));
  highlands.add(createMoonDistantRidge('moon-eastern-distant-ridge', [
    new THREE.Vector2(132, -148),
    new THREE.Vector2(146, -104),
    new THREE.Vector2(137, -62),
    new THREE.Vector2(151, -14),
    new THREE.Vector2(140, 42),
    new THREE.Vector2(148, 94),
    new THREE.Vector2(134, 146),
  ], 0.98, random, ridgeMaterial, darkRockMaterial));
  highlands.add(createMoonDistantRidge('moon-western-distant-ridge', [
    new THREE.Vector2(-136, -146),
    new THREE.Vector2(-150, -96),
    new THREE.Vector2(-138, -48),
    new THREE.Vector2(-153, 6),
    new THREE.Vector2(-142, 58),
    new THREE.Vector2(-149, 108),
    new THREE.Vector2(-132, 150),
  ], 1.08, random, ridgeMaterial, darkRockMaterial));
  highlands.add(createMoonHorizonMountainRing(random, ridgeMaterial, darkRockMaterial));

  return highlands;
}

function createMoonHighlandCluster(
  x: number,
  z: number,
  rotation: number,
  scale: number,
  count: number,
  random: () => number,
  hillMaterial: THREE.Material,
  ridgeMaterial: THREE.Material,
  darkRockMaterial: THREE.Material,
) {
  const cluster = new THREE.Group();
  cluster.name = 'moon-highland-rock-cluster';
  cluster.position.set(x, getFloorSurfaceHeight('moon', x, z) - 0.04, z);
  cluster.rotation.y = rotation;

  const base = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), hillMaterial);
  base.name = 'moon-highland-rounded-hill';
  base.position.y = 1.25 * scale;
  base.scale.set(12.5 * scale, 2.7 * scale, 8.4 * scale);
  base.rotation.set(randomRange(random, -0.04, 0.04), randomRange(random, 0, Math.PI), randomRange(random, -0.06, 0.06));
  base.castShadow = true;
  base.receiveShadow = true;
  cluster.add(base);

  for (let index = 0; index < count; index += 1) {
    const angle = randomRange(random, 0, Math.PI * 2);
    const distance = randomRange(random, 2.5, 10.5) * scale;
    const height = randomRange(random, 1.8, 6.2) * scale;
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(randomRange(random, 0.9, 2.4) * scale, 0),
      index % 4 === 0 ? darkRockMaterial : ridgeMaterial,
    );
    rock.name = 'moon-highland-boulder';
    rock.position.set(Math.cos(angle) * distance, height * 0.42, Math.sin(angle) * distance * 0.72);
    rock.scale.set(randomRange(random, 1.4, 3.8), randomRange(random, 0.8, 2.7), randomRange(random, 1.0, 3.1));
    rock.rotation.set(randomRange(random, 0, Math.PI), randomRange(random, 0, Math.PI), randomRange(random, 0, Math.PI));
    rock.castShadow = true;
    rock.receiveShadow = true;
    cluster.add(rock);
  }

  return cluster;
}

function createMoonDistantRidge(
  name: string,
  points: THREE.Vector2[],
  scale: number,
  random: () => number,
  ridgeMaterial: THREE.Material,
  darkRockMaterial: THREE.Material,
) {
  const ridge = new THREE.Group();
  ridge.name = name;

  points.forEach((point, index) => {
    const mound = new THREE.Mesh(
      new THREE.DodecahedronGeometry(randomRange(random, 1.0, 2.0), 0),
      index % 3 === 0 ? darkRockMaterial : ridgeMaterial,
    );
    mound.name = 'moon-distant-ridge-mound';
    mound.position.set(point.x, getFloorSurfaceHeight('moon', point.x, point.y) + randomRange(random, 0.5, 1.4) * scale, point.y);
    mound.scale.set(randomRange(random, 8.5, 16.5) * scale, randomRange(random, 2.4, 6.4) * scale, randomRange(random, 5.0, 11.5) * scale);
    mound.rotation.set(randomRange(random, -0.12, 0.12), randomRange(random, 0, Math.PI), randomRange(random, -0.08, 0.08));
    mound.castShadow = false;
    mound.receiveShadow = true;
    ridge.add(mound);
  });

  return ridge;
}

function createMoonHorizonMountainRing(random: () => number, ridgeMaterial: THREE.Material, darkRockMaterial: THREE.Material) {
  const ring = new THREE.Group();
  ring.name = 'moon-irregular-horizon-mountain-ring';
  const ridgeMatrices: THREE.Matrix4[] = [];
  const darkMatrices: THREE.Matrix4[] = [];
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const euler = new THREE.Euler();

  [
    { count: 58, minRadius: 158, maxRadius: 226, minHeight: 3.8, maxHeight: 13.5, minSpread: 10, maxSpread: 25 },
    { count: 72, minRadius: 220, maxRadius: 318, minHeight: 5.5, maxHeight: 19.5, minSpread: 14, maxSpread: 34 },
    { count: 56, minRadius: 310, maxRadius: 410, minHeight: 8.0, maxHeight: 26.0, minSpread: 20, maxSpread: 48 },
  ].forEach((band, bandIndex) => {
    for (let index = 0; index < band.count; index += 1) {
      const angle = (index / band.count) * Math.PI * 2 + randomRange(random, -0.045, 0.045);
      const radius = randomRange(random, band.minRadius, band.maxRadius);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      position.set(x, getFloorSurfaceHeight('moon', x, z) + randomRange(random, 1.2, 5.2), z);
      scale.set(
        randomRange(random, band.minSpread, band.maxSpread),
        randomRange(random, band.minHeight, band.maxHeight),
        randomRange(random, band.minSpread * 0.72, band.maxSpread * 0.82),
      );
      euler.set(randomRange(random, -0.18, 0.18), -angle + randomRange(random, -0.42, 0.42), randomRange(random, -0.14, 0.14));
      quaternion.setFromEuler(euler);
      matrix.compose(position, quaternion, scale);
      ((index + bandIndex) % 4 === 0 ? darkMatrices : ridgeMatrices).push(matrix.clone());

      if (index % 3 === 0 && bandIndex < 2) {
        const foothillRadius = radius - randomRange(random, 10, 32);
        const foothillX = Math.cos(angle + randomRange(random, -0.07, 0.07)) * foothillRadius;
        const foothillZ = Math.sin(angle + randomRange(random, -0.07, 0.07)) * foothillRadius;
        position.set(foothillX, getFloorSurfaceHeight('moon', foothillX, foothillZ) + randomRange(random, 0.6, 2.4), foothillZ);
        scale.set(randomRange(random, 7, 21), randomRange(random, 1.8, 7.4), randomRange(random, 5, 16));
        euler.set(randomRange(random, -0.12, 0.12), -angle + randomRange(random, -0.48, 0.48), randomRange(random, -0.1, 0.1));
        quaternion.setFromEuler(euler);
        matrix.compose(position, quaternion, scale);
        ridgeMatrices.push(matrix.clone());
      }
    }
  });

  const ridgeMesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), ridgeMaterial, ridgeMatrices.length);
  ridgeMesh.name = 'moon-horizon-ridge-instanced';
  ridgeMesh.castShadow = false;
  ridgeMesh.receiveShadow = true;
  ridgeMatrices.forEach((item, index) => ridgeMesh.setMatrixAt(index, item));
  ridgeMesh.instanceMatrix.needsUpdate = true;
  ring.add(ridgeMesh);

  const darkMesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), darkRockMaterial, darkMatrices.length);
  darkMesh.name = 'moon-horizon-dark-rock-instanced';
  darkMesh.castShadow = false;
  darkMesh.receiveShadow = true;
  darkMatrices.forEach((item, index) => darkMesh.setMatrixAt(index, item));
  darkMesh.instanceMatrix.needsUpdate = true;
  ring.add(darkMesh);

  return ring;
}

function createMeadowOuterWildlands() {
  const wildlands = createOuterBoundaryTerrain({
    name: 'earth-outer-wildlands-beyond-field',
    location: 'meadow',
    seed: 5728,
    shelfColor: 0x8fcf64,
    hillColor: 0x79aa55,
    ridgeColor: 0x6f8f5b,
    darkRockColor: 0x4f6848,
    clusterName: 'earth-boundary-wooded-hill',
    ridgeName: 'earth-boundary-rocky-ridge',
    shelfYOffset: -0.11,
    shelfOpacity: 0.82,
    heightScale: 0.78,
    spreadScale: 1.14,
  });
  const treeMaterial = new THREE.MeshStandardMaterial({ color: 0x5f7d45, roughness: 0.88, metalness: 0 });
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x66513a, roughness: 0.92, metalness: 0 });
  const random = mulberry32(7749);
  const treeGroup = new THREE.Group();
  treeGroup.name = 'earth-boundary-distant-tree-line';

  for (let index = 0; index < 72; index += 1) {
    const angle = (index / 72) * Math.PI * 2 + randomRange(random, -0.035, 0.035);
    const radius = randomRange(random, 120, 176);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const scale = randomRange(random, 0.72, 1.55);
    const tree = new THREE.Group();
    tree.name = 'earth-boundary-distant-tree';

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 1.3 * scale, 6), trunkMaterial);
    trunk.position.y = 0.65 * scale;
    tree.add(trunk);

    const canopy = new THREE.Mesh(new THREE.DodecahedronGeometry(0.85 * scale, 0), treeMaterial);
    canopy.position.y = 1.46 * scale;
    canopy.scale.set(1.1, randomRange(random, 0.74, 1.16), 0.92);
    canopy.rotation.y = randomRange(random, 0, Math.PI);
    canopy.castShadow = false;
    canopy.receiveShadow = true;
    tree.add(canopy);

    tree.position.set(x, getFloorSurfaceHeight('meadow', x, z), z);
    tree.rotation.y = -angle + randomRange(random, -0.24, 0.24);
    treeGroup.add(tree);
  }

  wildlands.add(treeGroup);
  return wildlands;
}

function createGreekOuterHighlands() {
  const highlands = createOuterBoundaryTerrain({
    name: 'ancient-greece-outer-limestone-highlands',
    location: 'greece',
    seed: 8392,
    shelfColor: 0xcdb77d,
    hillColor: 0xbaab82,
    ridgeColor: 0xd7cfb5,
    darkRockColor: 0x92856c,
    clusterName: 'greece-boundary-limestone-hill',
    ridgeName: 'greece-boundary-distant-cliff',
    shelfYOffset: -0.12,
    shelfOpacity: 0.86,
    heightScale: 0.96,
    spreadScale: 1.04,
  });
  const cypressMaterial = new THREE.MeshStandardMaterial({ color: 0x435a39, roughness: 0.82, metalness: 0 });
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x67523d, roughness: 0.92, metalness: 0 });
  const random = mulberry32(1986);
  const cypressLine = new THREE.Group();
  cypressLine.name = 'ancient-greece-boundary-cypress-line';

  for (let index = 0; index < 38; index += 1) {
    const angle = (index / 38) * Math.PI * 2 + randomRange(random, -0.05, 0.05);
    const radius = randomRange(random, 116, 158);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const scale = randomRange(random, 1.0, 1.8);
    const cypress = new THREE.Group();
    cypress.name = 'ancient-greece-boundary-cypress';

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 1.15 * scale, 6), trunkMaterial);
    trunk.position.y = 0.58 * scale;
    cypress.add(trunk);

    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.52 * scale, 3.0 * scale, 10), cypressMaterial);
    crown.position.y = 2.02 * scale;
    crown.scale.x = randomRange(random, 0.75, 1.08);
    crown.scale.z = randomRange(random, 0.75, 1.08);
    crown.castShadow = false;
    crown.receiveShadow = true;
    cypress.add(crown);

    cypress.position.set(x, getFloorSurfaceHeight('greece', x, z), z);
    cypress.rotation.y = randomRange(random, 0, Math.PI * 2);
    cypressLine.add(cypress);
  }

  highlands.add(cypressLine);
  return highlands;
}

function createOuterBoundaryTerrain(config: {
  name: string;
  location: LocationId;
  seed: number;
  shelfColor: number;
  hillColor: number;
  ridgeColor: number;
  darkRockColor: number;
  clusterName: string;
  ridgeName: string;
  shelfYOffset: number;
  shelfOpacity: number;
  heightScale: number;
  spreadScale: number;
}) {
  const boundary = new THREE.Group();
  boundary.name = config.name;
  const random = mulberry32(config.seed);
  const hillMaterial = new THREE.MeshStandardMaterial({ color: config.hillColor, roughness: 0.98, metalness: 0 });
  const ridgeMaterial = new THREE.MeshStandardMaterial({ color: config.ridgeColor, roughness: 0.94, metalness: 0.01 });
  const darkRockMaterial = new THREE.MeshStandardMaterial({ color: config.darkRockColor, roughness: 0.98, metalness: 0 });

  const shelf = new THREE.Mesh(
    new THREE.CircleGeometry(430, 160),
    new THREE.MeshStandardMaterial({
      color: config.shelfColor,
      roughness: 0.99,
      metalness: 0,
      transparent: true,
      opacity: config.shelfOpacity,
    }),
  );
  shelf.name = `${config.name}-outer-ground-shelf`;
  shelf.rotation.x = -Math.PI / 2;
  shelf.position.y = config.shelfYOffset;
  shelf.receiveShadow = true;
  boundary.add(shelf);

  [
    { x: -124, z: -82, rotation: 0.42, scale: 1.02, count: 9 },
    { x: -128, z: 88, rotation: -0.58, scale: 1.12, count: 10 },
    { x: 118, z: 84, rotation: 0.72, scale: 0.98, count: 9 },
    { x: 124, z: -82, rotation: -0.4, scale: 1.16, count: 11 },
    { x: -16, z: 124, rotation: 0.05, scale: 1.08, count: 10 },
    { x: 44, z: -126, rotation: -0.16, scale: 1.0, count: 9 },
  ].forEach((cluster) => {
    boundary.add(createBoundaryTerrainCluster(
      config.location,
      config.clusterName,
      cluster.x,
      cluster.z,
      cluster.rotation,
      cluster.scale * config.spreadScale,
      cluster.count,
      config.heightScale,
      random,
      hillMaterial,
      ridgeMaterial,
      darkRockMaterial,
    ));
  });

  const ridgeSets = [
    {
      name: `${config.ridgeName}-south`,
      points: [
        new THREE.Vector2(-148, -116),
        new THREE.Vector2(-96, -132),
        new THREE.Vector2(-38, -124),
        new THREE.Vector2(22, -136),
        new THREE.Vector2(88, -126),
        new THREE.Vector2(146, -110),
      ],
    },
    {
      name: `${config.ridgeName}-north`,
      points: [
        new THREE.Vector2(-150, 114),
        new THREE.Vector2(-98, 132),
        new THREE.Vector2(-38, 124),
        new THREE.Vector2(26, 136),
        new THREE.Vector2(94, 128),
        new THREE.Vector2(150, 112),
      ],
    },
    {
      name: `${config.ridgeName}-east`,
      points: [
        new THREE.Vector2(130, -148),
        new THREE.Vector2(148, -92),
        new THREE.Vector2(136, -34),
        new THREE.Vector2(150, 36),
        new THREE.Vector2(134, 96),
        new THREE.Vector2(148, 148),
      ],
    },
    {
      name: `${config.ridgeName}-west`,
      points: [
        new THREE.Vector2(-136, -148),
        new THREE.Vector2(-150, -92),
        new THREE.Vector2(-136, -34),
        new THREE.Vector2(-152, 34),
        new THREE.Vector2(-134, 98),
        new THREE.Vector2(-148, 148),
      ],
    },
  ];

  ridgeSets.forEach((ridge) => {
    boundary.add(createBoundaryDistantRidge(config.location, ridge.name, ridge.points, config.heightScale, random, ridgeMaterial, darkRockMaterial));
  });
  boundary.add(createBoundaryHorizonRing(config.location, `${config.name}-far-horizon-ring`, config.heightScale, config.spreadScale, random, ridgeMaterial, darkRockMaterial));

  return boundary;
}

function createBoundaryTerrainCluster(
  location: LocationId,
  name: string,
  x: number,
  z: number,
  rotation: number,
  scale: number,
  count: number,
  heightScale: number,
  random: () => number,
  hillMaterial: THREE.Material,
  ridgeMaterial: THREE.Material,
  darkRockMaterial: THREE.Material,
) {
  const cluster = new THREE.Group();
  cluster.name = name;
  cluster.position.set(x, getFloorSurfaceHeight(location, x, z) - 0.03, z);
  cluster.rotation.y = rotation;

  const base = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), hillMaterial);
  base.name = `${name}-base`;
  base.position.y = 1.08 * scale * heightScale;
  base.scale.set(13.8 * scale, 2.2 * scale * heightScale, 8.8 * scale);
  base.rotation.set(randomRange(random, -0.05, 0.05), randomRange(random, 0, Math.PI), randomRange(random, -0.06, 0.06));
  base.castShadow = true;
  base.receiveShadow = true;
  cluster.add(base);

  for (let index = 0; index < count; index += 1) {
    const angle = randomRange(random, 0, Math.PI * 2);
    const distance = randomRange(random, 2.2, 11.8) * scale;
    const height = randomRange(random, 1.5, 6.8) * scale * heightScale;
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(randomRange(random, 0.75, 2.3) * scale, 0),
      index % 4 === 0 ? darkRockMaterial : ridgeMaterial,
    );
    rock.name = `${name}-rock`;
    rock.position.set(Math.cos(angle) * distance, height * 0.42, Math.sin(angle) * distance * 0.72);
    rock.scale.set(randomRange(random, 1.4, 3.6), randomRange(random, 0.7, 2.4), randomRange(random, 0.9, 2.9));
    rock.rotation.set(randomRange(random, 0, Math.PI), randomRange(random, 0, Math.PI), randomRange(random, 0, Math.PI));
    rock.castShadow = true;
    rock.receiveShadow = true;
    cluster.add(rock);
  }

  return cluster;
}

function createBoundaryDistantRidge(
  location: LocationId,
  name: string,
  points: THREE.Vector2[],
  heightScale: number,
  random: () => number,
  ridgeMaterial: THREE.Material,
  darkRockMaterial: THREE.Material,
) {
  const ridge = new THREE.Group();
  ridge.name = name;

  points.forEach((point, index) => {
    const mound = new THREE.Mesh(
      new THREE.DodecahedronGeometry(randomRange(random, 1.0, 2.0), 0),
      index % 3 === 0 ? darkRockMaterial : ridgeMaterial,
    );
    mound.name = `${name}-mound`;
    mound.position.set(point.x, getFloorSurfaceHeight(location, point.x, point.y) + randomRange(random, 0.45, 1.25) * heightScale, point.y);
    mound.scale.set(randomRange(random, 8.5, 17.0), randomRange(random, 2.1, 6.0) * heightScale, randomRange(random, 5.2, 12.0));
    mound.rotation.set(randomRange(random, -0.12, 0.12), randomRange(random, 0, Math.PI), randomRange(random, -0.08, 0.08));
    mound.castShadow = false;
    mound.receiveShadow = true;
    ridge.add(mound);
  });

  return ridge;
}

function createBoundaryHorizonRing(
  location: LocationId,
  name: string,
  heightScale: number,
  spreadScale: number,
  random: () => number,
  ridgeMaterial: THREE.Material,
  darkRockMaterial: THREE.Material,
) {
  const ring = new THREE.Group();
  ring.name = name;
  const ridgeMatrices: THREE.Matrix4[] = [];
  const darkMatrices: THREE.Matrix4[] = [];
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const euler = new THREE.Euler();

  [
    { count: 48, minRadius: 154, maxRadius: 220, minHeight: 2.8, maxHeight: 10.5, minSpread: 10, maxSpread: 24 },
    { count: 58, minRadius: 214, maxRadius: 312, minHeight: 4.2, maxHeight: 15.5, minSpread: 15, maxSpread: 34 },
    { count: 42, minRadius: 308, maxRadius: 414, minHeight: 6.0, maxHeight: 21.0, minSpread: 23, maxSpread: 50 },
  ].forEach((band, bandIndex) => {
    for (let index = 0; index < band.count; index += 1) {
      const angle = (index / band.count) * Math.PI * 2 + randomRange(random, -0.05, 0.05);
      const radius = randomRange(random, band.minRadius, band.maxRadius);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      position.set(x, getFloorSurfaceHeight(location, x, z) + randomRange(random, 0.9, 4.6) * heightScale, z);
      scale.set(
        randomRange(random, band.minSpread, band.maxSpread) * spreadScale,
        randomRange(random, band.minHeight, band.maxHeight) * heightScale,
        randomRange(random, band.minSpread * 0.72, band.maxSpread * 0.84) * spreadScale,
      );
      euler.set(randomRange(random, -0.16, 0.16), -angle + randomRange(random, -0.42, 0.42), randomRange(random, -0.12, 0.12));
      quaternion.setFromEuler(euler);
      matrix.compose(position, quaternion, scale);
      ((index + bandIndex) % 4 === 0 ? darkMatrices : ridgeMatrices).push(matrix.clone());
    }
  });

  const ridgeMesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), ridgeMaterial, ridgeMatrices.length);
  ridgeMesh.name = `${name}-ridge-instanced`;
  ridgeMesh.castShadow = false;
  ridgeMesh.receiveShadow = true;
  ridgeMatrices.forEach((item, index) => ridgeMesh.setMatrixAt(index, item));
  ridgeMesh.instanceMatrix.needsUpdate = true;
  ring.add(ridgeMesh);

  const darkMesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), darkRockMaterial, darkMatrices.length);
  darkMesh.name = `${name}-dark-rock-instanced`;
  darkMesh.castShadow = false;
  darkMesh.receiveShadow = true;
  darkMatrices.forEach((item, index) => darkMesh.setMatrixAt(index, item));
  darkMesh.instanceMatrix.needsUpdate = true;
  ring.add(darkMesh);

  return ring;
}

function createMoonPathNetwork() {
  const network = new THREE.Group();
  network.name = 'moon-regolith-path-network';
  const mainPaths: Array<{ points: THREE.Vector2[]; width: number; opacity?: number }> = [
    {
      points: [
        new THREE.Vector2(-21, -10),
        new THREE.Vector2(-7, -2),
        new THREE.Vector2(0, 18),
        new THREE.Vector2(1, 39),
        new THREE.Vector2(3, 58),
      ],
      width: 5.2,
    },
    {
      points: [
        new THREE.Vector2(-20, 41),
        new THREE.Vector2(-8, 43),
        new THREE.Vector2(4, 43),
        new THREE.Vector2(18, 42),
        new THREE.Vector2(32, 30),
        new THREE.Vector2(31, -8),
        new THREE.Vector2(30, -47),
      ],
      width: 4.8,
    },
    {
      points: [
        new THREE.Vector2(-3, 42),
        new THREE.Vector2(-20, 31),
        new THREE.Vector2(-36, 24),
        new THREE.Vector2(-46, 13),
      ],
      width: 3.4,
      opacity: 0.72,
    },
    {
      points: [
        new THREE.Vector2(7, 51),
        new THREE.Vector2(19, 59),
        new THREE.Vector2(34, 55),
        new THREE.Vector2(48, 45),
      ],
      width: 3.2,
      opacity: 0.68,
    },
    {
      points: [
        new THREE.Vector2(-12, 41),
        new THREE.Vector2(-22, 22),
        new THREE.Vector2(-34, 2),
        new THREE.Vector2(-45, -8),
        new THREE.Vector2(-45, 1),
      ],
      width: 3.6,
      opacity: 0.72,
    },
  ];

  mainPaths.forEach(({ points, width, opacity }) => {
    network.add(createPathRibbon(points, width, {
      color: 0xd4d1c7,
      opacity: opacity ?? 0.82,
      elevation: 0.052,
      roughness: 1,
    }));
  });

  [
    [1, 43, 9.2, 5.8, 0.02],
    [30, -47, 11.5, 7.2, 0],
    [-7, -4, 8.2, 5.4, -0.16],
  ].forEach(([x, z, width, depth, rotation]) => {
    network.add(createMoonLandingApron(x, z, width, depth, rotation));
  });

  [
    [-17, 39], [-10, 42], [-3, 43], [4, 43], [11, 43], [18, 41],
    [1, 32], [0, 23], [-3, 13], [-7, 3], [22, 25], [28, 6], [30, -15], [30, -34],
  ].forEach(([x, z]) => {
    network.add(createMoonPathLight(x, z));
  });

  return network;
}

function createMoonLandingApron(x: number, z: number, width: number, depth: number, rotation: number) {
  const apron = new THREE.Group();
  apron.name = 'moon-pressed-regolith-apron';
  const material = new THREE.MeshStandardMaterial({
    color: 0xc5c4bd,
    roughness: 1,
    metalness: 0,
    transparent: true,
    opacity: 0.72,
  });
  const outlineMaterial = new THREE.MeshBasicMaterial({ color: 0x68f3ff, transparent: true, opacity: 0.38 });
  const slab = new THREE.Mesh(new THREE.BoxGeometry(width, 0.035, depth), material);
  slab.position.y = 0.038;
  slab.receiveShadow = true;
  apron.add(slab);

  const stripeCount = Math.max(3, Math.floor(width / 2.2));
  for (let index = 0; index < stripeCount; index += 1) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.014, depth * 0.82), outlineMaterial);
    stripe.position.set((index - (stripeCount - 1) / 2) * 2.15, 0.066, 0);
    apron.add(stripe);
  }

  apron.position.set(x, 0, z);
  apron.rotation.y = rotation;
  return apron;
}

function createMoonPathLight(x: number, z: number) {
  const light = new THREE.Group();
  light.name = 'moon-path-light';
  const postMaterial = new THREE.MeshStandardMaterial({ color: 0xaeb5b6, metalness: 0.42, roughness: 0.35 });
  const glowMaterial = new THREE.MeshBasicMaterial({ color: 0x68f3ff, transparent: true, opacity: 0.86 });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.055, 0.62, 8), postMaterial);
  post.position.y = 0.31;
  post.castShadow = true;
  light.add(post);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 8), glowMaterial);
  cap.position.y = 0.68;
  light.add(cap);
  const point = new THREE.PointLight(0x68f3ff, 0.28, 3.8);
  point.position.y = 0.7;
  light.add(point);
  light.position.set(x, 0, z);
  return light;
}

function createMoonStarfield() {
  const stars = new THREE.Group();
  stars.name = 'moon-starfield';
  const random = mulberry32(8811);
  const starMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.82,
    fog: false,
  });

  const starGeometry = new THREE.SphereGeometry(1, 4, 3);
  const starMesh = new THREE.InstancedMesh(starGeometry, starMaterial, 180);
  starMesh.name = 'moon-starfield-instanced-stars';
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  for (let index = 0; index < 180; index += 1) {
    const angle = randomRange(random, 0, Math.PI * 2);
    const radius = randomRange(random, 58, 96);
    const size = randomRange(random, 0.025, 0.08);
    position.set(Math.cos(angle) * radius, randomRange(random, 18, 58), Math.sin(angle) * radius);
    scale.set(size, size, size);
    matrix.compose(position, quaternion, scale);
    starMesh.setMatrixAt(index, matrix);
  }
  starMesh.instanceMatrix.needsUpdate = true;
  stars.add(starMesh);

  return stars;
}

function createMoonPlanet() {
  const planetMaterial = new THREE.SpriteMaterial({
    map: makeEarthSpriteTexture(),
    transparent: true,
    opacity: 0.96,
    fog: false,
    depthTest: false,
    depthWrite: false,
  });
  const planet = new THREE.Sprite(planetMaterial);
  planet.name = 'low-horizon-earth';
  planet.position.set(-260, 82, -330);
  planet.scale.set(122, 122, 1);
  planet.renderOrder = 60;
  moonEarthObject = planet;
  return planet;
}

function createMoonSun() {
  const sunMaterial = new THREE.SpriteMaterial({
    map: makeSunSpriteTexture(),
    transparent: true,
    opacity: 0.92,
    fog: false,
    depthTest: false,
    depthWrite: false,
  });
  const sun = new THREE.Sprite(sunMaterial);
  sun.name = 'low-horizon-sun';
  sun.position.set(310, 96, -260);
  sun.scale.set(96, 96, 1);
  sun.renderOrder = 58;
  return sun;
}

function makeSunSpriteTexture() {
  const textureCanvas = document.createElement('canvas');
  textureCanvas.width = 256;
  textureCanvas.height = 256;
  const context = textureCanvas.getContext('2d');
  if (!context) {
    return new THREE.CanvasTexture(textureCanvas);
  }

  const center = 128;
  const random = mulberry32(1517);
  const outerGlow = context.createRadialGradient(center, center, 12, center, center, 126);
  outerGlow.addColorStop(0, 'rgba(255, 251, 210, 1)');
  outerGlow.addColorStop(0.18, 'rgba(255, 226, 118, 0.92)');
  outerGlow.addColorStop(0.48, 'rgba(255, 169, 54, 0.36)');
  outerGlow.addColorStop(1, 'rgba(255, 132, 26, 0)');
  context.fillStyle = outerGlow;
  context.fillRect(0, 0, 256, 256);

  context.save();
  context.translate(center, center);
  for (let index = 0; index < 28; index += 1) {
    const angle = (index / 28) * Math.PI * 2;
    const inner = randomRange(random, 44, 54);
    const outer = randomRange(random, 70, 112);
    context.strokeStyle = index % 2 === 0 ? 'rgba(255, 238, 142, 0.18)' : 'rgba(255, 180, 68, 0.14)';
    context.lineWidth = randomRange(random, 1.4, 4.2);
    context.beginPath();
    context.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
    context.quadraticCurveTo(
      Math.cos(angle + 0.08) * ((inner + outer) * 0.5),
      Math.sin(angle + 0.08) * ((inner + outer) * 0.5),
      Math.cos(angle + randomRange(random, -0.06, 0.06)) * outer,
      Math.sin(angle + randomRange(random, -0.06, 0.06)) * outer,
    );
    context.stroke();
  }
  context.restore();

  const core = context.createRadialGradient(106, 98, 6, center, center, 48);
  core.addColorStop(0, '#fff8c7');
  core.addColorStop(0.42, '#ffe07a');
  core.addColorStop(0.78, '#ffb13f');
  core.addColorStop(1, '#e87826');
  context.fillStyle = core;
  context.beginPath();
  context.arc(center, center, 48, 0, Math.PI * 2);
  context.fill();

  context.save();
  context.beginPath();
  context.arc(center, center, 48, 0, Math.PI * 2);
  context.clip();
  for (let index = 0; index < 42; index += 1) {
    const angle = randomRange(random, 0, Math.PI * 2);
    const distance = Math.sqrt(random()) * 42;
    context.fillStyle = index % 3 === 0 ? 'rgba(255, 244, 164, 0.32)' : 'rgba(255, 145, 36, 0.16)';
    context.beginPath();
    context.ellipse(
      center + Math.cos(angle) * distance,
      center + Math.sin(angle) * distance,
      randomRange(random, 2.2, 7.5),
      randomRange(random, 0.9, 3.2),
      randomRange(random, 0, Math.PI),
      0,
      Math.PI * 2,
    );
    context.fill();
  }
  context.restore();

  context.strokeStyle = 'rgba(255, 250, 205, 0.46)';
  context.lineWidth = 2.2;
  context.beginPath();
  context.arc(center, center, 48.5, 0, Math.PI * 2);
  context.stroke();

  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeEarthSpriteTexture() {
  const textureCanvas = document.createElement('canvas');
  textureCanvas.width = 256;
  textureCanvas.height = 256;
  const context = textureCanvas.getContext('2d');
  if (!context) {
    return new THREE.CanvasTexture(textureCanvas);
  }

  const center = 128;
  const radius = 82;
  const glow = context.createRadialGradient(center, center, radius * 0.58, center, center, radius * 1.36);
  glow.addColorStop(0, 'rgba(122, 196, 255, 0.42)');
  glow.addColorStop(0.66, 'rgba(93, 170, 255, 0.22)');
  glow.addColorStop(1, 'rgba(95, 170, 255, 0)');
  context.fillStyle = glow;
  context.beginPath();
  context.arc(center, center, radius * 1.35, 0, Math.PI * 2);
  context.fill();

  const ocean = context.createRadialGradient(92, 78, 12, center, center, radius);
  ocean.addColorStop(0, '#b9e9ff');
  ocean.addColorStop(0.36, '#5caeff');
  ocean.addColorStop(0.78, '#2667bb');
  ocean.addColorStop(1, '#123a82');
  context.fillStyle = ocean;
  context.beginPath();
  context.arc(center, center, radius, 0, Math.PI * 2);
  context.fill();
  context.save();
  context.beginPath();
  context.arc(center, center, radius, 0, Math.PI * 2);
  context.clip();

  context.fillStyle = '#76aa61';
  [
    [78, 91, 33, 24, -0.34],
    [112, 78, 22, 13, 0.42],
    [151, 89, 43, 24, 0.22],
    [111, 147, 34, 19, 0.74],
    [168, 144, 28, 14, -0.2],
  ].forEach(([x, y, width, height, rotation]) => {
    context.save();
    context.translate(x, y);
    context.rotate(rotation);
    context.beginPath();
    context.ellipse(0, 0, width, height, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = 'rgba(214, 196, 116, 0.2)';
    context.beginPath();
    context.ellipse(width * -0.18, height * 0.1, width * 0.42, height * 0.34, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#76aa61';
    context.restore();
  });

  context.strokeStyle = 'rgba(255, 255, 255, 0.64)';
  context.lineWidth = 4.2;
  context.lineCap = 'round';
  [
    [58, 70, 150, 58, 88],
    [73, 123, 190, 106, 118],
    [49, 165, 161, 176, 146],
    [120, 48, 196, 70, 100],
  ].forEach(([x1, y1, x2, y2]) => {
    context.beginPath();
    context.moveTo(x1, y1);
    context.quadraticCurveTo((x1 + x2) / 2, y2 - 28, x2, y2);
    context.stroke();
  });

  context.strokeStyle = 'rgba(180, 228, 255, 0.58)';
  context.lineWidth = 3.8;
  context.beginPath();
  context.arc(center, center, radius - 1, -Math.PI * 0.82, Math.PI * 0.68);
  context.stroke();

  const shade = context.createLinearGradient(52, 44, 202, 214);
  shade.addColorStop(0, 'rgba(255, 255, 255, 0.2)');
  shade.addColorStop(0.48, 'rgba(0, 0, 0, 0)');
  shade.addColorStop(1, 'rgba(0, 0, 0, 0.42)');
  context.fillStyle = shade;
  context.fillRect(0, 0, 256, 256);
  context.restore();

  context.strokeStyle = 'rgba(183, 226, 255, 0.78)';
  context.lineWidth = 2.5;
  context.beginPath();
  context.arc(center, center, radius + 0.8, 0, Math.PI * 2);
  context.stroke();

  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createTerrainRavine(config: {
  name: string;
  points: THREE.Vector2[];
  width: number;
  floorColor: number;
  rockColor: number;
  accentColor: number;
  seed: number;
}) {
  const ravine = new THREE.Group();
  ravine.name = config.name;
  const random = mulberry32(config.seed);
  const floorMaterial = new THREE.MeshStandardMaterial({
    color: config.floorColor,
    metalness: 0,
    roughness: 0.96,
  });
  const rockMaterial = new THREE.MeshStandardMaterial({
    color: config.rockColor,
    metalness: 0.03,
    roughness: 0.92,
  });
  const accentMaterial = new THREE.MeshStandardMaterial({
    color: config.accentColor,
    metalness: 0.02,
    roughness: 0.96,
  });

  const floor = new THREE.Mesh(createRavineStripGeometry(config.points, config.width), floorMaterial);
  floor.position.y = 0.035;
  floor.receiveShadow = true;
  ravine.add(floor);

  for (let index = 0; index < config.points.length; index += 1) {
    const point = config.points[index];
    const previous = config.points[Math.max(0, index - 1)];
    const next = config.points[Math.min(config.points.length - 1, index + 1)];
    const tangent = next.clone().sub(previous).normalize();
    const normal = new THREE.Vector2(-tangent.y, tangent.x);

    [-1, 1].forEach((side) => {
      const sidePoint = point.clone().addScaledVector(normal, side * (config.width * 0.58 + randomRange(random, 0.4, 1.5)));
      const cliff = new THREE.Group();
      const rockCount = 4 + Math.floor(random() * 3);

      for (let rockIndex = 0; rockIndex < rockCount; rockIndex += 1) {
        const size = randomRange(random, 0.7, 1.9);
        const rock = new THREE.Mesh(
          new THREE.DodecahedronGeometry(size, 0),
          rockIndex % 3 === 0 ? accentMaterial : rockMaterial,
        );
        rock.position.set(
          randomRange(random, -1.4, 1.4),
          randomRange(random, 0.22, 1.35),
          randomRange(random, -1.1, 1.1),
        );
        rock.scale.set(randomRange(random, 1.0, 2.8), randomRange(random, 0.45, 1.45), randomRange(random, 0.8, 2.2));
        rock.rotation.set(randomRange(random, 0, Math.PI), randomRange(random, 0, Math.PI), randomRange(random, 0, Math.PI));
        rock.castShadow = true;
        rock.receiveShadow = true;
        cliff.add(rock);
      }

      cliff.position.set(sidePoint.x, 0, sidePoint.y);
      cliff.rotation.y = Math.atan2(tangent.x, tangent.y) + randomRange(random, -0.32, 0.32);
      ravine.add(cliff);
      addWorldCollider(sidePoint.x, sidePoint.y, config.width * 0.22 + 1.25, `${config.name}-cliff`);
    });
  }

  return ravine;
}

function createRavineStripGeometry(points: THREE.Vector2[], width: number) {
  const vertices: number[] = [];
  const indices: number[] = [];

  points.forEach((point, index) => {
    const previous = points[Math.max(0, index - 1)];
    const next = points[Math.min(points.length - 1, index + 1)];
    const tangent = next.clone().sub(previous).normalize();
    const normal = new THREE.Vector2(-tangent.y, tangent.x);
    const left = point.clone().addScaledVector(normal, width * 0.5);
    const right = point.clone().addScaledVector(normal, -width * 0.5);
    vertices.push(left.x, 0, left.y, right.x, 0, right.y);

    if (index < points.length - 1) {
      const base = index * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createMoonExplorationBlock() {
  const block = new THREE.Group();
  block.name = 'moon-exploration-block';
  block.add(createLaunchPad(-10, -6, 1.75, 'survey-pad-a'));
  block.add(createLaunchPad(-3, -8, 1.62, 'survey-pad-b'));
  block.add(createLaunchPad(-7, 1, 1.55, 'survey-pad-c'));
  block.add(createBeaconMast(-13.2, -2.2, 1.0));
  block.add(createBeaconMast(-1.2, -3.7, 0.82));
  return block;
}

function createMoonBaseBlock() {
  const block = new THREE.Group();
  block.name = 'moon-residential-base-block';

  const habitats: Array<[number, number, number, number]> = [
    [-14, 39, 1.86, 0.12],
    [0, 42, 1.72, -0.18],
    [14, 39, 1.8, 0.28],
    [-8, 56, 1.62, -0.46],
    [8, 58, 1.54, 0.36],
    [22, 51, 1.44, -0.22],
    [-23, 50, 1.36, 0.42],
    [25, 37, 1.34, -0.52],
    [0, 70, 1.28, 0.08],
  ];

  block.add(createMoonResidentialWalkways());

  habitats.forEach(([x, z, scale, rotation]) => {
    block.add(createMoonHabitat(x, z, scale, rotation + Math.PI));
  });

  const centralHub = new THREE.Vector2(1.5, 49.2);
  const connectorPairs: Array<[THREE.Vector2, THREE.Vector2, number, number, number]> = [
    [new THREE.Vector2(-14, 39), centralHub, 1.78, 4.4, 4.4],
    [new THREE.Vector2(0, 42), centralHub, 1.82, 4.2, 4.4],
    [new THREE.Vector2(14, 39), centralHub, 1.78, 4.3, 4.4],
    [new THREE.Vector2(-8, 56), centralHub, 1.68, 4.0, 4.3],
    [new THREE.Vector2(8, 58), centralHub, 1.68, 3.9, 4.3],
    [new THREE.Vector2(-23, 50), new THREE.Vector2(-8, 56), 1.46, 3.7, 3.9],
    [new THREE.Vector2(22, 51), new THREE.Vector2(8, 58), 1.46, 3.8, 3.9],
    [new THREE.Vector2(25, 37), new THREE.Vector2(14, 39), 1.42, 3.6, 4.0],
    [new THREE.Vector2(0, 70), new THREE.Vector2(8, 58), 1.36, 3.5, 3.9],
  ];

  connectorPairs.forEach(([from, to, width, fromDock, toDock]) => {
    block.add(createHabitatConnectorBetween(from, to, width, fromDock, toDock));
  });

  block.add(createMoonCommonsModule(1.5, 49.2, 0.08, 1.25));
  block.add(createMoonHydroponicsModule(-17.5, 55.2, -0.44, 1.05));
  block.add(createMoonHydroponicsModule(18.5, 58.4, 0.5, 0.92));
  block.add(createMoonOxygenTower(-23.5, 40.8, 1.18));
  block.add(createMoonOxygenTower(24.5, 45.6, 1.02));
  block.add(createSolarPanelField(50, 67, -0.18, centralHub));
  block.add(createBeaconMast(-24.8, 37.4, 1.12));
  block.add(createBeaconMast(24.4, 54.2, 0.98));
  return block;
}

function createMoonCityDome(x: number, z: number, scale: number) {
  const dome = new THREE.Group();
  dome.name = 'moon-future-city-glass-dome';
  const radius = MOON_CITY_DOME_RADIUS * scale;
  const foundationMaterial = new THREE.MeshStandardMaterial({ color: 0x7e888c, metalness: 0.5, roughness: 0.34 });
  const darkMetalMaterial = new THREE.MeshStandardMaterial({ color: 0x283036, metalness: 0.46, roughness: 0.42 });
  const glassMaterial = new THREE.MeshStandardMaterial({
    color: 0x9fe9ff,
    metalness: 0.02,
    roughness: 0.04,
    transparent: true,
    opacity: 0.24,
    emissive: 0x1f7da0,
    emissiveIntensity: 0.18,
    side: THREE.DoubleSide,
  });
  const glowMaterial = new THREE.MeshBasicMaterial({ color: 0x8fefff, transparent: true, opacity: 0.4, depthWrite: false });
  const doorMaterial = new THREE.MeshStandardMaterial({ color: 0xdce5e3, metalness: 0.36, roughness: 0.34 });
  const warningMaterial = new THREE.MeshBasicMaterial({ color: 0xffcf5a, transparent: true, opacity: 0.78 });
  const entranceAngles = [Math.PI / 2, 0];

  const foundation = new THREE.Mesh(new THREE.CylinderGeometry(radius + 3.2, radius + 4.2, 0.58 * scale, 128), foundationMaterial);
  foundation.position.y = 0.29 * scale;
  foundation.castShadow = true;
  foundation.receiveShadow = true;
  dome.add(foundation);
  addFlatClimbableSurface(x, z, radius + 4.2, 0.78 * scale, 'future-city-dome-foundation');

  const innerFloor = new THREE.Mesh(new THREE.CylinderGeometry(radius - 1.8, radius - 0.8, 0.12 * scale, 128), new THREE.MeshStandardMaterial({
    color: 0xbfc4c0,
    metalness: 0.18,
    roughness: 0.62,
    transparent: true,
    opacity: 0.72,
  }));
  innerFloor.position.y = 0.66 * scale;
  innerFloor.receiveShadow = true;
  dome.add(innerFloor);

  const glassDome = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 96, 42, 0, Math.PI * 2, 0, Math.PI / 2),
    glassMaterial,
  );
  glassDome.position.y = 0.68 * scale;
  glassDome.castShadow = true;
  glassDome.receiveShadow = true;
  dome.add(glassDome);

  const lowerRing = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.32 * scale, 12, 144), darkMetalMaterial);
  lowerRing.position.y = 0.78 * scale;
  lowerRing.rotation.x = Math.PI / 2;
  lowerRing.castShadow = true;
  dome.add(lowerRing);

  const equatorGlow = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.995, 0.08 * scale, 8, 144), glowMaterial);
  equatorGlow.position.y = 0.86 * scale;
  equatorGlow.rotation.x = Math.PI / 2;
  dome.add(equatorGlow);

  const createAirlock = (angle: number, name: string) => {
    const tunnelLength = 14 * scale;
    const tunnelWidth = 6.2 * scale;
    const tunnelHeight = 4.2 * scale;
    const ux = Math.cos(angle);
    const uz = Math.sin(angle);
    const centerX = ux * (radius + tunnelLength * 0.5 - 0.6 * scale);
    const centerZ = uz * (radius + tunnelLength * 0.5 - 0.6 * scale);
    const tunnelRotation = Math.atan2(-uz, ux);
    const tunnel = new THREE.Group();
    tunnel.name = name;
    tunnel.position.set(centerX, 0, centerZ);
    tunnel.rotation.y = tunnelRotation;

    const floor = new THREE.Mesh(new THREE.BoxGeometry(tunnelLength + 1.2 * scale, 0.18 * scale, tunnelWidth + 0.58 * scale), foundationMaterial);
    floor.position.y = 0.76 * scale;
    floor.castShadow = true;
    floor.receiveShadow = true;
    tunnel.add(floor);

    const body = new THREE.Mesh(new THREE.BoxGeometry(tunnelLength, tunnelHeight, tunnelWidth), glassMaterial);
    body.position.y = 1.72 * scale;
    body.castShadow = true;
    body.receiveShadow = true;
    tunnel.add(body);

    const glassRoof = new THREE.Mesh(new THREE.BoxGeometry(tunnelLength * 0.96, 0.22 * scale, tunnelWidth + 0.26 * scale), glassMaterial);
    glassRoof.position.y = 3.88 * scale;
    glassRoof.castShadow = true;
    tunnel.add(glassRoof);

    [-0.35, 0.35].forEach((offsetZ) => {
      const roofRail = new THREE.Mesh(new THREE.BoxGeometry(tunnelLength * 0.98, 0.08 * scale, 0.08 * scale), foundationMaterial);
      roofRail.position.set(0, 4.04 * scale, offsetZ * tunnelWidth);
      roofRail.castShadow = true;
      tunnel.add(roofRail);
    });

    const doors: THREE.Mesh[] = [];
    const lampMaterials: THREE.MeshBasicMaterial[] = [];
    const statusLights: THREE.PointLight[] = [];
    [-1, 1].forEach((side, doorIndex) => {
      const doorX = side > 0 ? tunnelLength * 0.5 - 0.14 * scale : -tunnelLength * 0.5 + 0.9 * scale;
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.34 * scale, 3.2 * scale, tunnelWidth * 0.98), doorMaterial);
      door.position.set(doorX, 2.36 * scale, 0);
      door.castShadow = true;
      tunnel.add(door);
      doors.push(door);

      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.36 * scale, 0.12 * scale, tunnelWidth * 0.82), warningMaterial);
      stripe.position.set(door.position.x, 3.15 * scale, 0);
      tunnel.add(stripe);

      const lampMaterial = new THREE.MeshBasicMaterial({ color: 0xff4f62 });
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.18 * scale, 14, 10), lampMaterial);
      lamp.position.set(door.position.x, 3.72 * scale, -tunnelWidth * 0.42);
      tunnel.add(lamp);
      lampMaterials.push(lampMaterial);

      const statusLight = new THREE.PointLight(0xff4f62, 0.75, 5);
      statusLight.position.set(door.position.x, 3.7 * scale, tunnelWidth * 0.38);
      tunnel.add(statusLight);
      statusLights.push(statusLight);
    });

    const worldCenter = rotatedBoxLocalToWorld(centerX, centerZ, x, z, 0);
    addBoxClimbableSurface(worldCenter.x, worldCenter.z, tunnelLength + 1.2 * scale, tunnelWidth + 0.58 * scale, 0.86 * scale, `${name}-floor`, tunnelRotation);
    [-1, 1].forEach((side) => {
      const sideWall = rotatedBoxLocalToWorld(0, side * (tunnelWidth * 0.5 + 0.12 * scale), centerX, centerZ, tunnelRotation);
      addWorldBoxCollider(x + sideWall.x, z + sideWall.z, tunnelLength, 0.42 * scale, `${name}-glass-side-wall`, tunnelRotation);
    });
    const outerDoorWorld = new THREE.Vector3(x + ux * (radius + tunnelLength + 0.1 * scale), 0, z + uz * (radius + tunnelLength + 0.1 * scale));
    const innerDoorWorld = new THREE.Vector3(x + ux * (radius + 1.4 * scale), 0, z + uz * (radius + 1.4 * scale));
    const chamberWorld = new THREE.Vector3(x + ux * (radius + tunnelLength * 0.5), 0, z + uz * (radius + tunnelLength * 0.5));
    moonAirlocks.push({
      outerDoor: doors[1],
      innerDoor: doors[0],
      outerBaseZ: doors[1].position.z,
      innerBaseZ: doors[0].position.z,
      worldOuter: outerDoorWorld,
      worldInner: innerDoorWorld,
      worldChamber: chamberWorld,
      openOffset: tunnelWidth * 1.04,
      outerLampMaterial: lampMaterials[1],
      innerLampMaterial: lampMaterials[0],
      outerLight: statusLights[1],
      innerLight: statusLights[0],
    });
    dome.add(tunnel);
  };

  createAirlock(entranceAngles[0], 'future-city-north-airlock');
  createAirlock(entranceAngles[1], 'future-city-east-airlock');
  addMoonDomeBarrier({
    x,
    z,
    radius,
    thickness: 2.2 * scale,
    entrances: entranceAngles.map((angle) => ({
      angle,
      halfAngle: Math.max(0.08, (6.2 * scale) / radius),
    })),
  });

  const interiorLight = new THREE.PointLight(0xb8f7ff, 2.15, radius * 2.3);
  interiorLight.position.set(0, 18 * scale, 0);
  dome.add(interiorLight);

  dome.position.set(x, 0, z);
  return dome;
}

function createMoonResidentialWalkways() {
  const walkways = new THREE.Group();
  walkways.name = 'moon-residential-foundation-walkways';

  const paths: THREE.Vector2[][] = [
    [new THREE.Vector2(-14, 39), new THREE.Vector2(0, 42), new THREE.Vector2(14, 39)],
    [new THREE.Vector2(-14, 39), new THREE.Vector2(-8, 56), new THREE.Vector2(0, 42)],
    [new THREE.Vector2(0, 42), new THREE.Vector2(8, 58), new THREE.Vector2(14, 39)],
    [new THREE.Vector2(-23, 50), new THREE.Vector2(-14, 39)],
    [new THREE.Vector2(14, 39), new THREE.Vector2(25, 37)],
    [new THREE.Vector2(-23, 50), new THREE.Vector2(-8, 56), new THREE.Vector2(0, 70), new THREE.Vector2(8, 58), new THREE.Vector2(22, 51)],
    [new THREE.Vector2(22, 51), new THREE.Vector2(25, 37)],
  ];

  paths.forEach((points, index) => {
    const path = createPathRibbon(points, index === 5 ? 2.45 : 2.05, {
      color: 0xdedbd2,
      opacity: 0.86,
      elevation: 0.082,
      roughness: 0.96,
    });
    path.name = 'moon-residential-walkway';
    walkways.add(path);
  });

  return walkways;
}

function createMoonHabitat(x: number, z: number, scale: number, rotation: number) {
  const habitat = new THREE.Group();
  habitat.name = 'moon-residential-habitat';
  const hullMaterial = new THREE.MeshStandardMaterial({ color: 0xe5e8e6, metalness: 0.32, roughness: 0.38 });
  const foundationMaterial = new THREE.MeshStandardMaterial({ color: 0xbfc3bd, metalness: 0.18, roughness: 0.64 });
  const darkTrimMaterial = new THREE.MeshStandardMaterial({ color: 0x4d585d, metalness: 0.26, roughness: 0.48 });
  const redMaterial = new THREE.MeshStandardMaterial({ color: 0xc84444, metalness: 0.18, roughness: 0.42 });
  const glassMaterial = new THREE.MeshStandardMaterial({
    color: 0x9fe3ff,
    metalness: 0.12,
    roughness: 0.1,
    emissive: 0x2a7fa4,
    emissiveIntensity: 0.42,
  });

  const foundation = new THREE.Mesh(new THREE.CylinderGeometry(3.15, 3.42, 0.32, 64), foundationMaterial);
  foundation.position.y = 0.16;
  foundation.castShadow = true;
  foundation.receiveShadow = true;
  habitat.add(foundation);

  const foundationRing = new THREE.Mesh(new THREE.TorusGeometry(3.18, 0.065, 10, 72), darkTrimMaterial);
  foundationRing.position.y = 0.36;
  foundationRing.rotation.x = Math.PI / 2;
  habitat.add(foundationRing);

  const base = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.28, 1.06, 48), hullMaterial);
  base.position.y = 0.86;
  base.castShadow = true;
  base.receiveShadow = true;
  habitat.add(base);

  const dome = new THREE.Mesh(new THREE.SphereGeometry(2.04, 48, 22, 0, Math.PI * 2, 0, Math.PI / 2), hullMaterial);
  dome.position.y = 1.38;
  dome.scale.set(1, 1.08, 1);
  dome.castShadow = true;
  dome.receiveShadow = true;
  habitat.add(dome);

  const redBand = new THREE.Mesh(new THREE.TorusGeometry(2.08, 0.07, 8, 72), redMaterial);
  redBand.position.y = 1.45;
  redBand.rotation.x = Math.PI / 2;
  habitat.add(redBand);

  [-0.78, 0, 0.78].forEach((px) => {
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.42, 0.1), glassMaterial);
    glass.position.set(px, 1.48, 1.92);
    habitat.add(glass);
  });

  const warmLight = new THREE.PointLight(0xffdf9a, 1.25, 8.5);
  warmLight.position.set(0, 1.5, 0.7);
  habitat.add(warmLight);

  const hatchMaterial = new THREE.MeshStandardMaterial({ color: 0x46515a, metalness: 0.24, roughness: 0.48 });
  const hatch = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.1, 0.14), hatchMaterial);
  hatch.position.set(0, 0.98, 2.28);
  habitat.add(hatch);

  [-0.9, 0.9].forEach((px) => {
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.035, 1.18, 6), hullMaterial);
    antenna.position.set(px * 1.35, 3.0, -0.58);
    antenna.rotation.z = px > 0 ? -0.2 : 0.2;
    habitat.add(antenna);
  });

  habitat.position.set(x, 0, z);
  habitat.rotation.y = rotation;
  habitat.scale.setScalar(scale);
  addFlatClimbableSurface(x, z, 3.45 * scale, 0.32 * scale, 'moon-habitat-foundation');
  addWorldCollider(x, z, 2.7 * scale, 'moon-residential-habitat');
  return habitat;
}

function createMoonCommonsModule(x: number, z: number, rotation: number, scale: number) {
  const commons = new THREE.Group();
  commons.name = 'moon-commons-module';
  const hullMaterial = new THREE.MeshStandardMaterial({ color: 0xd8dddb, metalness: 0.34, roughness: 0.36 });
  const glassMaterial = new THREE.MeshStandardMaterial({
    color: 0xb0ecff,
    metalness: 0.08,
    roughness: 0.08,
    emissive: 0x267295,
    emissiveIntensity: 0.34,
  });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.28, 0.72, 56), hullMaterial);
  base.position.y = 0.36;
  base.castShadow = true;
  base.receiveShadow = true;
  commons.add(base);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3.02, 48, 18, 0, Math.PI * 2, 0, Math.PI / 2), glassMaterial);
  dome.position.y = 0.72;
  dome.scale.set(1, 0.58, 1);
  dome.castShadow = true;
  commons.add(dome);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.05, 0.075, 10, 80), hullMaterial);
  ring.position.y = 0.78;
  ring.rotation.x = Math.PI / 2;
  commons.add(ring);
  commons.add(new THREE.PointLight(0xffdf9a, 1.35, 8));
  commons.position.set(x, 0, z);
  commons.rotation.y = rotation;
  commons.scale.setScalar(scale);
  addWorldCollider(x, z, 3.65 * scale, 'moon-commons');
  return commons;
}

function createMoonHydroponicsModule(x: number, z: number, rotation: number, scale: number) {
  const module = new THREE.Group();
  module.name = 'moon-hydroponics-module';
  const frameMaterial = new THREE.MeshStandardMaterial({ color: 0xcfd5d2, metalness: 0.3, roughness: 0.4 });
  const greenhouseMaterial = new THREE.MeshStandardMaterial({
    color: 0x93f0ca,
    metalness: 0.06,
    roughness: 0.12,
    emissive: 0x1b6c4d,
    emissiveIntensity: 0.2,
    transparent: true,
    opacity: 0.88,
  });
  const base = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.52, 2.4), frameMaterial);
  base.position.y = 0.26;
  base.castShadow = true;
  base.receiveShadow = true;
  module.add(base);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(4.9, 1.05, 2.12), greenhouseMaterial);
  glass.position.y = 0.95;
  glass.castShadow = true;
  module.add(glass);
  for (let index = 0; index < 5; index += 1) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.2, 2.28), frameMaterial);
    rib.position.set((index - 2) * 1.15, 0.98, 0);
    module.add(rib);
  }
  module.position.set(x, 0, z);
  module.rotation.y = rotation;
  module.scale.setScalar(scale);
  addWorldCollider(x, z, 3.0 * scale, 'moon-hydroponics');
  return module;
}

function createMoonOxygenTower(x: number, z: number, scale: number) {
  const tower = new THREE.Group();
  tower.name = 'moon-oxygen-tower';
  const tankMaterial = new THREE.MeshStandardMaterial({ color: 0xe8ece9, metalness: 0.38, roughness: 0.32 });
  const frameMaterial = new THREE.MeshStandardMaterial({ color: 0x747d80, metalness: 0.42, roughness: 0.4 });
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.82, 3.3, 24), tankMaterial);
  tank.position.y = 1.9;
  tank.castShadow = true;
  tower.add(tank);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.74, 24, 10), tankMaterial);
  cap.position.y = 3.58;
  tower.add(cap);
  for (let index = 0; index < 4; index += 1) {
    const angle = (index / 4) * Math.PI * 2;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 2.7, 6), frameMaterial);
    leg.position.set(Math.cos(angle) * 0.88, 1.35, Math.sin(angle) * 0.88);
    leg.rotation.z = Math.cos(angle) * 0.12;
    leg.rotation.x = Math.sin(angle) * -0.12;
    tower.add(leg);
  }
  tower.position.set(x, 0, z);
  tower.scale.setScalar(scale);
  addWorldCollider(x, z, 1.35 * scale, 'moon-oxygen-tower');
  return tower;
}

function createHabitatConnector(x: number, z: number, length: number, width: number, rotation: number) {
  const connector = new THREE.Group();
  connector.name = 'habitat-connector';
  const corridorMaterial = new THREE.MeshStandardMaterial({ color: 0xb8bdbc, metalness: 0.28, roughness: 0.44 });
  const darkMaterial = new THREE.MeshStandardMaterial({ color: 0x515b61, metalness: 0.3, roughness: 0.5 });
  const glassMaterial = new THREE.MeshStandardMaterial({
    color: 0x8fdcff,
    metalness: 0.1,
    roughness: 0.14,
    emissive: 0x143e58,
    emissiveIntensity: 0.22,
  });

  const floor = new THREE.Mesh(new THREE.BoxGeometry(length + 0.8, 0.18, width + 0.62), darkMaterial);
  floor.position.y = 0.18;
  floor.castShadow = true;
  floor.receiveShadow = true;
  connector.add(floor);

  const body = new THREE.Mesh(new THREE.BoxGeometry(length, 1.16, width), corridorMaterial);
  body.position.y = 0.86;
  body.castShadow = true;
  body.receiveShadow = true;
  connector.add(body);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(length * 0.96, 0.18, width + 0.22), corridorMaterial);
  roof.position.y = 1.56;
  roof.castShadow = true;
  connector.add(roof);

  const windows = new THREE.Mesh(new THREE.BoxGeometry(length * 0.72, 0.28, width + 0.08), glassMaterial);
  windows.position.y = 1.12;
  connector.add(windows);

  for (let index = 0; index < 4; index += 1) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.32, width + 0.28), darkMaterial);
    rib.position.set((index - 1.5) * (length / 3), 0.94, 0);
    rib.castShadow = true;
    connector.add(rib);
  }

  connector.position.set(x, 0, z);
  connector.rotation.y = rotation;
  addBoxClimbableSurface(x, z, (length + 0.8), (width + 0.62), 0.27, 'habitat-connector-floor', rotation);
  addWorldBoxCollider(x, z, length, width, 'habitat-connector', rotation);
  return connector;
}

function createHabitatConnectorBetween(from: THREE.Vector2, to: THREE.Vector2, width: number, fromDock: number, toDock: number) {
  const dx = to.x - from.x;
  const dz = to.y - from.y;
  const distance = Math.hypot(dx, dz);
  const ux = distance > 0.001 ? dx / distance : 1;
  const uz = distance > 0.001 ? dz / distance : 0;
  const start = new THREE.Vector2(from.x + ux * fromDock, from.y + uz * fromDock);
  const end = new THREE.Vector2(to.x - ux * toDock, to.y - uz * toDock);
  const length = Math.max(2.2, start.distanceTo(end));
  const center = start.clone().lerp(end, 0.5);
  const rotation = Math.atan2(-uz, ux);
  return createHabitatConnector(center.x, center.y, length, width, rotation);
}

function createSolarArray(x: number, z: number, rotation: number) {
  const array = new THREE.Group();
  array.name = 'moon-solar-array';
  const panelMaterial = new THREE.MeshStandardMaterial({
    color: 0x102b4e,
    metalness: 0.16,
    roughness: 0.2,
    emissive: 0x061a30,
    emissiveIntensity: 0.25,
  });
  const frameMaterial = new THREE.MeshStandardMaterial({ color: 0xc6cac8, metalness: 0.36, roughness: 0.38 });

  for (let index = 0; index < 5; index += 1) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.06, 1.2), panelMaterial);
    panel.position.set((index - 2) * 2.65, 0.62, 0);
    panel.rotation.z = -0.08;
    panel.castShadow = true;
    array.add(panel);
  }

  const mast = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.08, 0.12), frameMaterial);
  mast.position.y = 0.34;
  array.add(mast);

  array.position.set(x, 0, z);
  array.rotation.y = rotation;
  addWorldCollider(x, z, 6.6, 'solar-array');
  return array;
}

function createSolarPanelField(x: number, z: number, rotation: number, hub: THREE.Vector2) {
  const field = new THREE.Group();
  field.name = 'moon-solar-panel-field';
  const panelMaterial = new THREE.MeshStandardMaterial({
    color: 0x0d2d55,
    metalness: 0.18,
    roughness: 0.18,
    emissive: 0x062848,
    emissiveIntensity: 0.32,
  });
  const frameMaterial = new THREE.MeshStandardMaterial({ color: 0xc9cecb, metalness: 0.42, roughness: 0.36 });
  const baseMaterial = new THREE.MeshStandardMaterial({ color: 0x6d7475, metalness: 0.34, roughness: 0.48 });
  const cableMaterial = new THREE.MeshStandardMaterial({ color: 0x14191c, metalness: 0.28, roughness: 0.44 });

  const columns = 10;
  const rows = 5;
  const columnSpacing = 3.05;
  const rowSpacing = 2.05;
  const panelCount = columns * rows;
  const standMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.055, 0.08, 0.58, 8), baseMaterial, panelCount);
  standMesh.name = 'moon-solar-panel-stands-instanced';
  standMesh.castShadow = true;
  const panelMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(2.35, 0.08, 1.28), panelMaterial, panelCount);
  panelMesh.name = 'moon-solar-panels-instanced';
  panelMesh.castShadow = true;
  panelMesh.receiveShadow = true;
  const frameMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(2.55, 0.055, 1.48), frameMaterial, panelCount);
  frameMesh.name = 'moon-solar-panel-frames-instanced';
  const matrix = new THREE.Matrix4();
  const panelQuaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.12, 0, -0.1));
  const identityQuaternion = new THREE.Quaternion();
  const oneScale = new THREE.Vector3(1, 1, 1);
  let instanceIndex = 0;
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const localX = (column - (columns - 1) / 2) * columnSpacing;
      const localZ = (row - (rows - 1) / 2) * rowSpacing;
      matrix.compose(new THREE.Vector3(localX, 0.29, localZ), identityQuaternion, oneScale);
      standMesh.setMatrixAt(instanceIndex, matrix);
      matrix.compose(new THREE.Vector3(localX, 0.72, localZ), panelQuaternion, oneScale);
      panelMesh.setMatrixAt(instanceIndex, matrix);
      matrix.compose(new THREE.Vector3(localX, 0.69, localZ), panelQuaternion, oneScale);
      frameMesh.setMatrixAt(instanceIndex, matrix);
      instanceIndex += 1;
    }
  }
  standMesh.instanceMatrix.needsUpdate = true;
  panelMesh.instanceMatrix.needsUpdate = true;
  frameMesh.instanceMatrix.needsUpdate = true;
  field.add(standMesh, panelMesh, frameMesh);

  const busBar = new THREE.Mesh(new THREE.BoxGeometry(columns * columnSpacing, 0.12, 0.18), cableMaterial);
  busBar.position.set(0, 0.16, rows * rowSpacing * 0.5 + 1.0);
  busBar.castShadow = true;
  busBar.receiveShadow = true;
  field.add(busBar);

  const fieldAnchor = new THREE.Vector2(x, z);
  const cableStart = fieldAnchor.clone().add(new THREE.Vector2(Math.sin(rotation) * 2.8, Math.cos(rotation) * 2.8));
  const cableEnd = hub.clone().add(new THREE.Vector2(4.8, 2.4));
  const localCableStart = worldToRotatedBoxLocal(cableStart.x, cableStart.y, x, z, rotation);
  const localCableEnd = worldToRotatedBoxLocal(cableEnd.x, cableEnd.y, x, z, rotation);
  const cableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(localCableStart.x, 0.18, localCableStart.z),
    new THREE.Vector3((localCableStart.x + localCableEnd.x) * 0.5, 0.16, (localCableStart.z + localCableEnd.z) * 0.5 + 4),
    new THREE.Vector3(localCableEnd.x, 0.18, localCableEnd.z),
  ]);
  const cable = new THREE.Mesh(new THREE.TubeGeometry(cableCurve, 32, 0.22, 12, false), cableMaterial);
  cable.name = 'solar-field-main-power-cable';
  cable.castShadow = true;
  cable.receiveShadow = true;
  field.add(cable);

  field.position.set(x, 0, z);
  field.rotation.y = rotation;
  addWorldBoxCollider(x, z, columns * columnSpacing + 2, rows * rowSpacing + 3, 'moon-solar-panel-field', rotation);
  return field;
}

function createMoonLogisticsBlock() {
  const block = new THREE.Group();
  block.name = 'moon-industrial-launch-block';

  const hangar = createMoonHangar(30, -47, 0);
  hangar.scale.set(2.05, 1.42, 1.86);
  block.add(hangar);
  addWorldCollider(30, -47, 6.4, 'moon-factory-hangar');

  block.add(createFactoryAnnex(22, -52, 0.08));
  block.add(createFactoryAnnex(21, -42, -0.08));

  const railZ = -47;
  const launchCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(30.5, 0.64, railZ),
    new THREE.Vector3(42, 0.78, railZ),
    new THREE.Vector3(58, 1.22, railZ),
    new THREE.Vector3(74, 3.25, railZ),
    new THREE.Vector3(89, 8.8, railZ),
  ]);
  block.add(createMagneticLaunchRail(launchCurve));

  const launcher = createCargoLauncher(90, -47);
  launcher.position.y = -4.2;
  launcher.scale.set(1.45, 1.25, 1.45);
  block.add(launcher);

  for (let index = 0; index < 3; index += 1) {
    const pod = createCargoPod();
    pod.scale.setScalar(1.45);
    pod.position.copy(launchCurve.getPoint(0));
    block.add(pod);
    moonCargoPods.push({
      object: pod,
      start: launchCurve.getPoint(0),
      end: launchCurve.getPoint(1),
      launch: new THREE.Vector3(190, 72, railZ),
      curve: launchCurve,
      phase: index * 6,
      lastPosition: launchCurve.getPoint(0),
    });
  }

  return block;
}

function createMagneticLaunchRail(curve: THREE.CatmullRomCurve3) {
  const railGroup = new THREE.Group();
  railGroup.name = 'wide-magnetic-launch-rail';
  const railMaterial = new THREE.MeshStandardMaterial({ color: 0xc1c7ca, metalness: 0.58, roughness: 0.26 });
  const darkMaterial = new THREE.MeshStandardMaterial({ color: 0x202930, metalness: 0.32, roughness: 0.48 });
  const supportMaterial = new THREE.MeshStandardMaterial({ color: 0x6f7778, metalness: 0.42, roughness: 0.42 });
  const glowMaterial = new THREE.MeshBasicMaterial({ color: 0x54f1ff, transparent: true, opacity: 0.68 });

  [-1.18, 1.18].forEach((offsetZ) => {
    const railCurve = new THREE.CatmullRomCurve3(curve.points.map((point) => new THREE.Vector3(point.x, point.y, point.z + offsetZ)));
    const rail = new THREE.Mesh(new THREE.TubeGeometry(railCurve, 80, 0.14, 12, false), railMaterial);
    rail.castShadow = true;
    rail.receiveShadow = true;
    railGroup.add(rail);
  });

  [-0.36, 0.36].forEach((offsetZ) => {
    const glowCurve = new THREE.CatmullRomCurve3(curve.points.map((point) => new THREE.Vector3(point.x, point.y + 0.09, point.z + offsetZ)));
    const glow = new THREE.Mesh(new THREE.TubeGeometry(glowCurve, 80, 0.055, 8, false), glowMaterial);
    railGroup.add(glow);
  });

  for (let index = 0; index <= 24; index += 1) {
    const t = index / 24;
    const point = curve.getPoint(t);
    const tangent = curve.getTangent(t);
    const angle = Math.atan2(tangent.x, tangent.z);

    const crossTie = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 3.25), darkMaterial);
    crossTie.position.copy(point);
    crossTie.position.y -= 0.14;
    crossTie.rotation.y = angle + Math.PI / 2;
    crossTie.castShadow = true;
    crossTie.receiveShadow = true;
    railGroup.add(crossTie);

    const supportHeight = Math.max(0.35, point.y - 0.05);
    const support = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, supportHeight, 8), supportMaterial);
    support.position.set(point.x, supportHeight * 0.5, point.z);
    support.castShadow = true;
    support.receiveShadow = true;
    railGroup.add(support);
  }

  return railGroup;
}

function createFactoryAnnex(x: number, z: number, rotation: number) {
  const annex = new THREE.Group();
  annex.name = 'moon-factory-annex';
  const hullMaterial = new THREE.MeshStandardMaterial({ color: 0xbfc4c3, metalness: 0.34, roughness: 0.42 });
  const redMaterial = new THREE.MeshStandardMaterial({ color: 0xb83d3d, metalness: 0.18, roughness: 0.44 });
  const darkMaterial = new THREE.MeshStandardMaterial({ color: 0x293139, metalness: 0.22, roughness: 0.52 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.7, 3.1), hullMaterial);
  body.position.y = 0.86;
  body.castShadow = true;
  body.receiveShadow = true;
  annex.add(body);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(5.95, 0.18, 3.22), redMaterial);
  stripe.position.y = 1.42;
  annex.add(stripe);

  const vents = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.42, 0.08), darkMaterial);
  vents.position.set(0, 1.08, 1.6);
  annex.add(vents);

  annex.position.set(x, 0, z);
  annex.rotation.y = rotation;
  addWorldCollider(x, z, 3.2, 'factory-annex');
  return annex;
}

function createLaunchPad(x: number, z: number, radius: number, name: string) {
  const pad = new THREE.Group();
  pad.name = name;
  const metalMaterial = new THREE.MeshStandardMaterial({ color: 0x747a7a, metalness: 0.46, roughness: 0.4 });
  const darkMaterial = new THREE.MeshStandardMaterial({ color: 0x444b50, metalness: 0.28, roughness: 0.46 });
  const accentMaterial = new THREE.MeshBasicMaterial({ color: 0xffcf5a, transparent: true, opacity: 0.54 });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.14, 96), metalMaterial);
  base.position.y = 0.07;
  base.receiveShadow = true;
  pad.add(base);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.78, 0.055, 10, 96), darkMaterial);
  ring.position.y = 0.18;
  ring.rotation.x = Math.PI / 2;
  pad.add(ring);

  for (let index = 0; index < 12; index += 1) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(radius * 1.42, 0.035, 0.045), darkMaterial);
    spoke.position.y = 0.2;
    spoke.rotation.y = (index / 12) * Math.PI;
    pad.add(spoke);
  }

  const marker = new THREE.Mesh(new THREE.RingGeometry(radius * 0.36, radius * 0.39, 64), accentMaterial);
  marker.position.y = 0.215;
  marker.rotation.x = -Math.PI / 2;
  pad.add(marker);

  pad.position.set(x, 0, z);
  addWorldCollider(x, z, radius + 0.3, 'launch-pad');
  return pad;
}

function createBeaconMast(x: number, z: number, scale: number) {
  const mast = new THREE.Group();
  const poleMaterial = new THREE.MeshStandardMaterial({ color: 0xbec3c4, metalness: 0.36, roughness: 0.38 });
  const lightMaterial = new THREE.MeshBasicMaterial({ color: 0xffcf5a });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.075, 1.7, 8), poleMaterial);
  pole.position.y = 0.85;
  pole.castShadow = true;
  mast.add(pole);
  const light = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), lightMaterial);
  light.position.y = 1.78;
  mast.add(light);
  mast.add(new THREE.PointLight(0xffcf5a, 0.6, 4));
  mast.position.set(x, 0, z);
  mast.scale.setScalar(scale);
  return mast;
}

function createMoonHangar(x: number, z: number, rotation: number) {
  const hangar = new THREE.Group();
  const shellMaterial = new THREE.MeshStandardMaterial({ color: 0xc5c8c8, metalness: 0.3, roughness: 0.44 });
  const doorMaterial = new THREE.MeshStandardMaterial({ color: 0x343c44, metalness: 0.25, roughness: 0.55 });
  const redMaterial = new THREE.MeshStandardMaterial({ color: 0xbb3e3e, metalness: 0.18, roughness: 0.42 });
  const lightMaterial = new THREE.MeshBasicMaterial({ color: 0x68f3ff });
  const apronMaterial = new THREE.MeshStandardMaterial({ color: 0x7a8181, metalness: 0.32, roughness: 0.48 });

  const apron = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.08, 4.8), apronMaterial);
  apron.position.set(1.15, 0.04, 0);
  apron.receiveShadow = true;
  hangar.add(apron);

  const shell = new THREE.Mesh(new THREE.BoxGeometry(4.8, 2.2, 3.2), shellMaterial);
  shell.position.y = 1.1;
  shell.castShadow = true;
  shell.receiveShadow = true;
  hangar.add(shell);

  const roof = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 4.9, 24, 1, false, 0, Math.PI), shellMaterial);
  roof.position.y = 2.18;
  roof.rotation.z = Math.PI / 2;
  roof.castShadow = true;
  hangar.add(roof);

  [-2.25, -1.35, -0.45, 0.45, 1.35, 2.25].forEach((px) => {
    const rib = new THREE.Mesh(new THREE.CylinderGeometry(1.68, 1.68, 0.07, 20, 1, false, 0, Math.PI), redMaterial);
    rib.position.set(px, 2.22, 0);
    rib.rotation.z = Math.PI / 2;
    rib.castShadow = true;
    hangar.add(rib);
  });

  [
    [2.48, 1.98, 0, 0.24, 0.14, 2.74],
    [2.48, 0.12, 0, 0.24, 0.14, 2.74],
    [2.48, 1.02, -1.31, 0.24, 1.92, 0.13],
    [2.48, 1.02, 1.31, 0.24, 1.92, 0.13],
  ].forEach(([px, py, pz, sx, sy, sz]) => {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), redMaterial);
    frame.position.set(px, py, pz);
    frame.castShadow = true;
    hangar.add(frame);
  });

  const door = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.68, 2.35), doorMaterial);
  door.position.set(2.58, 0.95, 0);
  hangar.add(door);

  [-0.85, 0, 0.85].forEach((pz) => {
    const guide = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.08, 0.08), lightMaterial);
    guide.position.set(3.4, 0.16, pz);
    guide.castShadow = false;
    hangar.add(guide);
  });

  [-1.18, 1.18].forEach((pz) => {
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 8), lightMaterial);
    beacon.position.set(2.64, 1.86, pz);
    hangar.add(beacon);
    const light = new THREE.PointLight(0x68f3ff, 0.45, 4);
    light.position.copy(beacon.position);
    hangar.add(light);
  });

  hangar.position.set(x, 0, z);
  hangar.rotation.y = rotation;
  return hangar;
}

function createCargoLauncher(x: number, z: number) {
  const launcher = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ color: 0xb4b7b7, metalness: 0.42, roughness: 0.34 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2e363c, metalness: 0.28, roughness: 0.46 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.45, 0.32, 32), material);
  base.position.y = 0.16;
  base.castShadow = true;
  launcher.add(base);
  const tower = new THREE.Mesh(new THREE.BoxGeometry(0.52, 3.4, 0.52), dark);
  tower.position.set(0, 1.9, 0);
  tower.castShadow = true;
  launcher.add(tower);
  const cradle = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.05, 8, 32), material);
  cradle.position.set(0, 3.55, 0);
  cradle.rotation.x = Math.PI / 2;
  launcher.add(cradle);
  launcher.position.set(x, 0, z);
  return launcher;
}

function createCargoPod() {
  const satellite = new THREE.Group();
  satellite.name = 'rail-launched-satellite';
  const bodyMaterial = new THREE.MeshStandardMaterial({ color: 0xe7e9e6, metalness: 0.42, roughness: 0.28 });
  const darkMaterial = new THREE.MeshStandardMaterial({ color: 0x1d2930, metalness: 0.28, roughness: 0.42 });
  const goldMaterial = new THREE.MeshStandardMaterial({ color: 0xffcf5a, metalness: 0.22, roughness: 0.34, emissive: 0x392700, emissiveIntensity: 0.16 });
  const solarMaterial = new THREE.MeshStandardMaterial({ color: 0x123d74, metalness: 0.12, roughness: 0.18, emissive: 0x082748, emissiveIntensity: 0.28 });

  const bus = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.54, 0.72), bodyMaterial);
  bus.castShadow = true;
  bus.receiveShadow = true;
  satellite.add(bus);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 0.5), goldMaterial);
  nose.position.x = 0.52;
  nose.castShadow = true;
  satellite.add(nose);

  const sensor = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.18, 18), darkMaterial);
  sensor.position.x = 0.75;
  sensor.rotation.z = Math.PI / 2;
  satellite.add(sensor);

  [-1, 1].forEach((side) => {
    const boom = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.045, 0.055), darkMaterial);
    boom.position.z = side * 0.66;
    satellite.add(boom);

    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.045, 0.5), solarMaterial);
    panel.position.z = side * 1.12;
    panel.castShadow = true;
    panel.receiveShadow = true;
    satellite.add(panel);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.032, 0.055), goldMaterial);
    trim.position.z = side * 1.39;
    satellite.add(trim);
  });

  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.66, 8), darkMaterial);
  antenna.position.set(-0.42, 0.54, 0);
  antenna.rotation.z = -0.42;
  satellite.add(antenna);

  return satellite;
}

function createMoonCrater(
  x: number,
  z: number,
  radius: number,
  depth: number,
  rimMaterial: THREE.Material,
  shadowMaterial: THREE.Material,
) {
  const crater = new THREE.Group();
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.78, 56), shadowMaterial);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.026;
  crater.add(shadow);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, Math.min(0.045, radius * 0.02), 8, 80), rimMaterial);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.035 + depth * 0.018;
  rim.scale.set(1, randomRange(mulberry32(Math.round(radius * 100 + x * 7)), 0.72, 1.12), 1);
  rim.castShadow = true;
  rim.receiveShadow = true;
  crater.add(rim);

  crater.position.set(x, 0, z);
  return crater;
}

function createBuriedRocket(x: number, z: number, rotation: number, scale: number) {
  const rocket = new THREE.Group();
  rocket.name = 'buried-white-rocket';
  const shellMaterial = new THREE.MeshStandardMaterial({
    color: 0xf4f6f0,
    metalness: 0.18,
    roughness: 0.32,
  });
  const stripeMaterial = new THREE.MeshStandardMaterial({
    color: 0xe34c4c,
    metalness: 0.12,
    roughness: 0.38,
  });
  const glassMaterial = new THREE.MeshStandardMaterial({
    color: 0x86d9ff,
    metalness: 0.18,
    roughness: 0.12,
    emissive: 0x16415c,
    emissiveIntensity: 0.22,
  });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.82, 5.6, 24), shellMaterial);
  body.rotation.z = Math.PI / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  rocket.add(body);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.64, 1.25, 24), shellMaterial);
  nose.position.x = 3.38;
  nose.rotation.z = -Math.PI / 2;
  nose.castShadow = true;
  rocket.add(nose);

  const buriedCut = new THREE.Mesh(new THREE.BoxGeometry(6.6, 1.2, 2.2), new THREE.MeshBasicMaterial({ color: 0xaaaCA9 }));
  buriedCut.position.set(-0.15, -0.58, 0);
  buriedCut.visible = false;
  rocket.add(buriedCut);

  [-1.6, 0.9].forEach((px) => {
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.18, 24), stripeMaterial);
    stripe.position.x = px;
    stripe.rotation.z = Math.PI / 2;
    stripe.castShadow = true;
    rocket.add(stripe);
  });

  const windowMesh = new THREE.Mesh(new THREE.SphereGeometry(0.28, 18, 12), glassMaterial);
  windowMesh.position.set(2.0, 0.42, 0);
  windowMesh.scale.set(1, 0.34, 0.88);
  rocket.add(windowMesh);

  const moundMaterial = new THREE.MeshStandardMaterial({ color: 0xa4a6a3, roughness: 0.98 });
  const mound = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 14), moundMaterial);
  mound.position.set(-0.9, -0.48, 0);
  mound.scale.set(2.45, 0.34, 1.05);
  mound.receiveShadow = true;
  rocket.add(mound);

  rocket.position.set(x, 0.42, z);
  rocket.rotation.y = rotation;
  rocket.rotation.z = -0.12;
  rocket.scale.setScalar(scale);
  addWorldCollider(x, z, 3.1 * scale, 'buried-rocket');
  return rocket;
}

function createMoonRover(
  x: number,
  z: number,
  rotation: number,
  scale: number,
  routePoints: Array<[number, number]>,
  speed: number,
) {
  const rover = new THREE.Group();
  rover.name = 'moon-rover';
  const bodyMaterial = new THREE.MeshStandardMaterial({ color: 0xdce1df, metalness: 0.28, roughness: 0.42 });
  const darkMaterial = new THREE.MeshStandardMaterial({ color: 0x202936, metalness: 0.2, roughness: 0.56 });
  const solarMaterial = new THREE.MeshStandardMaterial({
    color: 0x152a4a,
    metalness: 0.18,
    roughness: 0.28,
    emissive: 0x07162a,
    emissiveIntensity: 0.25,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.42, 1.08), bodyMaterial);
  body.position.y = 0.62;
  body.castShadow = true;
  body.receiveShadow = true;
  rover.add(body);

  const panel = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.06, 0.92), solarMaterial);
  panel.position.set(0.08, 1.02, 0);
  panel.rotation.z = -0.08;
  panel.castShadow = true;
  rover.add(panel);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.92, 8), bodyMaterial);
  mast.position.set(-0.52, 1.24, -0.18);
  rover.add(mast);

  const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.09, 24), bodyMaterial);
  dish.position.set(-0.64, 1.74, -0.2);
  dish.rotation.x = Math.PI / 2.6;
  rover.add(dish);

  [-0.68, 0.68].forEach((px) => {
    [-0.58, 0.58].forEach((pz) => {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.18, 18), darkMaterial);
      wheel.position.set(px, 0.26, pz);
      wheel.rotation.x = Math.PI / 2;
      wheel.castShadow = true;
      wheel.userData.isMoonRoverWheel = true;
      rover.add(wheel);
    });
  });

  rover.position.set(x, 0, z);
  rover.rotation.y = rotation;
  rover.scale.setScalar(scale);
  const collider: WorldCollider = { x, z, radius: 1.28 * scale, label: 'moon-rover' };
  worldColliders.push(collider);
  moonRovers.push({
    object: rover,
    route: routePoints.map(([pointX, pointZ]) => new THREE.Vector2(pointX, pointZ)),
    routeIndex: 1,
    speed,
    scale,
    collider,
  });
  return rover;
}

function createElectricFence() {
  const postMaterial = new THREE.MeshStandardMaterial({
    color: 0x23433c,
    metalness: 0.38,
    roughness: 0.36,
    emissive: 0x061915,
  });
  const capMaterial = new THREE.MeshStandardMaterial({
    color: 0x7ef8ff,
    metalness: 0.2,
    roughness: 0.22,
    emissive: 0x2ddfff,
    emissiveIntensity: 0.8,
  });

  const fence = new THREE.Group();
  fence.name = 'electric-boundary-fence';

  const postPositions: THREE.Vector3[] = [];
  const step = 5.2;
  for (let x = -MAP_BOUNDARY; x <= MAP_BOUNDARY + 0.01; x += step) {
    postPositions.push(new THREE.Vector3(x, 0, -MAP_BOUNDARY));
    postPositions.push(new THREE.Vector3(x, 0, MAP_BOUNDARY));
  }
  for (let z = -MAP_BOUNDARY + step; z <= MAP_BOUNDARY - step + 0.01; z += step) {
    postPositions.push(new THREE.Vector3(-MAP_BOUNDARY, 0, z));
    postPositions.push(new THREE.Vector3(MAP_BOUNDARY, 0, z));
  }

  postPositions.forEach((position) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 1.75, 10), postMaterial);
    post.position.set(position.x, 0.86, position.z);
    post.castShadow = true;
    fence.add(post);

    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), capMaterial);
    cap.position.set(position.x, 1.82, position.z);
    cap.castShadow = true;
    fence.add(cap);

  });

  const sides: Array<[number, number, number, number, number, number]> = [
    [0, 0.92, -MAP_BOUNDARY, MAP_BOUNDARY * 2, 0.035, 0.035],
    [0, 1.38, -MAP_BOUNDARY, MAP_BOUNDARY * 2, 0.03, 0.03],
    [0, 0.92, MAP_BOUNDARY, MAP_BOUNDARY * 2, 0.035, 0.035],
    [0, 1.38, MAP_BOUNDARY, MAP_BOUNDARY * 2, 0.03, 0.03],
    [-MAP_BOUNDARY, 0.92, 0, MAP_BOUNDARY * 2, 0.035, 0.035],
    [-MAP_BOUNDARY, 1.38, 0, MAP_BOUNDARY * 2, 0.03, 0.03],
    [MAP_BOUNDARY, 0.92, 0, MAP_BOUNDARY * 2, 0.035, 0.035],
    [MAP_BOUNDARY, 1.38, 0, MAP_BOUNDARY * 2, 0.03, 0.03],
  ];

  sides.forEach(([x, y, z, length, height, depth], index) => {
    const material = new THREE.MeshBasicMaterial({
      color: index % 2 === 0 ? 0x5ff8ff : 0xfff084,
      transparent: true,
      opacity: index % 2 === 0 ? 0.64 : 0.42,
      depthWrite: false,
    });
    electricFenceMaterials.push(material);

    const beam = new THREE.Mesh(new THREE.BoxGeometry(length, height, depth), material);
    beam.position.set(x, y, z);
    if (index >= 4) {
      beam.rotation.y = Math.PI / 2;
    }
    fence.add(beam);
  });

  worldGroup.add(fence);
}

function createLighting() {
  const ambient = new THREE.HemisphereLight(0xfff7d4, 0x5f8d38, 2.2);
  scene.add(ambient);

  const key = new THREE.DirectionalLight(0xffefbf, 4.3);
  key.position.set(-18, 28, -12);
  key.castShadow = true;
  key.shadow.mapSize.width = hosted ? 1024 : 2048;
  key.shadow.mapSize.height = hosted ? 1024 : 2048;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 70;
  key.shadow.camera.left = -32;
  key.shadow.camera.right = 32;
  key.shadow.camera.top = 32;
  key.shadow.camera.bottom = -32;
  scene.add(key);

  const rim = new THREE.PointLight(0x9deaff, 1.45, 30);
  rim.position.set(16, 7, 14);
  scene.add(rim);
}

function animate() {
  scenery.tick();
  const delta = Math.min(clock.getDelta(), 0.05);
  if (serverClock !== null) clock.elapsedTime = performance.now() / 1000 + serverClock;
  agentRuntimes.forEach((runtime) => runtime.mixer?.update(delta));
  peerMotion.forEach(({mixer})=>mixer.update(delta));
  updateCameraControls(delta);
  if (!hosted) {
    updateAgentMotion(delta);
    roomConnection?.update(agent.position.x, agent.position.z);
    resolveAgentCollisions(delta);
    resolveWorldCollisions(delta);
    updateAutonomousAgents();
  }
  updateAgentLabels();
  updateEffects(delta);
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

function logSceneRenderStats(label: string) {
  let meshes = 0;
  let instancedMeshes = 0;
  let sprites = 0;
  let uniqueGeometries = 0;
  let triangles = 0;
  const seenGeometries = new Set<string>();

  scene.traverse((object) => {
    if (!isObjectVisibleInScene(object)) {
      return;
    }

    if (object instanceof THREE.Sprite) {
      sprites += 1;
      return;
    }

    if (!(object instanceof THREE.Mesh)) {
      return;
    }

    const geometry = object.geometry;
    const triangleCount = getGeometryTriangleCount(geometry);
    const instanceCount = object instanceof THREE.InstancedMesh ? object.count : 1;
    meshes += 1;
    triangles += triangleCount * instanceCount;
    if (object instanceof THREE.InstancedMesh) {
      instancedMeshes += 1;
    }

    if (!seenGeometries.has(geometry.uuid)) {
      seenGeometries.add(geometry.uuid);
      uniqueGeometries += 1;
    }
  });

  console.info(`[${document.title}:${label}:render-stats] ${JSON.stringify({
    triangles,
    meshes,
    instancedMeshes,
    sprites,
    uniqueGeometries,
    drawCalls: renderer.info.render.calls,
    geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
  })}`);
}

function isObjectVisibleInScene(object: THREE.Object3D) {
  let current: THREE.Object3D | null = object;
  while (current) {
    if (!current.visible) {
      return false;
    }
    current = current.parent;
  }
  return true;
}

function getGeometryTriangleCount(geometry: THREE.BufferGeometry) {
  if (geometry.index) {
    return geometry.index.count / 3;
  }

  const position = geometry.getAttribute('position');
  return position ? position.count / 3 : 0;
}

function updateAgentMotion(delta: number) {
  agents.forEach((agentState) => {
    if (!agentState.destination) {
      return;
    }

    const runtime = agentRuntimes.get(agentState.id);
    if (!runtime) {
      return;
    }

    const destinationHeight = getWalkableHeightAt(agentState.destination.x, agentState.destination.z);
    tempTarget.set(agentState.destination.x, destinationHeight, agentState.destination.z);
    tempDirection.set(
      tempTarget.x - runtime.object.position.x,
      0,
      tempTarget.z - runtime.object.position.z,
    );
    const distance = Math.hypot(tempDirection.x, tempDirection.z);
    const heightDistance = Math.abs(destinationHeight - runtime.object.position.y);

    if (distance < 0.08 && heightDistance < 0.08) {
      runtime.object.position.copy(tempTarget);
      agentState.position = vectorToPosition(runtime.object.position);
      agentState.destination = null;
      agentState.status = agentState.status === 'Patrolling' ? 'Patrolling' : 'Idle';
      if (agentState.id === agent.id) {
        hideMoveMarker();
        playAgentAnimation('Idle', agentState);
        if (!deliverPendingMessage(agentState)) {
          addAgentReply('Arrived at target coordinates.');
          logEvent('move_arrived', 'Agent arrived at target coordinates', { position: agentState.position }, agentState);
          persistAgent(agentState);
          logSnapshot('move_arrived', agentState);
        }
        renderHud();
      } else {
        playAgentAnimation('Idle', agentState);
        if (!deliverPendingMessage(agentState)) {
          persistAgent(agentState);
          logSnapshot(`move_arrived_${agentState.id}`, agentState);
        }
      }
      return;
    }

    playAgentAnimation('Walking', agentState);
    if (distance < 0.08) {
      smoothAgentHeight(runtime.object.position, delta);
      agentState.position = vectorToPosition(runtime.object.position);
      if (agentState.id === agent.id) {
        renderHud();
      }
      return;
    }

    const speed = agentState.status === 'Patrolling' ? 2.2 : 3.1;
    tempDirection.normalize();
    const previewX = runtime.object.position.x + tempDirection.x * speed * delta;
    const previewZ = runtime.object.position.z + tempDirection.z * speed * delta;
    const previewHeight = getWalkableHeightAt(previewX, previewZ);
    const slopeDelta = previewHeight - runtime.object.position.y;
    const slopeMultiplier =
      slopeDelta > 0 ? THREE.MathUtils.clamp(1 - slopeDelta * AGENT_SLOPE_SPEED_PENALTY, 0.58, 1) : 1;
    tempDirection.multiplyScalar(speed * slopeMultiplier * delta);
    addAgentSeparation(agentState, tempDirection, delta);
    runtime.object.position.add(tempDirection);
    projectOutOfWorldColliders(runtime.object.position, false);
    smoothAgentHeight(runtime.object.position, delta);
    runtime.object.lookAt(tempTarget.x, runtime.object.position.y, tempTarget.z);
    agentState.position = vectorToPosition(runtime.object.position);
    agentState.energy = Math.max(0, agentState.energy - delta * 0.45);
    if (agentState.id === agent.id) {
      renderHud();
    }
  });
}

function smoothAgentHeight(position: THREE.Vector3, delta: number) {
  const targetHeight = getWalkableHeightAt(position.x, position.z);
  const heightDelta = targetHeight - position.y;
  const verticalSpeed = heightDelta > 0 ? AGENT_VERTICAL_CLIMB_SPEED : AGENT_VERTICAL_DESCEND_SPEED;
  const maxStep = verticalSpeed * delta;
  if (Math.abs(heightDelta) <= Math.max(0.01, maxStep)) {
    position.y = targetHeight;
    return;
  }

  position.y += THREE.MathUtils.clamp(heightDelta, -maxStep, maxStep);
}

function addAgentSeparation(agentState: AgentState, movement: THREE.Vector3, delta: number) {
  const runtime = agentRuntimes.get(agentState.id);
  if (!runtime) {
    return;
  }

  tempSeparation.set(0, 0, 0);
  const movementLength = movement.length();
  const movingX = movementLength > 0.001 ? movement.x / movementLength : 0;
  const movingZ = movementLength > 0.001 ? movement.z / movementLength : 0;
  const rightX = -movingZ;
  const rightZ = movingX;

  agents.forEach((otherAgent) => {
    if (otherAgent.id === agentState.id) {
      return;
    }

    const otherRuntime = agentRuntimes.get(otherAgent.id);
    if (!otherRuntime) {
      return;
    }

    const dx = runtime.object.position.x - otherRuntime.object.position.x;
    const dz = runtime.object.position.z - otherRuntime.object.position.z;
    const distance = Math.hypot(dx, dz);
    const minDistance = AGENT_COLLIDER_RADIUS * 2;
    if (distance <= 0.001 || distance >= minDistance) {
      return;
    }

    const push = ((minDistance - distance) / minDistance) * 2.6 * delta;
    tempSeparation.x += (dx / distance) * push;
    tempSeparation.z += (dz / distance) * push;
  });

  worldColliders.forEach((collider) => {
    if (collider.box) {
      const local = worldToRotatedBoxLocal(runtime.object.position.x, runtime.object.position.z, collider.x, collider.z, collider.box.rotation);
      const halfWidth = collider.box.width / 2 + AGENT_COLLIDER_RADIUS + WORLD_COLLIDER_PADDING;
      const halfDepth = collider.box.depth / 2 + AGENT_COLLIDER_RADIUS + WORLD_COLLIDER_PADDING;
      if (Math.abs(local.x) >= halfWidth || Math.abs(local.z) >= halfDepth) {
        return;
      }

      const pushX = halfWidth - Math.abs(local.x);
      const pushZ = halfDepth - Math.abs(local.z);
      const localNormalX = pushX < pushZ ? Math.sign(local.x || 1) : 0;
      const localNormalZ = pushX < pushZ ? 0 : Math.sign(local.z || 1);
      const cos = Math.cos(collider.box.rotation);
      const sin = Math.sin(collider.box.rotation);
      const push = ((Math.min(pushX, pushZ) / Math.min(halfWidth, halfDepth)) * 3.2 * delta);
      tempSeparation.x += (localNormalX * cos + localNormalZ * sin) * push;
      tempSeparation.z += (-localNormalX * sin + localNormalZ * cos) * push;
      return;
    }

    const dx = runtime.object.position.x - collider.x;
    const dz = runtime.object.position.z - collider.z;
    const distance = Math.hypot(dx, dz);
    const minDistance = collider.radius + AGENT_COLLIDER_RADIUS + WORLD_COLLIDER_PADDING;
    if (distance <= 0.001 || distance >= minDistance) {
      return;
    }

    const push = ((minDistance - distance) / minDistance) * 3.2 * delta;
    tempSeparation.x += (dx / distance) * push;
    tempSeparation.z += (dz / distance) * push;
  });

  if (movementLength > 0.001) {
    agents.forEach((otherAgent) => {
      if (otherAgent.id === agentState.id) {
        return;
      }

      const otherRuntime = agentRuntimes.get(otherAgent.id);
      if (!otherRuntime) {
        return;
      }

      const dx = otherRuntime.object.position.x - runtime.object.position.x;
      const dz = otherRuntime.object.position.z - runtime.object.position.z;
      const aheadDistance = dx * movingX + dz * movingZ;
      if (aheadDistance <= 0 || aheadDistance > AGENT_AVOIDANCE_LOOKAHEAD) {
        return;
      }

      const lateralDistance = Math.abs(dx * rightX + dz * rightZ);
      if (lateralDistance > AGENT_AVOIDANCE_RADIUS) {
        return;
      }

      const sideDot = dx * rightX + dz * rightZ;
      const sideSign = sideDot >= 0 ? -1 : 1;
      const aheadWeight = 1 - aheadDistance / AGENT_AVOIDANCE_LOOKAHEAD;
      const lateralWeight = 1 - lateralDistance / AGENT_AVOIDANCE_RADIUS;
      const steer = sideSign * aheadWeight * lateralWeight * 4.2 * delta;
      tempSeparation.x += rightX * steer;
      tempSeparation.z += rightZ * steer;
    });

    worldColliders.forEach((collider) => {
      let dx = collider.x - runtime.object.position.x;
      let dz = collider.z - runtime.object.position.z;
      let lookahead = AGENT_AVOIDANCE_LOOKAHEAD + collider.radius;
      let clearance = collider.radius + AGENT_COLLIDER_RADIUS + 0.55;

      if (collider.box) {
        const local = worldToRotatedBoxLocal(runtime.object.position.x, runtime.object.position.z, collider.x, collider.z, collider.box.rotation);
        const halfWidth = collider.box.width / 2 + AGENT_COLLIDER_RADIUS + 0.55;
        const halfDepth = collider.box.depth / 2 + AGENT_COLLIDER_RADIUS + 0.55;
        const closestLocalX = THREE.MathUtils.clamp(local.x, -halfWidth, halfWidth);
        const closestLocalZ = THREE.MathUtils.clamp(local.z, -halfDepth, halfDepth);
        if (Math.abs(local.x) <= halfWidth && Math.abs(local.z) <= halfDepth) {
          return;
        }

        const closestWorld = rotatedBoxLocalToWorld(closestLocalX, closestLocalZ, collider.x, collider.z, collider.box.rotation);
        dx = closestWorld.x - runtime.object.position.x;
        dz = closestWorld.z - runtime.object.position.z;
        lookahead = AGENT_AVOIDANCE_LOOKAHEAD;
        clearance = AGENT_COLLIDER_RADIUS + 0.55;
      }

      const aheadDistance = dx * movingX + dz * movingZ;
      if (aheadDistance <= 0 || aheadDistance > lookahead) {
        return;
      }

      const sideDot = dx * rightX + dz * rightZ;
      const lateralDistance = Math.abs(sideDot);
      if (lateralDistance > clearance) {
        return;
      }

      const sideSign = Math.abs(sideDot) > 0.05 ? (sideDot >= 0 ? -1 : 1) : runtime.object.position.x <= collider.x ? -1 : 1;
      const aheadWeight = 1 - aheadDistance / lookahead;
      const lateralWeight = 1 - lateralDistance / clearance;
      const steer = sideSign * aheadWeight * lateralWeight * 6.2 * delta;
      tempSeparation.x += rightX * steer;
      tempSeparation.z += rightZ * steer;
    });
  }

  movement.add(tempSeparation);
}

function resolveAgentCollisions(delta: number) {
  for (let firstIndex = 0; firstIndex < agents.length; firstIndex += 1) {
    const firstAgent = agents[firstIndex];
    const firstRuntime = agentRuntimes.get(firstAgent.id);
    if (!firstRuntime) {
      continue;
    }

    for (let secondIndex = firstIndex + 1; secondIndex < agents.length; secondIndex += 1) {
      const secondAgent = agents[secondIndex];
      const secondRuntime = agentRuntimes.get(secondAgent.id);
      if (!secondRuntime) {
        continue;
      }

      const dx = secondRuntime.object.position.x - firstRuntime.object.position.x;
      const dz = secondRuntime.object.position.z - firstRuntime.object.position.z;
      const distance = Math.hypot(dx, dz);
      const minDistance = AGENT_COLLIDER_RADIUS * 2;
      if (distance >= minDistance) {
        continue;
      }

      const nx = distance > 0.001 ? dx / distance : 1;
      const nz = distance > 0.001 ? dz / distance : 0;
      const overlap = (minDistance - Math.max(distance, 0.001)) * 0.5;

      firstRuntime.object.position.x = THREE.MathUtils.clamp(firstRuntime.object.position.x - nx * overlap, -WALK_LIMIT, WALK_LIMIT);
      firstRuntime.object.position.z = THREE.MathUtils.clamp(firstRuntime.object.position.z - nz * overlap, -WALK_LIMIT, WALK_LIMIT);
      secondRuntime.object.position.x = THREE.MathUtils.clamp(secondRuntime.object.position.x + nx * overlap, -WALK_LIMIT, WALK_LIMIT);
      secondRuntime.object.position.z = THREE.MathUtils.clamp(secondRuntime.object.position.z + nz * overlap, -WALK_LIMIT, WALK_LIMIT);
      smoothAgentHeight(firstRuntime.object.position, delta);
      smoothAgentHeight(secondRuntime.object.position, delta);

      firstAgent.position = vectorToPosition(firstRuntime.object.position);
      secondAgent.position = vectorToPosition(secondRuntime.object.position);
    }
  }
}

function resolveWorldCollisions(delta: number) {
  agents.forEach((agentState) => {
    const runtime = agentRuntimes.get(agentState.id);
    if (!runtime) {
      return;
    }

    projectOutOfWorldColliders(runtime.object.position, false);
    smoothAgentHeight(runtime.object.position, delta);
    agentState.position = vectorToPosition(runtime.object.position);
  });
}

function updateAutonomousAgents() {
  if (activeLocation === 'runner') {
    return;
  }

  const now = performance.now();

  agents.forEach((agentState) => {
    const runtime = agentRuntimes.get(agentState.id);
    if (!runtime) {
      return;
    }

    if (agentState.destination || now < runtime.nextAutonomousActionAt || now < runtime.userControlUntil) {
      return;
    }

    if (agentState.status !== 'Idle' && agentState.status !== 'Patrolling') {
      runtime.nextAutonomousActionAt = now + 6000;
      return;
    }

    runAutonomousAction(agentState, pickAutonomousAction());
    runtime.nextAutonomousActionAt = now + 5000;
  });
}

function runAutonomousAction(targetAgent: AgentState, action: AutonomousAction) {
  const runtime = agentRuntimes.get(targetAgent.id);
  if (!runtime) {
    return;
  }

  logEvent('autonomous_action_predicted', action.label, {
    agentId: targetAgent.id,
    actionId: action.id,
    kind: action.kind,
    availableActions: autonomousActions.map((item) => item.id),
  }, targetAgent);

  if (action.kind === 'wander') {
    const target = getAutonomousMoveTarget(targetAgent, action.id);
    targetAgent.status = 'Patrolling';
    issueMove(targetAgent, target, 'autonomous');
    return;
  }

  if (action.kind === 'message') {
    const recipient = findNearestAgent(targetAgent);
    if (!recipient) {
      runtime.nextAutonomousActionAt = performance.now() + 5000;
      return;
    }

    runtime.pendingMessage = {
      recipientId: recipient.id,
      actionId: action.id,
      text: makeAutonomousMessageText(targetAgent, recipient, action.id),
    };

    const target = getAgentApproachPoint(targetAgent, recipient);
    targetAgent.status = 'Patrolling';
    logEvent('message_route_started', `${targetAgent.callsign} is walking to ${recipient.callsign}`, {
      actionId: action.id,
      recipientId: recipient.id,
      message: runtime.pendingMessage.text,
    }, targetAgent);
    issueMove(targetAgent, target, 'autonomous');
    return;
  }

  if (action.kind === 'scan') {
    targetAgent.status = 'Scanning';
    if (targetAgent.id === agent.id) {
      scanPulse = 1.4;
    }
    targetAgent.energy = Math.max(0, targetAgent.energy - 1);
    playAgentAnimation('Wave', targetAgent);
    window.setTimeout(() => {
      if (targetAgent.status === 'Scanning') {
        targetAgent.status = 'Idle';
        playAgentAnimation('Idle', targetAgent);
        persistAgent(targetAgent);
        if (targetAgent.id === agent.id) {
          renderHud();
        }
      }
    }, 1100);
  }

  if (action.kind === 'observe') {
    targetAgent.status = 'Holding';
    playAgentAnimation('Idle', targetAgent);
    window.setTimeout(() => {
      if (targetAgent.status === 'Holding') {
        targetAgent.status = 'Idle';
        persistAgent(targetAgent);
        if (targetAgent.id === agent.id) {
          renderHud();
        }
      }
    }, 1200);
  }

  if (action.kind === 'emote') {
    playAgentAnimation(action.id.includes('thumbs') ? 'ThumbsUp' : 'Wave', targetAgent);
    window.setTimeout(() => playAgentAnimation('Idle', targetAgent), 1300);
  }

  if (action.kind === 'report') {
    targetAgent.status = 'Reporting';
    playAgentAnimation('ThumbsUp', targetAgent);
    window.setTimeout(() => {
      if (targetAgent.status === 'Reporting') {
        targetAgent.status = 'Idle';
        playAgentAnimation('Idle', targetAgent);
        persistAgent(targetAgent);
        if (targetAgent.id === agent.id) {
          renderHud();
        }
      }
    }, 1100);
  }

  logToolCall(`autonomous.${action.kind}`, { agentId: targetAgent.id, action }, { accepted: true, status: targetAgent.status }, targetAgent);
  persistAgent(targetAgent);
  logSnapshot(`autonomous_${targetAgent.id}_${action.id}`, targetAgent);
  if (targetAgent.id === agent.id) {
    renderHud();
  }
}

function pickAutonomousAction() {
  const totalWeight = autonomousActions.reduce((sum, action) => sum + action.weight, 0);
  let roll = Math.random() * totalWeight;

  for (const action of autonomousActions) {
    roll -= action.weight;
    if (roll <= 0) {
      return action;
    }
  }

  return autonomousActions[0];
}

function nextAutonomousDecisionTime() {
  return performance.now() + 5000 + Math.random() * 12000;
}

function getAutonomousMoveTarget(targetAgent: AgentState, actionId: string) {
  const current = new THREE.Vector3(targetAgent.position.x, 0, targetAgent.position.z);
  const directionMap: Record<string, THREE.Vector3> = {
    wander_short_left: new THREE.Vector3(-4, 0, 1),
    wander_short_right: new THREE.Vector3(4, 0, -1),
    wander_north: new THREE.Vector3(0, 0, -7),
    wander_south: new THREE.Vector3(0, 0, 7),
    wander_east: new THREE.Vector3(7, 0, 0),
    wander_west: new THREE.Vector3(-7, 0, 0),
    wander_diagonal_ne: new THREE.Vector3(6, 0, -6),
    wander_diagonal_sw: new THREE.Vector3(-6, 0, 6),
    wander_to_path: new THREE.Vector3(THREE.MathUtils.clamp(-targetAgent.position.x * 0.45, -8, 8), 0, THREE.MathUtils.clamp(-targetAgent.position.z * 0.45, -8, 8)),
    wander_to_flowers: new THREE.Vector3(8, 0, -5),
    wander_near_tree: new THREE.Vector3(-10, 0, 8),
    wander_small_loop: new THREE.Vector3(5, 0, 4),
    wander_open_space: new THREE.Vector3(0, 0, 0),
  };

  const offset = directionMap[actionId] ?? new THREE.Vector3(randomRange(Math.random, -6, 6), 0, randomRange(Math.random, -6, 6));
  const target = current.add(offset);
  return getClearNavigablePoint(targetAgent.position, target);
}

function findNearestAgent(sourceAgent: AgentState): AgentState | null {
  let nearest: AgentState | null = null;
  let nearestDistance = Number.POSITIVE_INFINITY;

  for (const candidate of agents) {
    if (candidate.id === sourceAgent.id) {
      continue;
    }

    const distance = Math.hypot(candidate.position.x - sourceAgent.position.x, candidate.position.z - sourceAgent.position.z);
    if (distance < nearestDistance) {
      nearest = candidate;
      nearestDistance = distance;
    }
  }

  return nearest;
}

function getAgentApproachPoint(sourceAgent: AgentState, recipient: AgentState) {
  const dx = sourceAgent.position.x - recipient.position.x;
  const dz = sourceAgent.position.z - recipient.position.z;
  const length = Math.hypot(dx, dz) || 1;
  const standOff = 1.35;

  return getClearNavigablePoint(sourceAgent.position, new THREE.Vector3(
    THREE.MathUtils.clamp(recipient.position.x + (dx / length) * standOff, -WALK_LIMIT, WALK_LIMIT),
    0,
    THREE.MathUtils.clamp(recipient.position.z + (dz / length) * standOff, -WALK_LIMIT, WALK_LIMIT),
  ));
}

function makeAutonomousMessageText(sender: AgentState, recipient: AgentState, actionId: string) {
  if (actionId === 'message_status_ping') {
    return `Status ping from ${sender.callsign}: energy ${Math.round(sender.energy)}%, position ${formatPosition(sender.position)}.`;
  }

  if (actionId === 'message_task_hint') {
    return `${sender.callsign} suggests checking the meadow boundary near ${formatPosition(recipient.position)}.`;
  }

  return `${sender.callsign} says: syncing local context with ${recipient.callsign}.`;
}

function deliverPendingMessage(sender: AgentState) {
  const runtime = agentRuntimes.get(sender.id);
  const pending = runtime?.pendingMessage;
  if (!runtime || !pending) {
    return false;
  }

  const recipient = agents.find((item) => item.id === pending.recipientId);
  runtime.pendingMessage = null;

  if (!recipient) {
    logEvent('message_delivery_failed', 'Message recipient no longer exists', pending, sender);
    return true;
  }

  const recipientRuntime = agentRuntimes.get(recipient.id);
  faceAgentsTowardEachOther(sender, recipient);
  spawnMessageFlightEffect(sender, recipient, pending.text);

  recipient.status = 'Holding';
  playAgentAnimation('Wave', sender);
  playAgentAnimation('Yes', recipient);

  window.setTimeout(() => {
    if (recipient.status === 'Holding') {
      recipient.status = 'Idle';
      playAgentAnimation('Idle', recipient);
      persistAgent(recipient);
      if (recipient.id === agent.id) {
        renderHud();
      }
    }
  }, 1200);

  const message = {
    from: sender.callsign,
    text: `To ${recipient.callsign}: ${pending.text}`,
    channel: 'global',
  } satisfies ChatMessage;

  chatMessages.push(message);
  logChatMessage(message, sender);
  logEvent('message_delivered', `${sender.callsign} delivered a message to ${recipient.callsign}`, {
    recipientId: recipient.id,
    actionId: pending.actionId,
    message: pending.text,
  }, sender);
  logEvent('message_received', `${recipient.callsign} received a message from ${sender.callsign}`, {
    senderId: sender.id,
    actionId: pending.actionId,
    message: pending.text,
  }, recipient);
  logToolCall('autonomous.message', {
    senderId: sender.id,
    recipientId: recipient.id,
    actionId: pending.actionId,
  }, {
    delivered: true,
    message: pending.text,
  }, sender);

  persistAgent(sender);
  persistAgent(recipient);
  logSnapshot(`message_delivered_${sender.id}`, sender);
  logSnapshot(`message_received_${recipient.id}`, recipient);
  renderChat();

  if (recipientRuntime) {
    recipientRuntime.nextAutonomousActionAt = performance.now() + 5000;
  }

  return true;
}

function faceAgentsTowardEachOther(firstAgent: AgentState, secondAgent: AgentState) {
  const firstRuntime = agentRuntimes.get(firstAgent.id);
  const secondRuntime = agentRuntimes.get(secondAgent.id);

  if (firstRuntime) {
    firstRuntime.object.lookAt(secondAgent.position.x, firstRuntime.object.position.y, secondAgent.position.z);
  }

  if (secondRuntime) {
    secondRuntime.object.lookAt(firstAgent.position.x, secondRuntime.object.position.y, firstAgent.position.z);
  }
}

function spawnMessageFlightEffect(sender: AgentState, recipient: AgentState, text: string) {
  const senderRuntime = agentRuntimes.get(sender.id);
  const recipientRuntime = agentRuntimes.get(recipient.id);
  if (!senderRuntime || !recipientRuntime) {
    return;
  }

  const from = senderRuntime.object.position.clone().add(new THREE.Vector3(0, 2.35, 0));
  const to = recipientRuntime.object.position.clone().add(new THREE.Vector3(0, 2.35, 0));
  const sprite = createMessageSprite(shortenMessageText(text));
  sprite.position.copy(from);
  sprite.scale.set(1.9, 0.48, 1);
  worldGroup.add(sprite);

  messageFlightEffects.push({
    sprite,
    from,
    to,
    age: 0,
    duration: 3.8,
  });
}

function shortenMessageText(text: string) {
  const normalized = text.replace(/\s+/g, ' ').trim();
  return normalized.length > 34 ? `${normalized.slice(0, 31)}...` : normalized;
}

function createMessageSprite(text: string) {
  const textureCanvas = document.createElement('canvas');
  textureCanvas.width = 512;
  textureCanvas.height = 128;
  const context = textureCanvas.getContext('2d');

  if (!context) {
    return new THREE.Sprite();
  }

  context.fillStyle = 'rgba(245, 250, 255, 0.9)';
  context.roundRect(14, 24, 484, 70, 28);
  context.fill();
  context.strokeStyle = 'rgba(70, 242, 188, 0.72)';
  context.lineWidth = 4;
  context.stroke();
  context.fillStyle = 'rgba(17, 35, 32, 0.88)';
  context.font = '800 28px Trebuchet MS';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, 256, 60, 448);

  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
    }),
  );
}

function updateEffects(delta: number) {
  for (let index = messageFlightEffects.length - 1; index >= 0; index -= 1) {
    const effect = messageFlightEffects[index];
    effect.age += delta;
    const progress = THREE.MathUtils.clamp(effect.age / effect.duration, 0, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    const arc = Math.sin(progress * Math.PI) * 1.05;

    effect.sprite.position.lerpVectors(effect.from, effect.to, eased);
    effect.sprite.position.y += arc;
    effect.sprite.scale.setScalar(1 + Math.sin(progress * Math.PI) * 0.22);
    effect.sprite.scale.x *= 3.95;

    const material = effect.sprite.material as THREE.SpriteMaterial;
    material.opacity = progress < 0.82 ? 1 : Math.max(0, 1 - (progress - 0.82) / 0.18);

    if (progress >= 1) {
      worldGroup.remove(effect.sprite);
      material.map?.dispose();
      material.dispose();
      messageFlightEffects.splice(index, 1);
    }
  }

  mistLayers.forEach((mist, index) => {
    mist.rotation.z += mist.userData.drift;
    mist.position.x += Math.sin(clock.elapsedTime * 0.08 + index) * delta * 0.035;
    mist.position.z += Math.cos(clock.elapsedTime * 0.07 + index * 1.7) * delta * 0.028;
    const material = mist.material as THREE.MeshBasicMaterial;
    material.opacity = mist.userData.baseOpacity * 0.34 * (0.55 + Math.sin(clock.elapsedTime * 0.22 + index) * 0.18);
  });

  electricFenceMaterials.forEach((material, index) => {
    const pulse = 0.48 + Math.sin(clock.elapsedTime * 4.2 + index * 0.9) * 0.16;
    material.opacity = index % 2 === 0 ? pulse : pulse * 0.72;
  });

  portalGlowMaterials.forEach((material, index) => {
    material.opacity = (index === 1 ? 0.14 : 0.56) + Math.sin(clock.elapsedTime * 2.4 + index * 1.2) * (index === 1 ? 0.06 : 0.18);
  });

  greekWaterMaterials.forEach((material) => {
    material.uniforms.uTime.value = clock.elapsedTime;
  });

  portalFloaters.forEach((floater, index) => {
    floater.position.y = floater.userData.baseY + Math.sin(clock.elapsedTime * 1.5 + floater.userData.phase) * 0.16;
    floater.rotation.y += delta * (0.7 + index * 0.08);
    floater.rotation.x += delta * 0.36;
  });

  updateMoonRovers(delta);
  updateMoonCargoPods(delta);
  updateMoonAirlocks(delta);
  updateRunnerRoom(delta);
  updateSimulationRoom(delta);

  selectionRing.visible = selected;
  selectionRing.position.x = agentObject.position.x;
  selectionRing.position.y = agentObject.position.y + 0.04;
  selectionRing.position.z = agentObject.position.z;
  selectionRing.rotation.z += delta * 1.8;

  scanRing.position.x = agentObject.position.x;
  scanRing.position.y = agentObject.position.y + 0.08;
  scanRing.position.z = agentObject.position.z;

  if (scanPulse > 0) {
    scanPulse = Math.max(0, scanPulse - delta);
    const progress = 1 - scanPulse / 1.4;
    const scale = 1 + progress * 3.4;
    scanRing.scale.setScalar(scale);
    const material = scanRing.material as THREE.MeshBasicMaterial;
    material.opacity = Math.max(0, 0.55 * (1 - progress));
  }

  if (moveMarker.visible) {
    moveMarker.rotation.z -= delta * 2.4;
    const material = moveMarker.material as THREE.MeshBasicMaterial;
    material.opacity = 0.72 + Math.sin(clock.elapsedTime * 5.4) * 0.2;

    const coreMaterial = moveMarkerCore.material as THREE.MeshBasicMaterial;
    coreMaterial.opacity = 0.48 + Math.sin(clock.elapsedTime * 7.2) * 0.18;
    moveMarkerCore.scale.setScalar(0.94 + Math.sin(clock.elapsedTime * 6.2) * 0.08);

    const beaconMaterial = moveMarkerBeacon.material as THREE.MeshBasicMaterial;
    beaconMaterial.opacity = 0.32 + Math.sin(clock.elapsedTime * 4.6) * 0.14;
    moveMarkerBeacon.scale.y = 0.82 + Math.sin(clock.elapsedTime * 4.6) * 0.12;
  }

  if (moveMarkerPulse > 0) {
    moveMarkerPulse = Math.max(0, moveMarkerPulse - delta);
    const progress = 1 - moveMarkerPulse / 0.9;
    moveMarkerPulseRing.visible = moveMarker.visible;
    moveMarkerPulseRing.scale.setScalar(1 + progress * 3.2);
    const pulseMaterial = moveMarkerPulseRing.material as THREE.MeshBasicMaterial;
    pulseMaterial.opacity = Math.max(0, 0.92 * (1 - progress));
  } else {
    moveMarkerPulseRing.visible = false;
  }

  if (objectInspectMarker.visible) {
    objectInspectMarker.rotation.z += delta * 2.8;
    objectInspectMarker.scale.setScalar(0.92 + Math.sin(clock.elapsedTime * 5.6) * 0.08);
    const material = objectInspectMarker.material as THREE.MeshBasicMaterial;
    material.opacity = 0.68 + Math.sin(clock.elapsedTime * 4.8) * 0.18;
  }
}

function setMoveMarkerPosition(position: Position, triggerPulse = false) {
  const markerY = position.y + 0.08;
  moveMarker.position.set(position.x, markerY, position.z);
  moveMarkerCore.position.set(position.x, markerY + 0.01, position.z);
  moveMarkerPulseRing.position.set(position.x, markerY + 0.02, position.z);
  moveMarkerBeacon.position.set(position.x, position.y + 0.72, position.z);
  moveMarker.visible = true;
  moveMarkerCore.visible = true;
  moveMarkerBeacon.visible = true;
  if (triggerPulse) {
    moveMarkerPulse = 0.9;
    moveMarkerPulseRing.scale.setScalar(1);
    moveMarkerPulseRing.visible = true;
  }
}

function hideMoveMarker() {
  moveMarker.visible = false;
  moveMarkerCore.visible = false;
  moveMarkerPulseRing.visible = false;
  moveMarkerBeacon.visible = false;
  moveMarkerPulse = 0;
}

function updateMoonRovers(delta: number) {
  if (activeLocation !== 'moon') {
    return;
  }

  moonRovers.forEach((rover, roverIndex) => {
    if (rover.route.length < 2) {
      return;
    }

    if (hosted) {
      // Reconstruct the closed route from the world epoch, including time spent asleep.
      const lengths = rover.route.map((point, i) => point.distanceTo(rover.route[(i+1) % rover.route.length]));
      let travel = (clock.elapsedTime * rover.speed) % lengths.reduce((sum, n) => sum + n, 0);
      for (const [i, length] of lengths.entries()) {
        if (travel > length) { travel -= length; continue; }
        const a = rover.route[i], b = rover.route[(i + 1) % rover.route.length];
        const x = THREE.MathUtils.lerp(a.x,b.x,travel/length), z = THREE.MathUtils.lerp(a.y,b.y,travel/length);
        rover.object.position.set(x, getWalkableHeightAt(x,z), z);
        rover.object.rotation.y = Math.atan2(b.x-a.x,b.y-a.y) - Math.PI / 2;
        rover.collider.x = x;
        rover.collider.z = z;
        break;
      }
      return;
    }
    const target = rover.route[rover.routeIndex];
    const position = rover.object.position;
    const dx = target.x - position.x;
    const dz = target.y - position.z;
    const distance = Math.hypot(dx, dz);

    if (distance < 0.5) {
      rover.routeIndex = (rover.routeIndex + 1) % rover.route.length;
      return;
    }

    const step = Math.min(distance, rover.speed * delta);
    const nx = dx / distance;
    const nz = dz / distance;
    const previewX = position.x + nx * step;
    const previewZ = position.z + nz * step;
    if (!isRouteSegmentClear(position.x, position.z, previewX, previewZ, rover.collider.radius + 0.12, rover.collider)) {
      rover.routeIndex = (rover.routeIndex + 1) % rover.route.length;
      return;
    }

    position.x += nx * step;
    position.z += nz * step;
    position.y = getWalkableHeightAt(position.x, position.z) + Math.sin(clock.elapsedTime * 3.2 + roverIndex) * 0.015;
    rover.object.rotation.y = Math.atan2(nx, nz) - Math.PI / 2;
    rover.collider.x = position.x;
    rover.collider.z = position.z;

    rover.object.traverse((child) => {
      if (child.userData.isMoonRoverWheel) {
        child.rotation.y -= (step / Math.max(0.1, 0.26 * rover.scale)) * 0.9;
      }
    });
  });
}

function updateMoonCargoPods(delta: number) {
  if (activeLocation !== 'moon') {
    return;
  }

  moonCargoPods.forEach((pod) => {
    const launchCycleSeconds = 18;
    const railPhase = 0.46;
    const cycle = ((clock.elapsedTime + pod.phase) % launchCycleSeconds) / launchCycleSeconds;
    if (cycle < railPhase) {
      const railProgress = cycle / railPhase;
      const eased = railProgress ** 1.45;
      if (pod.curve) {
        const point = pod.curve.getPoint(eased);
        const tangent = pod.curve.getTangent(eased);
        pod.object.position.copy(point);
        pod.object.position.y += 0.42;
        pod.object.rotation.set(0, Math.atan2(tangent.x, tangent.z) - Math.PI / 2, 0);
      } else {
        pod.object.position.lerpVectors(pod.start, pod.end, eased);
        pod.object.position.y += 0.42;
        pod.object.rotation.set(0, 0, 0);
      }
      pod.lastPosition.copy(pod.object.position);
      pod.object.scale.setScalar(1.36 + railProgress * 0.2);
      return;
    }

    const launchProgress = (cycle - railPhase) / (1 - railPhase);
    const finalRailTangent = pod.curve?.getTangent(1) ?? new THREE.Vector3(1, 0.25, 0);
    const launchDirection = finalRailTangent.clone().normalize();
    const distance = launchProgress * 140;
    const previousX = pod.object.position.x;
    const previousZ = pod.object.position.z;
    pod.object.position.copy(pod.end)
      .add(new THREE.Vector3(0, 0.42, 0))
      .addScaledVector(launchDirection, distance);
    const launchDx = pod.object.position.x - previousX;
    const launchDz = pod.object.position.z - previousZ;
    if (Math.hypot(launchDx, launchDz) > 0.001) {
      pod.object.rotation.set(0, Math.atan2(launchDx, launchDz) - Math.PI / 2, 0);
    }
    pod.object.scale.setScalar(1.56);
    pod.lastPosition.copy(pod.object.position);
  });
}

function updateMoonAirlocks(delta: number) {
  if (activeLocation !== 'moon') {
    return;
  }

  moonAirlocks.forEach((airlock) => {
    let nearestOuter = Number.POSITIVE_INFINITY;
    let nearestInner = Number.POSITIVE_INFINITY;
    let nearestChamber = Number.POSITIVE_INFINITY;
    const occupants = hosted ? [agentObject, ...peers.values()] : agents;
    occupants.forEach((agentState) => {
      nearestOuter = Math.min(nearestOuter, Math.hypot(agentState.position.x - airlock.worldOuter.x, agentState.position.z - airlock.worldOuter.z));
      nearestInner = Math.min(nearestInner, Math.hypot(agentState.position.x - airlock.worldInner.x, agentState.position.z - airlock.worldInner.z));
      nearestChamber = Math.min(nearestChamber, Math.hypot(agentState.position.x - airlock.worldChamber.x, agentState.position.z - airlock.worldChamber.z));
    });

    const agentInChamber = nearestChamber < 3.2;
    const openOuter = !agentInChamber && nearestOuter < 3.4 && nearestOuter <= nearestInner;
    const openInner = agentInChamber || (nearestInner < 3.4 && nearestInner < nearestOuter);
    const outerTarget = airlock.outerBaseZ + (openOuter ? airlock.openOffset : 0);
    const innerTarget = airlock.innerBaseZ + (openInner ? -airlock.openOffset : 0);
    airlock.outerDoor.position.z = THREE.MathUtils.damp(airlock.outerDoor.position.z, outerTarget, 8, delta);
    airlock.innerDoor.position.z = THREE.MathUtils.damp(airlock.innerDoor.position.z, innerTarget, 8, delta);
    setAirlockLampState(airlock.outerLampMaterial, airlock.outerLight, openOuter);
    setAirlockLampState(airlock.innerLampMaterial, airlock.innerLight, openInner);
  });
}

function setAirlockLampState(material: THREE.MeshBasicMaterial, light: THREE.PointLight, open: boolean) {
  const color = open ? 0x46f2bc : 0xff4f62;
  material.color.setHex(color);
  light.color.setHex(color);
  light.intensity = open ? 1.1 : 0.72;
}

function updateCameraControls(delta: number) {
  if (activeLocation === 'runner') {
    updateRunnerAgentControls(delta);
    updateRunnerCameraControls(delta);
    return;
  }

  const edgeMargin = 28;
  if (pointerInsideCanvas && !pointerDownState && activeTouches.size === 0) {
    const edgeX =
      lastPointer.x <= edgeMargin
        ? -1 + lastPointer.x / edgeMargin
        : lastPointer.x >= gameCanvas.clientWidth - edgeMargin
          ? 1 - (gameCanvas.clientWidth - lastPointer.x) / edgeMargin
          : 0;
    const edgeZ =
      lastPointer.y <= edgeMargin
        ? -1 + lastPointer.y / edgeMargin
        : lastPointer.y >= window.innerHeight - edgeMargin
          ? 1 - (window.innerHeight - lastPointer.y) / edgeMargin
          : 0;

    if (edgeX !== 0 || edgeZ !== 0) {
      const length = Math.hypot(edgeX, edgeZ);
      const speed = 17 * delta * Math.min(1, length);
      panCameraByWorldDelta((edgeX / length) * speed, (edgeZ / length) * speed);
    }
  }

  const panSpeed = 12 * delta;
  tempForward.set(Math.sin(cameraRotation), 0, Math.cos(cameraRotation));
  tempRight.set(Math.cos(cameraRotation), 0, -Math.sin(cameraRotation));

  const comboFlyForward = keys.has('q') && keys.has('s');
  const comboFlyBackward = keys.has('e') && keys.has('s');
  const sUsedByFlyCombo = comboFlyForward || comboFlyBackward;
  const flySpeed = 18 * delta;

  if (comboFlyForward) setCameraDistance(cameraOffset.length() - flySpeed);
  if (comboFlyBackward) setCameraDistance(cameraOffset.length() + flySpeed);

  if (keys.has('arrowup') || keys.has('w')) cameraTarget.addScaledVector(tempForward, -panSpeed);
  if (keys.has('arrowdown') || (keys.has('s') && !sUsedByFlyCombo)) cameraTarget.addScaledVector(tempForward, panSpeed);
  if (keys.has('arrowleft') || keys.has('a')) cameraTarget.addScaledVector(tempRight, -panSpeed);
  if (keys.has('arrowright') || keys.has('d')) cameraTarget.addScaledVector(tempRight, panSpeed);
  if (keys.has('q') && !comboFlyForward) cameraRotation += delta * 1.2;
  if (keys.has('e') && !comboFlyBackward) cameraRotation -= delta * 1.2;

  cameraTarget.x = THREE.MathUtils.clamp(cameraTarget.x, -WORLD_LIMIT, WORLD_LIMIT);
  cameraTarget.z = THREE.MathUtils.clamp(cameraTarget.z, -WORLD_LIMIT, WORLD_LIMIT);
  updateCamera();
}

function updateRunnerAgentControls(delta: number) {
  const runtime = agentRuntimes.get(agent.id);
  if (!runtime || runnerWinnerId) {
    return;
  }

  const moveX = (keys.has('arrowright') || keys.has('d') ? 1 : 0) - (keys.has('arrowleft') || keys.has('a') ? 1 : 0);
  const moveZ = (keys.has('arrowdown') || keys.has('s') ? 1 : 0) - (keys.has('arrowup') || keys.has('w') ? 1 : 0);
  if (hosted) {
    const moving = !!(moveX || moveZ);
    if ((moving && performance.now() >= runnerInputAt) || (!moving && followingRunner)) {
      roomConnection?.update(agent.position.x + moveX * 3.4, agent.position.z + moveZ * 4.6);
      runnerInputAt = performance.now() + 80;
      followingRunner = moving;
    }
    return;
  }
  if (moveX === 0 && moveZ === 0) {
    if (agent.status === 'Moving') {
      agent.status = 'Idle';
      renderHud();
    }
    return;
  }

  agent.destination = null;
  runtime.userControlUntil = performance.now() + 10000;
  runtime.object.position.x = THREE.MathUtils.clamp(
    runtime.object.position.x + moveX * RUNNER_ROOM_CONFIG.lateralSpeed * delta,
    -RUNNER_ROOM_CONFIG.laneLimit,
    RUNNER_ROOM_CONFIG.laneLimit,
  );
  runtime.object.position.z = THREE.MathUtils.clamp(
    runtime.object.position.z + moveZ * RUNNER_ROOM_CONFIG.forwardSpeed * delta,
    -RUNNER_ROOM_CONFIG.trackLimit,
    RUNNER_ROOM_CONFIG.trackLimit,
  );
  runtime.object.position.y = getWalkableHeightAt(runtime.object.position.x, runtime.object.position.z);
  if (moveX !== 0 || moveZ !== 0) {
    runtime.object.rotation.y = Math.atan2(moveX, moveZ);
  }
  agent.position = vectorToPosition(runtime.object.position);
  if (agent.status !== 'Moving') {
    agent.status = 'Moving';
    renderHud();
  }
}

function updateRunnerCameraControls(delta: number) {
  cameraRotation = THREE.MathUtils.damp(cameraRotation, RUNNER_ROOM_CONFIG.cameraRotation, RUNNER_ROOM_CONFIG.cameraLag, delta);
  cameraPitch = THREE.MathUtils.damp(cameraPitch, RUNNER_ROOM_CONFIG.cameraPitch, RUNNER_ROOM_CONFIG.cameraLag, delta);
  setCameraDistance(THREE.MathUtils.damp(cameraOffset.length(), RUNNER_ROOM_CONFIG.cameraDistance, RUNNER_ROOM_CONFIG.cameraLag, delta));
  updateRunnerCameraTarget(1 - Math.exp(-RUNNER_ROOM_CONFIG.cameraLag * delta));
  cameraTarget.x = THREE.MathUtils.clamp(cameraTarget.x, -RUNNER_ROOM_CONFIG.laneLimit, RUNNER_ROOM_CONFIG.laneLimit);
  cameraTarget.z = THREE.MathUtils.clamp(cameraTarget.z, -RUNNER_ROOM_CONFIG.trackLimit, RUNNER_ROOM_CONFIG.trackLimit);
  updateCamera();
}

function updateSimulationRoom(delta: number) {
  if (!getSimulationRoomConfig(activeLocation)) {
    return;
  }

  const elapsed = clock.elapsedTime;
  simulationMotionObjects.forEach((object, index) => {
    const motion = object.userData.motion;
    if (motion === 'molecule') {
      const velocity = object.userData.velocity as THREE.Vector3;
      const bounds = object.userData.bounds as { x: number; z: number; minY: number; maxY: number };
      if (hosted) {
        const start = object.userData.start ??= object.position.clone();
        const bounce = (v: number, low: number, high: number) => {
          const span = high - low;
          return high - Math.abs(THREE.MathUtils.euclideanModulo(v - low, 2 * span) - span);
        };
        object.position.set(bounce(start.x + velocity.x * elapsed, -bounds.x, bounds.x),
          bounce(start.y + velocity.y * elapsed, bounds.minY, bounds.maxY),
          bounce(start.z + velocity.z * elapsed, -bounds.z, bounds.z));
        return;
      }
      object.position.addScaledVector(velocity, delta);
      if (Math.abs(object.position.x) > bounds.x) {
        velocity.x *= -1;
        object.position.x = THREE.MathUtils.clamp(object.position.x, -bounds.x, bounds.x);
      }
      if (Math.abs(object.position.z) > bounds.z) {
        velocity.z *= -1;
        object.position.z = THREE.MathUtils.clamp(object.position.z, -bounds.z, bounds.z);
      }
      if (object.position.y < bounds.minY || object.position.y > bounds.maxY) {
        velocity.y *= -1;
        object.position.y = THREE.MathUtils.clamp(object.position.y, bounds.minY, bounds.maxY);
      }
      return;
    }

    if (motion === 'brownian') {
      object.position.x = Math.sin(elapsed * 0.78) * 5.4 + Math.sin(elapsed * 1.9) * 1.2;
      object.position.z = Math.cos(elapsed * 0.64) * 4.2 + Math.sin(elapsed * 1.27) * 1.7;
      object.position.y = 2.15 + Math.sin(elapsed * 2.2) * 0.2;
      return;
    }

    if (motion === 'orbit') {
      const radius = Number(object.userData.radius);
      const speed = Number(object.userData.speed);
      const phase = Number(object.userData.phase);
      const angle = elapsed * speed + phase;
      object.position.set(Math.cos(angle) * radius, Number(object.userData.height), Math.sin(angle) * radius);
      return;
    }

    if (motion === 'pulse') {
      const material = object instanceof THREE.Mesh ? object.material : null;
      const pulse = 0.78 + Math.sin(elapsed * 2.8 + Number(object.userData.phase ?? 0)) * 0.18;
      object.scale.setScalar(pulse);
      if (material instanceof THREE.MeshBasicMaterial) {
        material.opacity = Number(object.userData.baseOpacity ?? 0.7) * pulse;
      }
      return;
    }

    if (motion === 'waveRing') {
      const phase = Number(object.userData.phase ?? 0);
      const scale = 0.86 + ((elapsed * 0.28 + phase) % 1) * 0.34;
      object.scale.setScalar(scale);
      if (object instanceof THREE.Mesh && object.material instanceof THREE.MeshBasicMaterial) {
        object.material.opacity = 0.22 * (1.18 - scale);
      }
      return;
    }

    if (motion === 'waveStripe') {
      if (object instanceof THREE.Mesh && object.material instanceof THREE.MeshBasicMaterial) {
        object.material.opacity = 0.05 + Math.max(0, Math.sin(elapsed * 2.6 + Number(object.userData.phase ?? 0))) * 0.2;
      }
      return;
    }

    if (motion === 'decayCell') {
      if (object instanceof THREE.Mesh && object.material instanceof THREE.MeshBasicMaterial) {
        const flash = Math.max(0, Math.sin(elapsed * 3.8 + Number(object.userData.phase ?? 0)) - 0.92) * 9;
        object.material.opacity = object.userData.live ? 0.48 + flash * 0.48 : 0.16 + flash * 0.12;
        object.position.y = 0.32 + flash * 0.9;
      }
      return;
    }

    if (motion === 'pendulum') {
      updatePendulumDraftObject(object as THREE.Group, elapsed);
      return;
    }

    if (motion === 'pendulumGhost') {
      const phase = elapsed * 1.45 + Number(object.userData.phase ?? 0);
      object.position.set(Math.sin(phase) * (8 + index * 0.08), 5.8 + Math.cos(phase * 1.31) * 3.6, Math.cos(phase * 0.73) * 7.2);
      return;
    }

    if (motion === 'fieldLine') {
      if (hosted) object.rotation.y = elapsed * 0.05;
      else object.rotation.y += delta * 0.05;
      if (object instanceof THREE.Line && object.material instanceof THREE.LineBasicMaterial) {
        object.material.opacity = 0.18 + Math.sin(elapsed * 1.4 + Number(object.userData.phase ?? 0)) * 0.08;
      }
    }
  });
}

function updatePendulumDraftObject(group: THREE.Group, elapsed: number) {
  const rod1 = group.getObjectByName('pendulum-rod-1');
  const rod2 = group.getObjectByName('pendulum-rod-2');
  const bob1 = group.getObjectByName('pendulum-bob-1');
  const bob2 = group.getObjectByName('pendulum-bob-2');
  if (!rod1 || !rod2 || !bob1 || !bob2) {
    return;
  }

  const anchor = new THREE.Vector3(0, 14, 0);
  const angle1 = Math.sin(elapsed * 0.9) * 0.95 + Math.sin(elapsed * 0.31) * 0.45;
  const angle2 = Math.cos(elapsed * 1.47) * 1.32 + Math.sin(elapsed * 0.58) * 0.6;
  const first = new THREE.Vector3(Math.sin(angle1) * 8, anchor.y - Math.cos(angle1) * 8, Math.sin(angle1 * 0.43) * 2.2);
  const second = first.clone().add(new THREE.Vector3(Math.sin(angle2) * 7, -Math.cos(angle2) * 7, Math.cos(angle2 * 0.61) * 4.4));

  placeCylinderBetween(rod1, anchor, first);
  placeCylinderBetween(rod2, first, second);
  bob1.position.copy(first);
  bob2.position.copy(second);
}

function placeCylinderBetween(object: THREE.Object3D, start: THREE.Vector3, end: THREE.Vector3) {
  const midpoint = start.clone().add(end).multiplyScalar(0.5);
  const direction = end.clone().sub(start);
  object.position.copy(midpoint);
  object.scale.y = direction.length() / 10;
  object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
}

function updateCamera() {
  const distance = cameraOffset.length();
  const horizontalDistance = Math.cos(cameraPitch) * distance;
  tempRotatedOffset.set(
    Math.sin(cameraRotation) * horizontalDistance,
    Math.sin(cameraPitch) * distance,
    Math.cos(cameraRotation) * horizontalDistance,
  );
  camera.position.copy(cameraTarget).add(tempRotatedOffset);
  camera.lookAt(cameraTarget);
  updateMoonEarthPosition();
  updateCameraFog(distance);
  persistCameraStateThrottled();
}

function updateMoonEarthPosition() {
  if (!moonEarthObject) {
    return;
  }

  moonEarthObject.visible = activeLocation === 'moon';
}

function updateCameraFog(distance: number) {
  if (!(scene.fog instanceof THREE.FogExp2)) {
    return;
  }

  const fade = smoothstep(CAMERA_MAX_DISTANCE * 0.5, CAMERA_MAX_DISTANCE * 0.98, distance);
  const sharpFade = fade ** 4;
  const baseDensity =
    activeLocation === 'moon'
      ? MOON_FOG_BASE_DENSITY
      : activeLocation === 'greece'
        ? GREECE_FOG_BASE_DENSITY
        : getSimulationRoomConfig(activeLocation)
          ? 0.0011
          : MEADOW_FOG_BASE_DENSITY;
  const highDensity =
    activeLocation === 'moon'
      ? MOON_FOG_HIGH_DENSITY
      : activeLocation === 'greece'
        ? GREECE_FOG_HIGH_DENSITY
        : getSimulationRoomConfig(activeLocation)
          ? 0.006
          : MEADOW_FOG_HIGH_DENSITY;
  scene.fog.density = THREE.MathUtils.lerp(baseDensity, highDensity, sharpFade);
}

function handlePointerDown(event: PointerEvent) {
  pointerInsideCanvas = true;
  lastPointer = { x: event.clientX, y: event.clientY };
  gameCanvas.setPointerCapture(event.pointerId);

  if (event.pointerType === 'touch') {
    activeTouches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (activeTouches.size === 2) {
      lastPinchDistance = getTouchDistance();
    }
  }

  pointerDownState = {
    id: event.pointerId,
    button: event.button,
    x: event.clientX,
    y: event.clientY,
    moved: false,
    mode: event.button === 1 || event.button === 2 || event.altKey ? 'rotate' : 'pending',
    startGround: getGroundPoint(event),
  };
}

function handlePointerMove(event: PointerEvent) {
  pointerInsideCanvas = true;
  lastPointer = { x: event.clientX, y: event.clientY };

  if (event.pointerType === 'touch') {
    activeTouches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (activeTouches.size === 2) {
      event.preventDefault();
      const nextDistance = getTouchDistance();
      if (lastPinchDistance > 0) {
        zoomCamera((lastPinchDistance - nextDistance) * 0.045);
      }
      lastPinchDistance = nextDistance;
      return;
    }
  }

  if (!pointerDownState || pointerDownState.id !== event.pointerId) {
    return;
  }

  const dx = event.clientX - pointerDownState.x;
  const dy = event.clientY - pointerDownState.y;
  const distance = Math.hypot(dx, dy);

  if (distance > 5) {
    pointerDownState.moved = true;
    if (pointerDownState.mode === 'pending') {
      pointerDownState.mode = event.shiftKey ? 'rotate' : 'pan';
    }
  }

  if (!pointerDownState.moved) {
    return;
  }

  if (activeLocation === 'runner') {
    event.preventDefault();
    return;
  }

  event.preventDefault();

  if (pointerDownState.mode === 'rotate') {
    cameraRotation -= dx * 0.006;
    cameraPitch = THREE.MathUtils.clamp(cameraPitch + dy * 0.004, 0.36, 1.08);
    pointerDownState.x = event.clientX;
    pointerDownState.y = event.clientY;
    updateCamera();
    return;
  }

  if (pointerDownState.mode === 'pan') {
    const ground = getGroundPoint(event);
    if (ground && pointerDownState.startGround) {
      const delta = pointerDownState.startGround.clone().sub(ground);
      cameraTarget.add(delta);
      cameraTarget.x = THREE.MathUtils.clamp(cameraTarget.x, -WORLD_LIMIT, WORLD_LIMIT);
      cameraTarget.z = THREE.MathUtils.clamp(cameraTarget.z, -WORLD_LIMIT, WORLD_LIMIT);
      updateCamera();
    }
  }
}

function handlePointerUp(event: PointerEvent) {
  lastPointer = { x: event.clientX, y: event.clientY };
  gameCanvas.releasePointerCapture(event.pointerId);

  if (event.pointerType === 'touch') {
    activeTouches.delete(event.pointerId);
    lastPinchDistance = activeTouches.size === 2 ? getTouchDistance() : 0;
  }

  if (!pointerDownState || pointerDownState.id !== event.pointerId) {
    return;
  }

  const wasClick = !pointerDownState.moved;
  const button = pointerDownState.button;
  pointerDownState = null;

  if (!wasClick) {
    return;
  }

  if (isDevTerminalInspectMode()) {
    if (button === 0 || event.pointerType === 'touch') {
      inspectWorldObjectAt(event);
      return;
    }
  }

  if (button === 0 || event.pointerType === 'touch') {
    const hitAgent = getHitAgent(event);
    selected = Boolean(hitAgent);
    if (selected) {
      setSelectedAgent(hitAgent!.id);
      addAgentReply('Selected and listening.');
      logEvent('agent_selected', 'Agent selected by pointer', { pointer: { x: event.clientX, y: event.clientY } });
      const runtime = agentRuntimes.get(agent.id);
      if (runtime) {
        runtime.userControlUntil = performance.now() + 10000;
      }
    } else {
      const point = getGroundPoint(event);
      if (point) {
        issueMove(agent, point, 'user');
      }
    }
    renderHud();
    return;
  }

  if (button === 2) {
    const point = getGroundPoint(event);
    if (point) {
      issueMove(agent, point, 'user');
    }
  }
}

function handlePointerCancel(event: PointerEvent) {
  if (event.pointerType === 'touch') {
    activeTouches.delete(event.pointerId);
    lastPinchDistance = 0;
  }

  if (pointerDownState?.id === event.pointerId) {
    pointerDownState = null;
  }
}

function resetPointerTracking() {
  pointerDownState = null;
  activeTouches.clear();
  lastPinchDistance = 0;
  keys.clear();
}

function getKeyboardControlKey(event: KeyboardEvent) {
  const physicalKeyMap: Record<string, string> = {
    KeyW: 'w',
    KeyA: 'a',
    KeyS: 's',
    KeyD: 'd',
    KeyQ: 'q',
    KeyE: 'e',
  };

  return physicalKeyMap[event.code] ?? event.key.toLowerCase();
}

function handleKeyDown(event: KeyboardEvent) {
  const tag = document.activeElement?.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea') {
    if (event.key === 'Escape') {
      (document.activeElement as HTMLElement).blur();
    }
    return;
  }

  const key = getKeyboardControlKey(event);
  keys.add(key);

  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd', 'q', 'e'].includes(key)) {
    event.preventDefault();
  }

  if (key === '1') {
    runCommand('select');
  }
  if (key === ' ') {
    event.preventDefault();
    runCommand('focus');
  }
  if (key === 'p') {
    runCommand('patrol');
  }
  if (key === 'c') {
    if (hosted) {
      setChatCollapsed(false);
      chatInputEl?.focus();
      return;
    }
    runCommand('agent-chat');
  }
  if (key === 'm') {
    setTool('move');
  }
  if (key === 'f') {
    setTool('scan');
    runTool('scan');
  }
  if (key === 'h') {
    setTool('hold');
    runTool('hold');
  }
  if (key === 'r') {
    setTool('report');
    runTool('report');
  }
}

function handleKeyUp(event: KeyboardEvent) {
  keys.delete(getKeyboardControlKey(event));
}

function handleResize() {
  const width = hosted ? gameCanvas.clientWidth : window.innerWidth;
  const height = hosted ? gameCanvas.clientHeight : window.innerHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, !hosted);
}

function handleWheel(event: WheelEvent) {
  event.preventDefault();
  if (event.shiftKey) {
    cameraRotation -= event.deltaY * 0.004;
    updateCamera();
    return;
  }

  if (event.altKey) {
    cameraPitch = THREE.MathUtils.clamp(cameraPitch + event.deltaY * 0.002, 0.36, 1.08);
    updateCamera();
    return;
  }

  if (Math.abs(event.deltaX) > Math.abs(event.deltaY) * 0.4) {
    panCameraByWorldDelta(event.deltaX * 0.018, 0);
  }

  const currentDistance = cameraOffset.length();
  const scale = currentDistance < 16 ? 0.006 : 0.012;
  zoomCamera(event.deltaY * scale);
}

function zoomCamera(delta: number) {
  setCameraDistance(cameraOffset.length() + delta);
  updateCamera();
}

function setCameraDistance(distance: number) {
  cameraOffset.setLength(THREE.MathUtils.clamp(distance, CAMERA_MIN_DISTANCE, CAMERA_MAX_DISTANCE));
}

function panCameraByWorldDelta(x: number, z: number) {
  tempForward.set(Math.sin(cameraRotation), 0, Math.cos(cameraRotation));
  tempRight.set(Math.cos(cameraRotation), 0, -Math.sin(cameraRotation));
  cameraTarget.addScaledVector(tempRight, x);
  cameraTarget.addScaledVector(tempForward, z);
  cameraTarget.x = THREE.MathUtils.clamp(cameraTarget.x, -WORLD_LIMIT, WORLD_LIMIT);
  cameraTarget.z = THREE.MathUtils.clamp(cameraTarget.z, -WORLD_LIMIT, WORLD_LIMIT);
  updateCamera();
}

function getTouchDistance() {
  const touches = Array.from(activeTouches.values());
  if (touches.length < 2) {
    return 0;
  }

  return Math.hypot(touches[0].x - touches[1].x, touches[0].y - touches[1].y);
}

function getGroundPoint(event: PointerEvent) {
  pointer.x = (event.clientX / gameCanvas.clientWidth) * 2 - 1;
  pointer.y = -(event.clientY / gameCanvas.clientHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);

  const hit = raycaster.ray.intersectPlane(groundPlane, pointerWorld);
  if (!hit) {
    return null;
  }

  return pointerWorld.clone();
}

function getHitAgent(event: PointerEvent) {
  pointer.x = (event.clientX / gameCanvas.clientWidth) * 2 - 1;
  pointer.y = -(event.clientY / gameCanvas.clientHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);

  const hits = Array.from(agentRuntimes.entries())
    .map(([agentId, runtime]) => ({
      agentId,
      intersections: raycaster.intersectObject(runtime.object, true),
    }))
    .filter((item) => item.intersections.length > 0)
    .sort((a, b) => a.intersections[0].distance - b.intersections[0].distance);

  if (!hits[0]) {
    return null;
  }

  return agents.find((item) => item.id === hits[0].agentId) ?? null;
}

function isDevTerminalInspectMode() {
  return Boolean(devTerminalPanelEl && !devTerminalPanelEl.classList.contains('is-hidden'));
}

function inspectWorldObjectAt(event: PointerEvent) {
  pointer.x = (event.clientX / gameCanvas.clientWidth) * 2 - 1;
  pointer.y = -(event.clientY / gameCanvas.clientHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);

  const intersections = raycaster
    .intersectObjects(environmentGroup.children, true)
    .filter((hit) => hit.object.visible && hit.object !== floor && hit.object !== grassNoise);

  if (!intersections[0]) {
    clearInspectedWorldObject();
    appendDevTerminalOutput('[inspect] No world object hit.\n');
    return;
  }

  const hit = intersections[0];
  inspectedObject = {
    object: hit.object,
    point: hit.point.clone(),
    distance: hit.distance,
  };
  objectInspectMarker.position.set(hit.point.x, hit.point.y + 0.08, hit.point.z);
  objectInspectMarker.visible = true;
  appendDevTerminalOutput(`${formatInspectedObject(hit.object, hit.point, hit.distance)}\n`);
}

function clearInspectedWorldObject() {
  inspectedObject = null;
  objectInspectMarker.visible = false;
}

function formatInspectedObject(object: THREE.Object3D, point: THREE.Vector3, distance: number) {
  const chain = getObjectNameChain(object);
  const geometry = object instanceof THREE.Mesh && object.geometry ? object.geometry.type : object.type;
  return [
    '[inspect]',
    `object: ${object.name || '(unnamed)'}`,
    `chain: ${chain}`,
    `type: ${object.type}`,
    `geometry: ${geometry}`,
    `worldPoint: ${formatVector3(point)}`,
    `objectWorldPosition: ${formatVector3(object.getWorldPosition(tempInspectPosition))}`,
    `distance: ${distance.toFixed(2)}`,
  ].join('\n');
}

function getObjectNameChain(object: THREE.Object3D) {
  const names: string[] = [];
  let current: THREE.Object3D | null = object;
  while (current && current !== scene) {
    if (current.name) {
      names.unshift(current.name);
    }
    current = current.parent;
  }

  return names.length > 0 ? names.join(' > ') : '(unnamed hierarchy)';
}

function formatVector3(vector: THREE.Vector3) {
  return `(${vector.x.toFixed(2)}, ${vector.y.toFixed(2)}, ${vector.z.toFixed(2)})`;
}

function issueMove(targetAgent: AgentState, point: THREE.Vector3, source: MoveSource = 'user') {
  const runtime = agentRuntimes.get(targetAgent.id);
  if (!runtime) {
    return;
  }

  if (source === 'user') {
    runtime.userControlUntil = performance.now() + 12000;
  }

  if (targetAgent.id === agent.id) {
    selected = true;
  }
  const navigablePoint = getClearNavigablePoint(runtime.object.position, point);
  if (hosted) {
    roomConnection?.update(navigablePoint.x, navigablePoint.z);
    setMoveMarkerPosition(vectorToPosition(navigablePoint), true);
    return;
  }
  targetAgent.destination = {
    x: navigablePoint.x,
    y: navigablePoint.y,
    z: navigablePoint.z,
  };
  targetAgent.status = targetAgent.status === 'Patrolling' ? 'Patrolling' : 'Moving';
  if (targetAgent.id === agent.id) {
    setMoveMarkerPosition(targetAgent.destination, source === 'user');
  }
  playAgentAnimation('Walking', targetAgent);
  if (source === 'user') {
    addAgentReply(`Moving to ${formatPosition(targetAgent.destination)}.`);
  }
  logEvent('move_issued', source === 'user' ? 'Move destination selected' : 'Autonomous move selected', {
    agentId: targetAgent.id,
    source,
    destination: targetAgent.destination,
  }, targetAgent);
  logToolCall('move', { agentId: targetAgent.id, source, destination: targetAgent.destination }, { accepted: true }, targetAgent);
  persistAgent(targetAgent);
  logSnapshot(`move_issued_${targetAgent.id}`, targetAgent);
  if (targetAgent.id === agent.id) {
    renderHud();
  }
}

function setTool(tool: ToolId, shouldPersist = true) {
  agent.selectedTool = tool;
  toolButtons.forEach((button) => {
    button.classList.toggle('is-active', button.dataset.tool === tool);
  });
  if (!shouldPersist) {
    return;
  }

  logEvent('tool_selected', `Tool selected: ${tool}`, { tool });
  persistAgent();
}

function runTool(tool: ToolId) {
  if (tool === 'move') {
    addAgentReply('Move tool armed. Right click any floor position.');
  }

  if (tool === 'scan') {
    agent.status = 'Scanning';
    scanPulse = 1.4;
    agent.energy = Math.max(0, agent.energy - 4);
    playAgentAnimation('Wave');
    addAgentReply('Sweep started. No hostile signals in the first scan cone.');
    window.setTimeout(() => {
      if (agent.status === 'Scanning') {
        agent.status = 'Idle';
        playAgentAnimation('Idle');
        persistAgent();
        renderHud();
      }
    }, 1200);
  }

  if (tool === 'hold') {
    agent.destination = null;
    agent.status = 'Holding';
    hideMoveMarker();
    playAgentAnimation('Idle');
    addAgentReply('Holding position. Defensive posture enabled.');
  }

  if (tool === 'report') {
    agent.status = 'Reporting';
    playAgentAnimation('ThumbsUp');
    addAgentReply(`Report: ${agent.callsign} at ${formatPosition(agent.position)}, energy ${Math.round(agent.energy)}%.`);
    window.setTimeout(() => {
      if (agent.status === 'Reporting') {
        agent.status = 'Idle';
        playAgentAnimation('Idle');
        persistAgent();
        renderHud();
      }
    }, 900);
  }

  logEvent('tool_used', `Tool used: ${tool}`, { tool, status: agent.status });
  logToolCall(tool, { position: agent.position }, { status: agent.status, energy: Math.round(agent.energy) });
  persistAgent();
  logSnapshot(`tool_${tool}`);
  renderHud();
}

function runCommand(command: string) {
  flashCommand(command);

  if (command === 'select') {
    selected = true;
    addAgentReply('Unit selected.');
    renderHud();
  }

  if (command === 'stop') {
    agent.destination = null;
    agent.status = 'Idle';
    hideMoveMarker();
    addAgentReply('Command acknowledged. Stopping.');
    renderHud();
  }

  if (command === 'focus') {
    cameraTarget.set(agent.position.x, agent.position.y, agent.position.z);
    updateCamera();
  }

  if (command === 'patrol') {
    agent.status = 'Patrolling';
    const patrolTarget = new THREE.Vector3(
      THREE.MathUtils.clamp(agent.position.x + 5, -14, 14),
      0,
      THREE.MathUtils.clamp(agent.position.z + 4, -14, 14),
    );
    issueMove(agent, patrolTarget, 'user');
  }

  if (command === 'agent-chat') {
    activeChannel = 'agent';
    setChatCollapsed(false);
    renderChat();
    chatInputEl?.focus();
  }

  logEvent('command_used', `Command used: ${command}`, { command });
  logToolCall(`command.${command}`, { command }, { status: agent.status });
  persistAgent();
  logSnapshot(`command_${command}`);
}

function sendChatMessage() {
  if (!chatInputEl) {
    return;
  }

  const text = chatInputEl.value.trim();
  if (!text) {
    return;
  }

  if (activeChannel === 'room') {
    if (roomConnection?.chat(text)) {
      roomChat.push({ from: 'You', text });
      chatInputEl.value = '';
    } else {
      roomChat.push({ from: 'System', text: 'Room offline. Message not sent.' });
    }
    if (roomChat.length > 60) roomChat.shift();
    renderChat();
    return;
  }

  chatMessages.push({
    from: activeChannel === 'agent' ? 'You' : 'Commander',
    text,
    channel: activeChannel,
  });
  logChatMessage({
    from: activeChannel === 'agent' ? 'You' : 'Commander',
    text,
    channel: activeChannel,
  });
  logEvent('chat_sent', `Chat sent to ${activeChannel}`, { channel: activeChannel, text });

  chatInputEl.value = '';
  renderChat();

  if (activeChannel === 'agent') {
    window.setTimeout(() => addAgentReply(makeAgentResponse(text)), 280);
  } else {
    window.setTimeout(() => {
      chatMessages.push({
        from: agent.callsign,
        text: 'Broadcast received. I will sync this order with nearby agents when they join the world.',
        channel: 'global',
      });
      logChatMessage({
        from: agent.callsign,
        text: 'Broadcast received. I will sync this order with nearby agents when they join the world.',
        channel: 'global',
      });
      renderChat();
    }, 320);
  }
}

function makeAgentResponse(text: string) {
  const normalized = text.toLowerCase();

  if (normalized.includes('where') || normalized.includes('пози') || normalized.includes('где')) {
    return `Current position is ${formatPosition(agent.position)}.`;
  }

  if (normalized.includes('scan') || normalized.includes('скан')) {
    runTool('scan');
    return 'Scan command accepted.';
  }

  if (normalized.includes('hold') || normalized.includes('стой') || normalized.includes('жди')) {
    runTool('hold');
    return 'Holding here.';
  }

  return 'Acknowledged. Keeping the command in active memory.';
}

function addAgentReply(text: string) {
  const message = {
    from: agent.callsign,
    text,
    channel: 'agent',
  } satisfies ChatMessage;
  chatMessages.push(message);
  logChatMessage(message);
  renderChat();
}

function renderHud(force = false) {
  const now = performance.now();
  if (!force && now - lastHudRenderAt < 120) {
    return;
  }
  lastHudRenderAt = now;

  if (agentNameEl) {
    agentNameEl.textContent = selected ? agent.name : 'No unit selected';
  }
  if (agentNameInputEl && document.activeElement !== agentNameInputEl) {
    agentNameInputEl.value = agent.name;
  }
  if (deleteAgentButtonEl) {
    deleteAgentButtonEl.disabled = agents.length <= 1;
  }
  if (agentPositionEl) {
    agentPositionEl.textContent = formatPosition(agent.position);
  }
  if (agentStatusEl) {
    agentStatusEl.textContent = selected ? agent.status : 'Unselected';
  }
  if (agentHealthEl) {
    agentHealthEl.textContent = `${Math.round(agent.health)}%`;
  }
  if (agentEnergyEl) {
    agentEnergyEl.textContent = `${Math.round(agent.energy)}%`;
  }
}

function renderChat() {
  chatTabs.forEach((tab) => {
    tab.classList.toggle('is-active', tab.dataset.channel === activeChannel);
  });

  if (chatInputEl) {
    chatInputEl.placeholder = activeChannel === 'room' ? 'Message room...' : activeChannel === 'agent' ? 'Message selected agent...' : 'Broadcast to all agents...';
    chatInputEl.maxLength = activeChannel === 'room' ? 400 : 524288;
  }

  if (!chatLogEl) {
    return;
  }

  chatLogEl.innerHTML = '';

  const messages = activeChannel === 'room' ? roomChat : chatMessages.filter(message => message.channel === activeChannel);
  messages
    .slice(-28)
    .forEach((message) => {
      const item = document.createElement('article');
      item.className = 'message';

      const from = document.createElement('strong');
      from.textContent = message.from;

      const body = document.createElement('p');
      body.textContent = message.text;

      item.append(from, body);
      chatLogEl.append(item);
    });

  chatLogEl.scrollTop = chatLogEl.scrollHeight;
}

function restoreUiPanelState() {
  setChatCollapsed(localStorage.getItem(CHAT_PANEL_STORAGE_KEY) !== 'open');
  setAgentPanelCollapsed(localStorage.getItem(AGENT_PANEL_STORAGE_KEY) !== 'open');
  setAgentFilesVisible(localStorage.getItem(AGENT_FILES_PANEL_STORAGE_KEY) === 'open');
  restorePanelPosition(agentPanelEl, AGENT_PANEL_POSITION_KEY);
  restorePanelPosition(agentFilesPanelEl, AGENT_FILES_PANEL_POSITION_KEY);
  restorePanelPosition(chatPanelEl, CHAT_PANEL_POSITION_KEY);
}

function setChatCollapsed(collapsed: boolean) {
  const previousRect = chatPanelEl?.getBoundingClientRect();
  const shouldAnchorBottom = Boolean(chatPanelEl?.classList.contains('is-floating') && previousRect);

  chatPanelEl?.classList.toggle('is-collapsed', collapsed);
  if (chatToggleEl) {
    chatToggleEl.textContent = collapsed ? '⌃' : '⌄';
    chatToggleEl.setAttribute('aria-label', collapsed ? 'Expand chat' : 'Collapse chat');
    chatToggleEl.setAttribute('aria-expanded', String(!collapsed));
  }

  if (chatPanelEl && previousRect && shouldAnchorBottom) {
    const nextRect = chatPanelEl.getBoundingClientRect();
    placeFloatingPanel(chatPanelEl, previousRect.left, previousRect.bottom - nextRect.height);
    const anchoredRect = chatPanelEl.getBoundingClientRect();
    localStorage.setItem(CHAT_PANEL_POSITION_KEY, JSON.stringify({ left: anchoredRect.left, top: anchoredRect.top }));
  }

  localStorage.setItem(CHAT_PANEL_STORAGE_KEY, collapsed ? 'closed' : 'open');
}

function setAgentPanelCollapsed(collapsed: boolean) {
  agentPanelEl?.classList.toggle('is-collapsed', collapsed);
  if (agentPanelToggleEl) {
    agentPanelToggleEl.textContent = collapsed ? 'Details' : 'Compact';
    agentPanelToggleEl.setAttribute('aria-expanded', String(!collapsed));
  }
  localStorage.setItem(AGENT_PANEL_STORAGE_KEY, collapsed ? 'closed' : 'open');
}

function setAgentFilesVisible(visible: boolean) {
  agentFilesPanelEl?.classList.toggle('is-hidden', !visible);
  if (agentFilesToggleEl) {
    agentFilesToggleEl.textContent = visible ? 'Hide Files' : 'Files';
    agentFilesToggleEl.setAttribute('aria-expanded', String(visible));
  }
  localStorage.setItem(AGENT_FILES_PANEL_STORAGE_KEY, visible ? 'open' : 'closed');

  if (visible) {
    void loadAgentFilesystem(agent.id);
  }
}

function startPanelDrag(
  event: PointerEvent,
  panel: HTMLElement | null,
  storageKey: string,
  allowInteractiveTarget = false,
  shouldPreventDefault = true,
) {
  const target = event.target;
  if (!panel || event.button !== 0 || (!allowInteractiveTarget && isInteractiveDragTarget(target))) {
    return;
  }

  if (shouldPreventDefault) {
    event.preventDefault();
  }
  const rect = panel.getBoundingClientRect();
  const handle = event.currentTarget as HTMLElement;
  panelDrag = {
    panel,
    storageKey,
    handle,
    pointerId: event.pointerId,
    startTarget: event.target,
    x: event.clientX,
    y: event.clientY,
    left: rect.left,
    top: rect.top,
    moved: false,
  };
  handle.setPointerCapture(event.pointerId);
}

function dragPanel(event: PointerEvent) {
  if (!panelDrag) {
    return;
  }

  const dx = event.clientX - panelDrag.x;
  const dy = event.clientY - panelDrag.y;
  if (!panelDrag.moved && Math.hypot(dx, dy) < 4) {
    return;
  }

  panelDrag.moved = true;
  const left = panelDrag.left + dx;
  const top = panelDrag.top + dy;
  placeFloatingPanel(panelDrag.panel, left, top);
}

function stopPanelDrag(event?: PointerEvent) {
  if (!panelDrag) {
    return;
  }

  const currentPanelDrag = panelDrag;
  const clickedChatToggle =
    currentPanelDrag.panel === chatPanelEl &&
    chatPanelEl.classList.contains('is-collapsed') &&
    !currentPanelDrag.moved &&
    currentPanelDrag.startTarget instanceof HTMLElement &&
    Boolean(currentPanelDrag.startTarget.closest('#chat-toggle'));

  if (currentPanelDrag.handle.hasPointerCapture(currentPanelDrag.pointerId)) {
    currentPanelDrag.handle.releasePointerCapture(currentPanelDrag.pointerId);
  }

  if (currentPanelDrag.moved) {
    const rect = currentPanelDrag.panel.getBoundingClientRect();
    localStorage.setItem(currentPanelDrag.storageKey, JSON.stringify({ left: rect.left, top: rect.top }));
  } else if (clickedChatToggle) {
    event?.preventDefault();
    suppressNextChatToggleClick = true;
    setChatCollapsed(false);
    window.setTimeout(() => {
      suppressNextChatToggleClick = false;
    }, 0);
  }

  panelDrag = null;
}

function placeAgentPanel(left: number, top: number) {
  if (!agentPanelEl) {
    return;
  }

  placeFloatingPanel(agentPanelEl, left, top);
}

function placeFloatingPanel(panel: HTMLElement, left: number, top: number) {
  const rect = panel.getBoundingClientRect();
  const clampedLeft = THREE.MathUtils.clamp(left, 12, Math.max(12, window.innerWidth - rect.width - 12));
  const clampedTop = THREE.MathUtils.clamp(top, 12, Math.max(12, window.innerHeight - rect.height - 12));
  panel.classList.add('is-floating');
  panel.style.left = `${clampedLeft}px`;
  panel.style.top = `${clampedTop}px`;
  panel.style.right = 'auto';
  panel.style.bottom = 'auto';
  panel.style.transform = 'none';
}

function restorePanelPosition(panel: HTMLElement | null, storageKey: string) {
  if (!panel) {
    return;
  }

  const rawPosition = localStorage.getItem(storageKey);
  if (!rawPosition) {
    return;
  }

  try {
    const position = JSON.parse(rawPosition) as { left?: number; top?: number };
    if (typeof position.left !== 'number' || typeof position.top !== 'number') {
      return;
    }

    placeFloatingPanel(panel, position.left, position.top);
  } catch {
    localStorage.removeItem(storageKey);
  }
}

function isInteractiveDragTarget(target: EventTarget | null) {
  return target instanceof HTMLElement && Boolean(target.closest('button, input, textarea, select, a'));
}

function flashCommand(command: string) {
  const button = commandButtons.find((item) => item.dataset.command === command);
  if (!button) {
    return;
  }

  button.classList.add('is-flashing');
  window.setTimeout(() => button.classList.remove('is-flashing'), 220);
}

function vectorToPosition(vector: THREE.Vector3): Position {
  return {
    x: vector.x,
    y: vector.y,
    z: vector.z,
  };
}

function formatPosition(position: Position) {
  return `${position.x.toFixed(1)}, ${position.y.toFixed(1)}, ${position.z.toFixed(1)}`;
}

function restoreCameraState() {
  try {
    const raw = localStorage.getItem(CAMERA_STORAGE_KEY);
    if (!raw) {
      return;
    }

    const saved = JSON.parse(raw) as {
      target?: { x?: number; z?: number };
      rotation?: number;
      pitch?: number;
      distance?: number;
    };

    if (typeof saved.target?.x === 'number') {
      cameraTarget.x = THREE.MathUtils.clamp(saved.target.x, -WORLD_LIMIT, WORLD_LIMIT);
    }
    if (typeof saved.target?.z === 'number') {
      cameraTarget.z = THREE.MathUtils.clamp(saved.target.z, -WORLD_LIMIT, WORLD_LIMIT);
    }
    if (typeof saved.rotation === 'number') {
      cameraRotation = saved.rotation;
    }
    if (typeof saved.pitch === 'number') {
      cameraPitch = THREE.MathUtils.clamp(saved.pitch, 0.36, 1.08);
    }
    if (typeof saved.distance === 'number') {
      cameraOffset.setLength(THREE.MathUtils.clamp(saved.distance, CAMERA_MIN_DISTANCE, CAMERA_MAX_DISTANCE));
    }
  } catch (error) {
    console.warn('Failed to restore camera state.', error);
  }
}

function persistCameraStateThrottled() {
  const now = performance.now();
  if (now - lastCameraPersistAt < 350) {
    return;
  }
  lastCameraPersistAt = now;

  try {
    localStorage.setItem(
      CAMERA_STORAGE_KEY,
      JSON.stringify({
        target: {
          x: Number(cameraTarget.x.toFixed(3)),
          z: Number(cameraTarget.z.toFixed(3)),
        },
        rotation: Number(cameraRotation.toFixed(5)),
        pitch: Number(cameraPitch.toFixed(5)),
        distance: Number(cameraOffset.length().toFixed(3)),
      }),
    );
  } catch (error) {
    console.warn('Failed to persist camera state.', error);
  }
}

async function hydrateRoomHistory(location: LocationId) {
  const version = ++historyVersion;
  try {
    const response = await fetch(`${API_BASE_URL}/api/state?room=${location}`);
    if (!response.ok) return;
    const state = await response.json();
    if (version === historyVersion && !chatMessages.length && state.messages?.length) hydrateMessages(state.messages);
  } catch {
    // A room can still run offline.
  }
}

async function hydratePersistentState() {
  const version = historyVersion;
  try {
    const response = await fetch(`${API_BASE_URL}/api/state?room=${activeLocation}`);
    if (!response.ok) {
      throw new Error(`State request failed: ${response.status}`);
    }

    const state = (await response.json()) as {
      agents?: PersistedAgentRow[];
      messages?: PersistedMessageRow[];
    };

    if (state.agents?.length) {
      hydrateAgents(state.agents);
    } else {
      persistAgent();
    }

    if (version === historyVersion && state.messages?.length) {
      hydrateMessages(state.messages);
    }

    logEvent('session_started', 'Meadow scene booted', { scene: 'meadow', visualAsset: 'RobotExpressive.glb', hydrated: true });
    logSnapshot('session_started');
  } catch (error) {
    console.warn('Persistent state unavailable. Running with local fallback state.', error);
    persistAgent();
    logEvent('session_started', 'Meadow scene booted', { scene: 'meadow', visualAsset: 'RobotExpressive.glb', hydrated: false });
    logSnapshot('session_started');
  }
}

function hydrateAgents(rows: PersistedAgentRow[]) {
  const selectedId = agent.id;
  const rowsById = new Map(rows.map((row) => [row.id, row]));

  [...agents].forEach((agentItem) => {
    if (!rowsById.has(agentItem.id)) {
      const runtime = agentRuntimes.get(agentItem.id);
      if (runtime) {
        worldGroup.remove(runtime.object);
        agentRuntimes.delete(agentItem.id);
      }
      agents.splice(agents.indexOf(agentItem), 1);
    }
  });

  rows.forEach((row, index) => {
    const hydrated = agentFromPersistedRow(row);
    const existing = agents.find((item) => item.id === hydrated.id);
    const color = Number(hydrated.profile.color ?? agentPalette[index % agentPalette.length]);

    if (existing) {
      Object.assign(existing, hydrated);
      existing.position.y = getWalkableHeightAt(existing.position.x, existing.position.z);
      const runtime = agentRuntimes.get(existing.id);
      if (runtime) {
        runtime.object.position.set(existing.position.x, existing.position.y, existing.position.z);
        updateAgentLabel(existing);
      }
      return;
    }

    agents.push(hydrated);
    hydrated.position.y = getWalkableHeightAt(hydrated.position.x, hydrated.position.z);
    getAgentModelUrl(hydrated);
    const object = createAgentModel(hydrated, color, true);
    object.position.set(hydrated.position.x, hydrated.position.y, hydrated.position.z);
    worldGroup.add(object);
    agentRuntimes.set(hydrated.id, {
      object,
      mixer: null,
      activeAction: null,
      actions: new Map(),
      color,
      nextAutonomousActionAt: nextAutonomousDecisionTime(),
      userControlUntil: 0,
      pendingMessage: null,
    });
  });

  setSelectedAgent(rowsById.has(selectedId) ? selectedId : agents[0].id);
}

function hydrateMessages(rows: PersistedMessageRow[]) {
  chatMessages.splice(0, chatMessages.length);
  rows
    .slice()
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
    .slice(-60)
    .forEach((row) => {
      chatMessages.push({
        channel: row.channel,
        from: row.sender_label,
        text: row.body,
      });
    });

  renderChat();
}

function agentFromPersistedRow(row: PersistedAgentRow): AgentState {
  return {
    id: row.id,
    agentTypeId: row.agent_type_id ?? 'field-operator',
    name: row.name,
    callsign: row.callsign,
    role: row.role,
    summary: row.summary ?? '',
    health: row.health,
    energy: row.energy,
    status: row.status,
    position: {
      x: row.position_x,
      y: row.position_y,
      z: row.position_z,
    },
    destination: null,
    selectedTool: row.selected_tool,
    profile: row.profile ?? {},
    memory: row.memory ?? {},
  };
}

function createNewAgent() {
  const index = agents.length + 1;
  const name = makeRandomAgentName();
  const color = agentPalette[index % agentPalette.length];
  const id = `agent-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`;
  const spawnPoint = getNavigablePoint(new THREE.Vector3(randomRange(Math.random, -8, 8), 0, randomRange(Math.random, -8, 8)));
  const position = {
    x: spawnPoint.x,
    y: spawnPoint.y,
    z: spawnPoint.z,
  };

  const newAgent: AgentState = {
    id,
    agentTypeId: 'field-operator',
    name,
    callsign: `Scout-${String(index).padStart(2, '0')}`,
    role: 'Field Operator',
    summary: 'Generated agent with persistent state and environment tools.',
    health: 100,
    energy: Math.round(randomRange(Math.random, 72, 96)),
    status: 'Idle',
    position,
    destination: null,
    selectedTool: 'move',
    profile: {
      temperament: 'curious, lightweight, autonomous',
      color,
      modelUrl: AGENT_MODEL_PREFABS[(index - 1) % AGENT_MODEL_PREFABS.length],
      visualAsset: `AgentPrefab${String(((index - 1) % AGENT_MODEL_PREFABS.length) + 1).padStart(2, '0')}.glb`,
    },
    memory: {
      createdInScene: 'meadow',
    },
  };

  agents.push(newAgent);
  const object = createAgentModel(newAgent, color, true);
  object.position.set(position.x, position.y, position.z);
  worldGroup.add(object);
  agentRuntimes.set(newAgent.id, {
    object,
    mixer: null,
    activeAction: null,
    actions: new Map(),
    color,
    nextAutonomousActionAt: nextAutonomousDecisionTime(),
    userControlUntil: 0,
    pendingMessage: null,
  });

  chatMessages.push({
    from: newAgent.callsign,
    text: `${name} online. Ready for meadow tasks.`,
    channel: 'global',
  });

  setSelectedAgent(newAgent.id);
  persistAgent();
  logEvent('agent_created', `Agent created: ${newAgent.name}`, { color, position });
  logSnapshot('agent_created');
  renderChat();
}

function deleteSelectedAgent() {
  if (agents.length <= 1) {
    addAgentReply('At least one agent must stay active in the world.');
    return;
  }

  const removed = agent;
  const runtime = agentRuntimes.get(removed.id);
  if (runtime) {
    worldGroup.remove(runtime.object);
    agentRuntimes.delete(removed.id);
  }

  const index = agents.findIndex((item) => item.id === removed.id);
  if (index >= 0) {
    agents.splice(index, 1);
  }

  postPersistent('/api/events', {
    type: 'agent_deleted',
    label: `Agent deleted: ${removed.name}`,
    payload: { deletedAgentId: removed.id, callsign: removed.callsign },
    agent: serializeAgent(agents[0]),
  });
  postPersistent('/api/agents/delete', {
    agentId: removed.id,
  });

  setSelectedAgent(agents[Math.max(0, index - 1)]?.id ?? agents[0].id);
}

function renameSelectedAgent() {
  const nextName = agentNameInputEl?.value.trim();
  if (!nextName) {
    return;
  }

  const previousName = agent.name;
  agent.name = nextName;
  agent.summary = `${nextName} is a controllable field agent.`;
  updateAgentLabel(agent);
  persistAgent();
  logEvent('agent_renamed', `Agent renamed: ${previousName} -> ${nextName}`, { previousName, nextName });
  renderHud();
  renderRoster();
}

function setSelectedAgent(agentId: string) {
  const nextAgent = agents.find((item) => item.id === agentId);
  const nextRuntime = agentRuntimes.get(agentId);

  if (!nextAgent || !nextRuntime) {
    return;
  }

  agent = nextAgent;
  agentObject = nextRuntime.object;
  selected = true;
  if (agent.destination) {
    setMoveMarkerPosition(agent.destination);
  } else {
    hideMoveMarker();
  }

  setTool(agent.selectedTool, false);
  renderHud();
  renderRoster();
  renderChat();
  void loadAgentFilesystem(agent.id);
}

function renderRoster() {
  if (!agentRosterEl) {
    return;
  }

  agentRosterEl.innerHTML = '';
  agents.forEach((agentItem) => {
    const runtime = agentRuntimes.get(agentItem.id);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = agentItem.id === agent.id ? 'agent-chip is-active' : 'agent-chip';
    button.style.setProperty('--agent-color', `#${(runtime?.color ?? 0x46f2bc).toString(16).padStart(6, '0')}`);
    button.textContent = agentItem.name;
    button.addEventListener('click', () => setSelectedAgent(agentItem.id));
    agentRosterEl.append(button);
  });
}

function updateAgentLabel(agentState: AgentState) {
  const runtime = agentRuntimes.get(agentState.id);
  if (!runtime) {
    return;
  }

  const previousLabel = runtime.object.getObjectByName('agent-label');
  if (previousLabel) {
    runtime.object.remove(previousLabel);
  }
  runtime.object.add(createAgentLabel(agentState.name, runtime.color));
}

async function loadAgentFilesystem(agentId: string) {
  if (hosted) return;
  renderAgentFilesystem(agentId, true);

  try {
    const response = await fetch(`${API_BASE_URL}/api/agents/${encodeURIComponent(agentId)}/fs`);
    if (!response.ok) {
      throw new Error(`Filesystem request failed: ${response.status}`);
    }

    const data = (await response.json()) as { nodes?: AgentFilesystemNode[] };
    agentFileCache.set(agentId, data.nodes ?? []);

    if (agent.id === agentId) {
      const nodes = agentFileCache.get(agentId) ?? [];
      const currentFile = nodes.find((node) => node.path === selectedFilePath && node.node_type === 'file');
      const firstFile = nodes.find((node) => node.node_type === 'file');
      selectedFilePath = currentFile?.path ?? firstFile?.path ?? '';
      renderAgentFilesystem(agentId);
    }
  } catch (error) {
    console.warn('Failed to load agent filesystem.', error);
    if (agent.id === agentId && agentFileListEl) {
      agentFileListEl.textContent = 'Filesystem unavailable.';
    }
  }
}

function renderAgentFilesystem(agentId = agent.id, loading = false) {
  if (!agentFileListEl || !agentFilePathEl || !agentFilePathInputEl || !agentFileContentEl) {
    return;
  }

  const nodes = agentFileCache.get(agentId) ?? [];
  agentFileListEl.innerHTML = '';

  if (loading && !nodes.length) {
    agentFileListEl.textContent = 'Loading files...';
    return;
  }

  if (!nodes.length) {
    agentFileListEl.textContent = 'No files yet.';
  }

  nodes
    .slice()
    .sort((a, b) => a.path.localeCompare(b.path))
    .forEach((node) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = node.path === selectedFilePath ? 'agent-file-item is-active' : 'agent-file-item';
      button.dataset.nodeType = node.node_type;
      button.textContent = `${node.node_type === 'folder' ? 'dir' : 'md'} ${node.path}`;
      button.addEventListener('click', () => {
        if (node.node_type === 'folder') {
          createAgentFileDraft(`${node.path === '/' ? '' : node.path}/note.md`);
          return;
        }
        selectedFilePath = node.path;
        renderAgentFilesystem(agentId);
      });
      agentFileListEl.append(button);
    });

  const selectedNode = nodes.find((node) => node.path === selectedFilePath && node.node_type === 'file');
  agentFilePathEl.textContent = selectedNode?.path ?? (selectedFilePath || 'No file selected');
  agentFilePathInputEl.value = selectedNode?.path ?? selectedFilePath;
  agentFileContentEl.value = selectedNode?.content ?? '';
}

function createAgentFileDraft(path = '/memory/note.md') {
  selectedFilePath = normalizeAgentFilePath(path);
  if (agentFilePathInputEl) {
    agentFilePathInputEl.value = selectedFilePath;
  }
  if (agentFileContentEl) {
    agentFileContentEl.value = `# ${fileNameFromPath(selectedFilePath).replace(/\.md$/i, '')}\n\n`;
    agentFileContentEl.focus();
  }
  if (agentFilePathEl) {
    agentFilePathEl.textContent = selectedFilePath;
  }
  renderAgentFilesystem(agent.id);
}

async function saveSelectedAgentFile() {
  const path = normalizeAgentFilePath(agentFilePathInputEl?.value ?? selectedFilePath);
  if (!path || !agentFileContentEl) {
    return;
  }

  const node: AgentFilesystemNode = {
    agent_id: agent.id,
    parent_id: null,
    node_type: 'file',
    name: fileNameFromPath(path),
    path,
    content: agentFileContentEl.value,
    mime_type: 'text/markdown',
    metadata: {
      source: `${STORAGE_NAMESPACE}-ui`,
      updatedBy: 'user',
    },
  };

  await fetch(`${API_BASE_URL}/api/fs/upsert`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      agentId: agent.id,
      nodeType: node.node_type,
      name: node.name,
      path: node.path,
      content: node.content,
      mimeType: node.mime_type,
      metadata: node.metadata,
    }),
  });

  const nodes = agentFileCache.get(agent.id) ?? [];
  const existingIndex = nodes.findIndex((item) => item.path === path);
  if (existingIndex >= 0) {
    nodes[existingIndex] = node;
  } else {
    nodes.push(node);
  }
  agentFileCache.set(agent.id, nodes);
  selectedFilePath = path;
  logEvent('file_saved', `Saved ${path}`, { path }, agent);
  renderAgentFilesystem(agent.id);
}

function normalizeAgentFilePath(path: string) {
  const trimmed = path.trim();
  if (!trimmed) {
    return '';
  }

  const normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return normalized.replace(/\/{2,}/g, '/');
}

function fileNameFromPath(path: string) {
  const parts = path.split('/').filter(Boolean);
  return parts[parts.length - 1] ?? 'note.md';
}

function makeRandomAgentName() {
  return `${firstNames[Math.floor(Math.random() * firstNames.length)]} ${lastNames[Math.floor(Math.random() * lastNames.length)]}`;
}

function persistAgent(agentState = agent) {
  postPersistent('/api/agents/upsert', {
    agent: serializeAgent(agentState),
  });
}

function logEvent(type: string, label: string, payload: Record<string, unknown> = {}, agentState = agent) {
  postPersistent('/api/events', {
    type,
    label,
    payload,
    agent: serializeAgent(agentState),
  });
}

function logSnapshot(reason: string, agentState = agent) {
  postPersistent('/api/snapshots', {
    reason,
    agent: serializeAgent(agentState),
  });
}

function logChatMessage(message: ChatMessage, agentState = agent) {
  postPersistent('/api/chats', {
    channel: message.channel,
    sender: message.from,
    senderType: inferSenderType(message.from),
    body: message.text,
    agent: serializeAgent(agentState),
    metadata: {
      clientTime: new Date().toISOString(),
    },
  });
}

function logToolCall(toolName: string, input: Record<string, unknown>, output: Record<string, unknown>, agentState = agent) {
  postPersistent('/api/calls', {
    toolName,
    status: 'succeeded',
    input,
    output,
    channel: activeChannel === 'room' ? null : activeChannel,
    agent: serializeAgent(agentState),
  });
}

function serializeAgent(agentState = agent) {
  return {
    id: agentState.id,
    agentTypeId: agentState.agentTypeId,
    name: agentState.name,
    callsign: agentState.callsign,
    role: agentState.role,
    summary: agentState.summary,
    health: Math.round(agentState.health),
    energy: Math.round(agentState.energy),
    status: agentState.status,
    position: {
      x: Number(agentState.position.x.toFixed(3)),
      y: Number(agentState.position.y.toFixed(3)),
      z: Number(agentState.position.z.toFixed(3)),
    },
    selectedTool: agentState.selectedTool,
    profile: agentState.profile,
    memory: agentState.memory,
  };
}

function postPersistent(path: string, body: Record<string, unknown>) {
  if (hosted) return;
  queuePersistentMutation(path, body);
}

function queuePersistentMutation(path: string, body: Record<string, unknown>) {
  const mutation = { path, body };
  if (path === '/api/agents/upsert') {
    const agentId = getQueuedAgentId(body);
    if (agentId) {
      pendingAgentUpserts.set(agentId, mutation);
    } else {
      pendingPersistentMutations.push(mutation);
    }
  } else {
    pendingPersistentMutations.push(mutation);
  }

  const pendingCount = pendingPersistentMutations.length + pendingAgentUpserts.size;
  if (pendingCount >= PERSISTENT_BATCH_MAX_SIZE) {
    flushPersistentMutations();
    return;
  }

  if (persistentFlushTimer === null) {
    persistentFlushTimer = window.setTimeout(() => flushPersistentMutations(), PERSISTENT_BATCH_INTERVAL_MS);
  }
}

function flushPersistentMutations(useBeacon = false) {
  if (persistentFlushTimer !== null) {
    window.clearTimeout(persistentFlushTimer);
    persistentFlushTimer = null;
  }

  const mutations = [
    ...pendingAgentUpserts.values(),
    ...pendingPersistentMutations,
  ];
  pendingAgentUpserts.clear();
  pendingPersistentMutations.length = 0;
  if (!mutations.length) {
    return;
  }

  const payload = JSON.stringify({ mutations });
  if (useBeacon && navigator.sendBeacon) {
    const sent = navigator.sendBeacon(`${API_BASE_URL}/api/sync/batch?room=${activeLocation}`, new Blob([payload], { type: 'application/json' }));
    if (sent) {
      return;
    }
  }

  void fetch(`${API_BASE_URL}/api/sync/batch?room=${activeLocation}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: payload,
    keepalive: true,
  }).catch(() => {
    // Persistence is intentionally non-blocking while the prototype is playable without Postgres.
  });
}

function getQueuedAgentId(body: Record<string, unknown>) {
  const maybeAgent = body.agent;
  if (!maybeAgent || typeof maybeAgent !== 'object' || !('id' in maybeAgent)) {
    return null;
  }

  const id = (maybeAgent as { id?: unknown }).id;
  return typeof id === 'string' ? id : null;
}

function inferSenderType(sender: string) {
  if (sender === 'You' || sender === 'Commander') {
    return 'user';
  }

  if (sender === 'Command') {
    return 'system';
  }

  return 'agent';
}

function createPathRibbon(
  points: THREE.Vector2[],
  width: number,
  options: {
    color?: number;
    opacity?: number;
    elevation?: number;
    roughness?: number;
  } = {},
) {
  const halfWidth = width / 2;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const elevation = options.elevation ?? 0.035;

  points.forEach((point, index) => {
    const previous = points[Math.max(index - 1, 0)];
    const next = points[Math.min(index + 1, points.length - 1)];
    const direction = next.clone().sub(previous).normalize();
    const normal = new THREE.Vector2(-direction.y, direction.x).multiplyScalar(halfWidth);

    positions.push(point.x + normal.x, elevation, point.y + normal.y);
    positions.push(point.x - normal.x, elevation, point.y - normal.y);
    uvs.push(index / (points.length - 1), 0, index / (points.length - 1), 1);

    if (index < points.length - 1) {
      const base = index * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({
    color: options.color ?? 0xb98a54,
    roughness: options.roughness ?? 0.98,
    metalness: 0,
    transparent: true,
    opacity: options.opacity ?? 0.92,
    side: THREE.DoubleSide,
  });

  const path = new THREE.Mesh(geometry, material);
  path.receiveShadow = true;
  return path;
}

function createCloud(x: number, y: number, z: number, scale: number, material: THREE.Material) {
  const cloud = new THREE.Group();
  const puffs: Array<[number, number, number, number]> = [
    [-1.4, 0, 0, 1.1],
    [-0.35, 0.28, 0.1, 1.35],
    [0.9, 0.08, 0, 1.2],
    [1.8, -0.08, 0.08, 0.78],
  ];

  puffs.forEach(([px, py, pz, radius]) => {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(radius, 18, 12), material);
    puff.position.set(px, py, pz);
    cloud.add(puff);
  });

  cloud.position.set(x, y, z);
  cloud.scale.setScalar(scale);
  return cloud;
}

function createGrassBlades() {
  const bladeGeometry = new THREE.PlaneGeometry(0.055, 0.62);
  bladeGeometry.translate(0, 0.31, 0);

  const bladeMaterial = new THREE.MeshStandardMaterial({
    color: 0x4f9b35,
    roughness: 0.96,
    metalness: 0,
    side: THREE.DoubleSide,
  });

  const count = 1200;
  const blades = new THREE.InstancedMesh(bladeGeometry, bladeMaterial, count);
  const random = mulberry32(502);
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const rotation = new THREE.Euler();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();

  for (let index = 0; index < count; index += 1) {
    const x = randomRange(random, -31, 31);
    const z = randomRange(random, -31, 31);
    const height = randomRange(random, 0.45, 1.45);
    position.set(x, 0.018, z);
    rotation.set(randomRange(random, -0.12, 0.12), randomRange(random, 0, Math.PI * 2), randomRange(random, -0.2, 0.2));
    quaternion.setFromEuler(rotation);
    scale.set(randomRange(random, 0.75, 1.35), height, 1);
    matrix.compose(position, quaternion, scale);
    blades.setMatrixAt(index, matrix);
  }

  blades.castShadow = true;
  blades.receiveShadow = true;
  environmentGroup.add(blades);
}

function createTree(x: number, z: number, scale: number) {
  const tree = new THREE.Group();

  const trunkMaterial = new THREE.MeshStandardMaterial({
    color: 0x8b5b34,
    metalness: 0,
    roughness: 0.82,
  });
  const leafMaterial = new THREE.MeshStandardMaterial({
    color: 0x3f8f37,
    metalness: 0,
    roughness: 0.78,
  });
  const leafAccentMaterial = new THREE.MeshStandardMaterial({
    color: 0x65b84a,
    metalness: 0,
    roughness: 0.82,
  });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 2.8, 10), trunkMaterial);
  trunk.position.y = 1.4;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  tree.add(trunk);

  [
    [0, 3.05, 0, 1.35, leafMaterial],
    [-0.78, 2.72, 0.18, 0.92, leafAccentMaterial],
    [0.84, 2.78, -0.08, 0.98, leafMaterial],
    [0.08, 3.72, 0.04, 0.88, leafAccentMaterial],
  ].forEach(([px, py, pz, radius, material]) => {
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(radius as number, 24, 16), material as THREE.Material);
    canopy.position.set(px as number, py as number, pz as number);
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    tree.add(canopy);
  });

  tree.position.set(x, 0, z);
  tree.scale.setScalar(scale);
  return tree;
}

function createFlower(x: number, z: number, color: number, scaleValue: number) {
  const flower = new THREE.Group();
  const stemMaterial = new THREE.MeshStandardMaterial({ color: 0x3f8f37, roughness: 0.9 });
  const blossomMaterial = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.58,
    metalness: 0,
    emissive: color,
    emissiveIntensity: 0.035,
  });

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.34, 6), stemMaterial);
  stem.position.y = 0.17;
  flower.add(stem);

  const blossom = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), blossomMaterial);
  blossom.position.y = 0.37;
  blossom.castShadow = true;
  flower.add(blossom);

  flower.position.set(x, 0.03, z);
  flower.scale.setScalar(scaleValue);
  return flower;
}

function createStonePortalTotem() {
  const portal = new THREE.Group();
  portal.name = 'stone-portal-totem';
  addWorldCollider(-1.38, 0, 0.36, 'stone-portal-left-pillar');
  addWorldCollider(1.38, 0, 0.36, 'stone-portal-right-pillar');

  const stoneMaterial = new THREE.MeshStandardMaterial({
    color: 0x879083,
    metalness: 0,
    roughness: 0.88,
  });
  const darkStoneMaterial = new THREE.MeshStandardMaterial({
    color: 0x596158,
    metalness: 0.04,
    roughness: 0.74,
  });
  const mossMaterial = new THREE.MeshStandardMaterial({
    color: 0x497d3b,
    metalness: 0,
    roughness: 0.92,
  });
  const goldMaterial = new THREE.MeshStandardMaterial({
    color: 0xd9ad55,
    metalness: 0.24,
    roughness: 0.36,
    emissive: 0x3b2608,
    emissiveIntensity: 0.18,
  });
  const portalMaterial = new THREE.MeshBasicMaterial({
    color: 0x58f6ff,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const innerPortalMaterial = new THREE.MeshBasicMaterial({
    color: 0xc7fff2,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  portalGlowMaterials.push(portalMaterial, innerPortalMaterial);

  const base = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.75, 0.46, 18), stoneMaterial);
  base.position.y = 0.23;
  base.castShadow = true;
  base.receiveShadow = true;
  portal.add(base);

  const baseCap = new THREE.Mesh(new THREE.CylinderGeometry(1.78, 2.05, 0.18, 18), darkStoneMaterial);
  baseCap.position.y = 0.58;
  baseCap.castShadow = true;
  baseCap.receiveShadow = true;
  portal.add(baseCap);

  const moss = new THREE.Mesh(new THREE.TorusGeometry(1.95, 0.08, 8, 64), mossMaterial);
  moss.position.y = 0.72;
  moss.rotation.x = Math.PI / 2;
  moss.receiveShadow = true;
  portal.add(moss);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.12, 16, 96), portalMaterial);
  ring.position.y = 2.45;
  portal.add(ring);

  const portalVeil = new THREE.Mesh(new THREE.CircleGeometry(1.34, 64), innerPortalMaterial);
  portalVeil.position.y = 2.45;
  portal.add(portalVeil);

  const archConfigs: Array<[number, number, number, number, number]> = [
    [-1.38, 1.6, 0, 0.34, 2.75],
    [1.38, 1.6, 0, 0.34, 2.75],
    [0, 3.76, 0, 0.38, 1.72],
  ];

  archConfigs.forEach(([x, y, z, radius, height], index) => {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.72, radius, height, 7), index === 2 ? darkStoneMaterial : stoneMaterial);
    pillar.position.set(x, y, z);
    pillar.rotation.z = index === 2 ? Math.PI / 2 : 0;
    pillar.rotation.y = index === 0 ? -0.08 : index === 1 ? 0.08 : 0;
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    portal.add(pillar);
  });

  [
    [-1.38, 0.82, 0, 0.28, 0.1],
    [-1.38, 2.36, 0, 0.24, 0.08],
    [1.38, 0.82, 0, 0.28, 0.1],
    [1.38, 2.36, 0, 0.24, 0.08],
  ].forEach(([x, y, z, radius, height]) => {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.08, height, 18), goldMaterial);
    band.position.set(x, y, z);
    band.castShadow = true;
    portal.add(band);
  });

  const runeMaterial = new THREE.MeshBasicMaterial({
    color: 0x9fffe7,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
  });
  portalGlowMaterials.push(runeMaterial);

  [
    [-1.44, 1.52, 0.35, 0.28],
    [-1.44, 2.18, 0.36, -0.2],
    [1.44, 1.52, 0.35, -0.28],
    [1.44, 2.18, 0.36, 0.2],
    [0, 3.62, 0.36, Math.PI / 2],
  ].forEach(([x, y, z, rotation]) => {
    const rune = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.035), runeMaterial);
    rune.position.set(x, y, z);
    rune.rotation.z = rotation;
    portal.add(rune);
  });

  const shardMaterial = new THREE.MeshStandardMaterial({
    color: 0xb8fff1,
    roughness: 0.26,
    metalness: 0.08,
    emissive: 0x46f2bc,
    emissiveIntensity: 0.45,
  });

  for (let index = 0; index < 6; index += 1) {
    const angle = (index / 6) * Math.PI * 2;
    const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), shardMaterial);
    shard.position.set(Math.cos(angle) * 1.9, 1.35 + (index % 2) * 0.55, Math.sin(angle) * 1.9);
    shard.userData.baseY = shard.position.y;
    shard.userData.phase = index * 0.9;
    shard.castShadow = true;
    portalFloaters.push(shard);
    portal.add(shard);
  }

  const portalLight = new THREE.PointLight(0x68ffe8, 2.4, 8);
  portalLight.position.set(0, 2.35, 0.2);
  portal.add(portalLight);

  portal.position.set(0, 0, 0);
  portal.rotation.y = -0.22;
  portal.scale.setScalar(1.12);
  return portal;
}

function createGreekTemple(x: number, z: number, scale: number) {
  const temple = new THREE.Group();
  temple.name = 'ancient-greek-temple';
  const marbleMaterial = new THREE.MeshStandardMaterial({ color: 0xe6dfcf, roughness: 0.62, metalness: 0.02 });
  const wornMarbleMaterial = new THREE.MeshStandardMaterial({ color: 0xcfc4ad, roughness: 0.82, metalness: 0.01 });
  const shadowMaterial = new THREE.MeshStandardMaterial({ color: 0x928870, roughness: 0.9, metalness: 0 });
  const bronzeMaterial = new THREE.MeshStandardMaterial({
    color: 0x9d7438,
    roughness: 0.38,
    metalness: 0.42,
    emissive: 0x241404,
    emissiveIntensity: 0.08,
  });

  const podium = new THREE.Mesh(new THREE.BoxGeometry(19, 1.0, 13.5), wornMarbleMaterial);
  podium.position.y = 0.5;
  podium.castShadow = true;
  podium.receiveShadow = true;
  temple.add(podium);

  const steps: Array<[number, number, number, number]> = [
    [21.5, 0.22, 15.8, 0.11],
    [20.2, 0.22, 14.7, 0.34],
    [18.9, 0.22, 13.6, 0.57],
  ];
  steps.forEach(([width, height, depth, y]) => {
    const step = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), shadowMaterial);
    step.position.y = y;
    step.receiveShadow = true;
    temple.add(step);
    addBoxClimbableSurface(x, z, width * scale, depth * scale, (y + height / 2) * scale, 'temple-step');
  });

  for (const sideZ of [-5.4, 5.4]) {
    for (let index = 0; index < 6; index += 1) {
      const px = -7.1 + index * 2.84;
      temple.add(createGreekColumn(px, sideZ, 3.7, 0.38, marbleMaterial));
      addWorldCollider(x + px * scale, z + sideZ * scale, 0.5 * scale, 'temple-column');
    }
  }

  [-7.1, 7.1].forEach((px) => {
    temple.add(createGreekColumn(px, 0, 3.55, 0.38, marbleMaterial));
    addWorldCollider(x + px * scale, z, 0.5 * scale, 'temple-inner-column');
  });

  const entablature = new THREE.Mesh(new THREE.BoxGeometry(18.6, 0.72, 12.2), marbleMaterial);
  entablature.position.y = 4.42;
  entablature.castShadow = true;
  temple.add(entablature);

  const roof = new THREE.Group();
  const roofMaterial = new THREE.MeshStandardMaterial({ color: 0xbf7a45, roughness: 0.72, metalness: 0 });
  const leftSlope = new THREE.Mesh(new THREE.BoxGeometry(19.4, 0.36, 7.5), roofMaterial);
  leftSlope.position.set(0, 5.08, -2.8);
  leftSlope.rotation.x = -0.27;
  const rightSlope = leftSlope.clone();
  rightSlope.position.z = 2.8;
  rightSlope.rotation.x = 0.27;
  roof.add(leftSlope, rightSlope);
  temple.add(roof);

  const fire = new THREE.PointLight(0xffbc65, 1.6, 10);
  fire.position.set(0, 2.4, 0);
  temple.add(fire);
  const brazier = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.36, 0.32, 18), bronzeMaterial);
  brazier.position.y = 1.34;
  temple.add(brazier);
  addWorldCollider(x, z, 0.58 * scale, 'temple-brazier');

  addBoxClimbableSurface(x, z, 19 * scale, 13.5 * scale, 1.0 * scale, 'temple-podium');
  temple.position.set(x, getFloorSurfaceHeight('greece', x, z), z);
  temple.scale.setScalar(scale);
  return temple;
}

function createGreekColumn(x: number, z: number, height: number, radius: number, material: THREE.Material) {
  const column = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.28, radius * 1.42, 0.28, 28), material);
  base.position.y = 1.04;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.76, radius * 0.92, height, 24), material);
  shaft.position.y = 1.18 + height / 2;
  const capital = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.38, radius * 1.16, 0.32, 28), material);
  capital.position.y = 1.34 + height;
  [base, shaft, capital].forEach((part) => {
    part.castShadow = true;
    part.receiveShadow = true;
    column.add(part);
  });
  column.position.set(x, 0, z);
  return column;
}

function createGreekAgora(x: number, z: number, scale: number) {
  const agora = new THREE.Group();
  agora.name = 'ancient-greek-agora';
  const plazaMaterial = new THREE.MeshStandardMaterial({ color: 0xd0c19b, roughness: 0.94, metalness: 0 });
  const accentMaterial = new THREE.MeshStandardMaterial({ color: 0xb8aa87, roughness: 0.88, metalness: 0 });
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(10.2, 10.9, 0.16, 56), plazaMaterial);
  plaza.position.y = 0.08;
  plaza.receiveShadow = true;
  agora.add(plaza);

  for (let index = 0; index < 12; index += 1) {
    const angle = (index / 12) * Math.PI * 2;
    const marker = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.14, 2.4), accentMaterial);
    marker.position.set(Math.cos(angle) * 8.8, 0.2, Math.sin(angle) * 8.8);
    marker.rotation.y = -angle;
    marker.receiveShadow = true;
    agora.add(marker);
    addBoxClimbableSurface(
      x + marker.position.x * scale,
      z + marker.position.z * scale,
      1.25 * scale,
      2.4 * scale,
      0.27 * scale,
      'agora-stone-marker',
      -angle,
    );
  }

  const obeliskMaterial = new THREE.MeshStandardMaterial({ color: 0xe1d8c3, roughness: 0.7, metalness: 0.02 });
  const obelisk = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.58, 3.8, 5), obeliskMaterial);
  obelisk.position.y = 2.0;
  obelisk.castShadow = true;
  agora.add(obelisk);

  addFlatClimbableSurface(x, z, 10.5 * scale, 0.16 * scale, 'agora-plaza');
  addWorldCollider(x, z, 1.1 * scale, 'agora-obelisk');
  agora.position.set(x, getFloorSurfaceHeight('greece', x, z), z);
  agora.scale.setScalar(scale);
  return agora;
}

function createGreekPathNetwork() {
  const pathGroup = new THREE.Group();
  pathGroup.name = 'ancient-greece-path-network';
  const mainPathMaterial = new THREE.MeshStandardMaterial({
    color: 0xbda26f,
    roughness: 0.98,
    metalness: 0,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
  });
  const sidePathMaterial = new THREE.MeshStandardMaterial({
    color: 0xd0bd8f,
    roughness: 0.96,
    metalness: 0,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
  });

  [
    createGreekPathRibbon([new THREE.Vector2(0, -36), new THREE.Vector2(0, -17), new THREE.Vector2(4, 3), new THREE.Vector2(0, 18), new THREE.Vector2(-4, 38), new THREE.Vector2(0, 55)], 3.4, mainPathMaterial),
    createGreekPathRibbon([new THREE.Vector2(5, 3), new THREE.Vector2(17, 4), new THREE.Vector2(31, 10), new THREE.Vector2(43, 27)], 2.4, sidePathMaterial),
    createGreekPathRibbon([new THREE.Vector2(8, -18), new THREE.Vector2(21, -24), new THREE.Vector2(35, -29), new THREE.Vector2(48, -31)], 2.6, sidePathMaterial),
    createGreekPathRibbon([new THREE.Vector2(-5, 17), new THREE.Vector2(-18, 20), new THREE.Vector2(-35, 23), new THREE.Vector2(-50, 24)], 2.9, sidePathMaterial),
    createGreekPathRibbon([new THREE.Vector2(-3, 38), new THREE.Vector2(-18, 43), new THREE.Vector2(-36, 48), new THREE.Vector2(-52, 55)], 2.1, sidePathMaterial),
    createGreekPathRibbon([new THREE.Vector2(0, 18), new THREE.Vector2(14, 25), new THREE.Vector2(31, 31), new THREE.Vector2(48, 36)], 2.2, sidePathMaterial),
  ].forEach((path) => pathGroup.add(path));

  return pathGroup;
}

function createGreekPathRibbon(points: THREE.Vector2[], width: number, material: THREE.Material, heightOffset = 0.055) {
  const halfWidth = width / 2;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  points.forEach((point, index) => {
    const previous = points[Math.max(index - 1, 0)];
    const next = points[Math.min(index + 1, points.length - 1)];
    const direction = next.clone().sub(previous).normalize();
    const normal = new THREE.Vector2(-direction.y, direction.x).multiplyScalar(halfWidth);

    const leftX = point.x + normal.x;
    const leftZ = point.y + normal.y;
    const rightX = point.x - normal.x;
    const rightZ = point.y - normal.y;
    positions.push(leftX, getFloorSurfaceHeight('greece', leftX, leftZ) + heightOffset, leftZ);
    positions.push(rightX, getFloorSurfaceHeight('greece', rightX, rightZ) + heightOffset, rightZ);
    uvs.push(index / (points.length - 1), 0, index / (points.length - 1), 1);

    if (index < points.length - 1) {
      const base = index * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const path = new THREE.Mesh(geometry, material);
  path.receiveShadow = true;
  return path;
}

function createOffsetGreekPolyline(points: THREE.Vector2[], offset: number) {
  return points.map((point, index) => {
    const previous = points[Math.max(index - 1, 0)];
    const next = points[Math.min(index + 1, points.length - 1)];
    const direction = next.clone().sub(previous).normalize();
    const normal = new THREE.Vector2(-direction.y, direction.x).multiplyScalar(offset);
    return point.clone().add(normal);
  });
}

function createGreekWaterMaterial(opacity = 0.72) {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: opacity },
      uDeepColor: { value: new THREE.Color(0x0b5f76) },
      uShallowColor: { value: new THREE.Color(0x78e8ed) },
      uFoamColor: { value: new THREE.Color(0xd5ffff) },
    },
    vertexShader: `
      varying vec2 vUv;
      varying float vWave;
      uniform float uTime;

      void main() {
        vUv = uv;
        vec3 transformed = position;
        float waveA = sin((position.x * 4.8 + uTime * 1.7));
        float waveB = cos((position.y * 5.6 - uTime * 1.25));
        vWave = waveA * 0.5 + waveB * 0.5;
        transformed.z += vWave * 0.035;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying float vWave;
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uFoamColor;

      void main() {
        float edge = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x) *
          smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.82, vUv.y);
        float ripple = sin((vUv.x * 24.0 + vUv.y * 13.0) + uTime * 2.0) * 0.5 + 0.5;
        float caustic = smoothstep(0.76, 1.0, ripple + vWave * 0.16);
        vec3 color = mix(uShallowColor, uDeepColor, edge * 0.78 + 0.18);
        color = mix(color, uFoamColor, caustic * 0.22);
        gl_FragColor = vec4(color, uOpacity * (0.68 + edge * 0.28));
      }
    `,
  });
  greekWaterMaterials.push(material);
  return material;
}

function createGreekRiverWaterMaterial(opacity = 0.82) {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: opacity },
      uDeepColor: { value: new THREE.Color(0x07334b) },
      uMidColor: { value: new THREE.Color(0x0d7d95) },
      uShallowColor: { value: new THREE.Color(0x83f0dc) },
      uFoamColor: { value: new THREE.Color(0xe9ffff) },
    },
    vertexShader: `
      varying vec2 vUv;
      varying float vWave;
      varying float vDepth;
      uniform float uTime;

      void main() {
        vUv = uv;
        float across = abs(uv.y - 0.5) * 2.0;
        vDepth = 1.0 - smoothstep(0.18, 0.94, across);
        float current = uv.x * 18.0 - uTime * 1.85;
        float crossWave = sin(uv.y * 15.0 + uTime * 1.25);
        vWave = sin(current + crossWave * 0.55) * 0.5 + cos(current * 1.7 + uv.y * 24.0) * 0.5;
        vec3 transformed = position;
        transformed.y += vWave * (0.018 + vDepth * 0.055);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying float vWave;
      varying float vDepth;
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uDeepColor;
      uniform vec3 uMidColor;
      uniform vec3 uShallowColor;
      uniform vec3 uFoamColor;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        float across = abs(vUv.y - 0.5) * 2.0;
        float edgeFoam = smoothstep(0.64, 0.98, across) * (0.48 + 0.52 * noise(vec2(vUv.x * 42.0 - uTime * 2.2, vUv.y * 8.0)));
        float centerShadow = smoothstep(0.28, 0.88, vDepth);
        float flowLine = smoothstep(0.72, 0.98, sin(vUv.x * 58.0 - uTime * 4.6 + noise(vUv * 18.0) * 2.1) * 0.5 + 0.5);
        float caustic = smoothstep(0.55, 1.0, noise(vec2(vUv.x * 30.0 - uTime * 1.7, vUv.y * 18.0 + uTime * 0.35)) + vWave * 0.24);
        vec3 color = mix(uShallowColor, uMidColor, smoothstep(0.04, 0.56, vDepth));
        color = mix(color, uDeepColor, centerShadow * 0.76);
        color = mix(color, uFoamColor, edgeFoam * 0.36 + flowLine * caustic * 0.14);
        float alpha = uOpacity * (0.5 + vDepth * 0.38 + edgeFoam * 0.14);
        gl_FragColor = vec4(color, alpha);
      }
    `,
  });
  greekWaterMaterials.push(material);
  return material;
}

function createGreekFountain(x: number, z: number, scale: number) {
  const fountain = new THREE.Group();
  fountain.name = 'ancient-greek-fountain';
  const stoneMaterial = new THREE.MeshStandardMaterial({ color: 0xd9d0bb, roughness: 0.82, metalness: 0.01 });
  const darkStoneMaterial = new THREE.MeshStandardMaterial({ color: 0x928870, roughness: 0.92, metalness: 0 });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.55, 0.34, 64), darkStoneMaterial);
  base.position.y = 0.17;
  base.castShadow = true;
  base.receiveShadow = true;
  fountain.add(base);

  const basin = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.28, 14, 72), stoneMaterial);
  basin.position.y = 0.56;
  basin.rotation.x = Math.PI / 2;
  basin.castShadow = true;
  basin.receiveShadow = true;
  fountain.add(basin);

  const water = new THREE.Mesh(new THREE.CircleGeometry(2.34, 64), createGreekWaterMaterial(0.64));
  water.position.y = 0.58;
  water.rotation.x = -Math.PI / 2;
  fountain.add(water);

  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.72, 1.24, 24), stoneMaterial);
  pedestal.position.y = 1.05;
  pedestal.castShadow = true;
  pedestal.receiveShadow = true;
  fountain.add(pedestal);

  const upperBowl = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.34, 0.22, 48), stoneMaterial);
  upperBowl.position.y = 1.74;
  upperBowl.castShadow = true;
  upperBowl.receiveShadow = true;
  fountain.add(upperBowl);

  const sprayMaterial = new THREE.MeshBasicMaterial({ color: 0xbdf7ff, transparent: true, opacity: 0.62, depthWrite: false });
  for (let index = 0; index < 8; index += 1) {
    const angle = (index / 8) * Math.PI * 2;
    const streamCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 1.86, 0),
      new THREE.Vector3(Math.cos(angle) * 0.74, 2.15, Math.sin(angle) * 0.74),
      new THREE.Vector3(Math.cos(angle) * 1.45, 0.74, Math.sin(angle) * 1.45),
    ]);
    const stream = new THREE.Mesh(new THREE.TubeGeometry(streamCurve, 14, 0.018, 6, false), sprayMaterial);
    fountain.add(stream);
  }

  const light = new THREE.PointLight(0x9eefff, 0.9, 8);
  light.position.set(0, 1.5, 0);
  fountain.add(light);

  addFlatClimbableSurface(x, z, 3.4 * scale, 0.34 * scale, 'greek-fountain-base');
  addWorldCollider(x, z, 3.15 * scale, 'greek-fountain-basin');
  fountain.position.set(x, getFloorSurfaceHeight('greece', x, z), z);
  fountain.scale.setScalar(scale);
  return fountain;
}

function createGreekHangingGardens(x: number, z: number, scale: number, rotation = 0) {
  const garden = new THREE.Group();
  garden.name = 'ancient-greek-hanging-gardens';
  const terraceMaterial = new THREE.MeshStandardMaterial({ color: 0xcfc2a4, roughness: 0.9, metalness: 0 });
  const wallMaterial = new THREE.MeshStandardMaterial({ color: 0x938a73, roughness: 0.94, metalness: 0 });
  const pathMaterial = new THREE.MeshStandardMaterial({ color: 0xd7c995, roughness: 0.98, metalness: 0 });
  const planterMaterial = new THREE.MeshStandardMaterial({ color: 0xb6a47a, roughness: 0.92, metalness: 0 });
  const leafMaterial = new THREE.MeshStandardMaterial({ color: 0x536f3f, roughness: 0.86, metalness: 0 });
  const leafLightMaterial = new THREE.MeshStandardMaterial({ color: 0x83a95d, roughness: 0.84, metalness: 0 });
  const vineMaterial = new THREE.MeshStandardMaterial({ color: 0x3f6d38, roughness: 0.88, metalness: 0 });
  const flowerMaterial = new THREE.MeshStandardMaterial({ color: 0xd26978, roughness: 0.78, metalness: 0 });
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x69523a, roughness: 0.9, metalness: 0 });

  const localToWorld = (localX: number, localZ: number) => rotatedBoxLocalToWorld(localX * scale, localZ * scale, x, z, rotation);
  const addLocalBoxClimbable = (localX: number, localZ: number, width: number, depth: number, height: number, label: string) => {
    const world = localToWorld(localX, localZ);
    addBoxClimbableSurface(world.x, world.z, width * scale, depth * scale, height * scale, label, rotation);
  };
  const addLocalWorldCollider = (localX: number, localZ: number, radius: number, label: string) => {
    const world = localToWorld(localX, localZ);
    addWorldCollider(world.x, world.z, radius * scale, label);
  };
  const addLocalWorldBox = (localX: number, localZ: number, width: number, depth: number, label: string) => {
    const world = localToWorld(localX, localZ);
    addWorldBoxCollider(world.x, world.z, width * scale, depth * scale, label, rotation);
  };

  [
    { x: 0, z: 0, width: 20, depth: 14, height: 0.38 },
    { x: 0.5, z: -1.1, width: 15.5, depth: 10.6, height: 1.08 },
    { x: 1.2, z: -2.0, width: 10.8, depth: 7.2, height: 1.78 },
  ].forEach((terrace, index) => {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(terrace.width, 0.42, terrace.depth), index === 0 ? wallMaterial : terraceMaterial);
    slab.position.set(terrace.x, terrace.height, terrace.z);
    slab.castShadow = true;
    slab.receiveShadow = true;
    garden.add(slab);
    addLocalBoxClimbable(terrace.x, terrace.z, terrace.width, terrace.depth, terrace.height + 0.22, 'greek-garden-terrace');
    addLocalWorldBox(terrace.x, terrace.z + terrace.depth / 2 - 0.28, terrace.width, 0.62, 'greek-garden-retaining-wall');

    const step = new THREE.Mesh(new THREE.BoxGeometry(3.2 + index * 0.6, 0.2, 1.0), pathMaterial);
    step.position.set(-terrace.width / 2 + 2.2, terrace.height + 0.34, terrace.z + terrace.depth / 2 - 1.6);
    step.rotation.y = -0.34;
    step.castShadow = true;
    step.receiveShadow = true;
    garden.add(step);
  });

  [
    [-7.1, 4.2, 4.4, 0.72],
    [-2.2, 4.25, 3.8, 0.72],
    [3.0, 4.15, 4.2, 0.72],
    [7.4, 3.6, 3.4, 0.72],
    [-5.7, -5.2, 4.2, 1.42],
    [0.2, -5.4, 4.8, 1.42],
    [5.8, -4.6, 3.8, 1.42],
    [-3.2, -2.1, 3.5, 2.1],
    [3.9, -2.4, 3.3, 2.1],
  ].forEach(([localX, localZ, width, height], index) => {
    const planter = new THREE.Mesh(new THREE.BoxGeometry(width, 0.5, 0.82), planterMaterial);
    planter.position.set(localX, height, localZ);
    planter.rotation.y = index % 2 === 0 ? 0.04 : -0.06;
    planter.castShadow = true;
    planter.receiveShadow = true;
    garden.add(planter);

    const greenery = new THREE.Mesh(new THREE.BoxGeometry(width * 0.88, 0.22, 0.7), index % 3 === 0 ? leafLightMaterial : leafMaterial);
    greenery.position.set(localX, height + 0.34, localZ);
    greenery.rotation.y = planter.rotation.y;
    greenery.castShadow = true;
    garden.add(greenery);

    const world = localToWorld(localX, localZ);
    addWorldBoxCollider(world.x, world.z, width * scale, 0.82 * scale, 'greek-garden-planter', rotation + planter.rotation.y);
  });

  [
    [-8.2, -2.8, 1.0],
    [-6.6, 1.4, 0.92],
    [7.4, -1.8, 1.08],
    [8.2, 2.8, 0.96],
    [-1.5, -5.8, 0.9],
    [4.8, -5.8, 0.86],
  ].forEach(([localX, localZ, treeScale]) => {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 1.6 * treeScale, 8), trunkMaterial);
    trunk.position.set(localX, 1.0 * treeScale, localZ);
    trunk.castShadow = true;
    garden.add(trunk);

    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.72 * treeScale, 2.8 * treeScale, 14), leafMaterial);
    crown.position.set(localX, 2.7 * treeScale, localZ);
    crown.castShadow = true;
    crown.receiveShadow = true;
    garden.add(crown);
    addLocalWorldCollider(localX, localZ, 0.8 * treeScale, 'greek-garden-cypress');
  });

  for (let index = 0; index < 28; index += 1) {
    const localX = -8.6 + (index % 7) * 2.8;
    const localZ = -4.2 + Math.floor(index / 7) * 2.35;
    const flower = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), index % 2 === 0 ? flowerMaterial : leafLightMaterial);
    flower.position.set(localX + Math.sin(index) * 0.45, 0.75 + (index % 3) * 0.28, localZ + Math.cos(index * 1.3) * 0.34);
    flower.scale.y = 0.55;
    garden.add(flower);
  }

  [-8.6, -5.8, -3.0, -0.2, 2.6, 5.4, 8.2].forEach((localX, columnIndex) => {
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 2.25, 12), wallMaterial);
    column.position.set(localX, 1.44, 5.45);
    column.castShadow = true;
    column.receiveShadow = true;
    garden.add(column);

    if (columnIndex < 6) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.16, 0.22), wallMaterial);
      beam.position.set(localX + 1.4, 2.55, 5.45);
      beam.castShadow = true;
      garden.add(beam);
    }

    for (let vineIndex = 0; vineIndex < 3; vineIndex += 1) {
      const vine = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.9 + vineIndex * 0.22, 0.055), vineMaterial);
      vine.position.set(localX + vineIndex * 0.24, 2.1 - vineIndex * 0.08, 5.6);
      vine.castShadow = true;
      garden.add(vine);
    }
  });

  const poolGroup = new THREE.Group();
  poolGroup.name = 'deep-garden-reflection-pool';
  poolGroup.position.set(1.6, 2.08, -0.35);
  const poolStoneMaterial = new THREE.MeshStandardMaterial({ color: 0xbfc5a8, roughness: 0.88, metalness: 0 });
  const poolDarkMaterial = new THREE.MeshStandardMaterial({ color: 0x4f6f66, roughness: 0.94, metalness: 0 });
  const poolInnerMaterial = new THREE.MeshStandardMaterial({ color: 0x81927e, roughness: 0.9, metalness: 0 });

  const poolFloor = new THREE.Mesh(new THREE.BoxGeometry(6.7, 0.18, 3.75), poolDarkMaterial);
  poolFloor.position.y = -0.62;
  poolFloor.receiveShadow = true;
  poolGroup.add(poolFloor);

  [
    [0, 0, -2.18, 7.35, 0.56, 0.38],
    [0, 0, 2.18, 7.35, 0.56, 0.38],
    [-3.88, 0, 0, 0.44, 0.56, 4.35],
    [3.88, 0, 0, 0.44, 0.56, 4.35],
  ].forEach(([px, py, pz, width, height, depth]) => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), poolStoneMaterial);
    wall.position.set(px, py, pz);
    wall.castShadow = true;
    wall.receiveShadow = true;
    poolGroup.add(wall);
  });

  [
    [0, -0.34, -1.78, 6.35, 0.48, 0.18],
    [0, -0.34, 1.78, 6.35, 0.48, 0.18],
    [-3.32, -0.34, 0, 0.18, 0.48, 3.25],
    [3.32, -0.34, 0, 0.18, 0.48, 3.25],
  ].forEach(([px, py, pz, width, height, depth]) => {
    const innerWall = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), poolInnerMaterial);
    innerWall.position.set(px, py, pz);
    innerWall.receiveShadow = true;
    poolGroup.add(innerWall);
  });

  const waterSurface = new THREE.Mesh(new THREE.PlaneGeometry(6.22, 3.18, 42, 24), createGreekWaterMaterial(0.78));
  waterSurface.rotation.x = -Math.PI / 2;
  waterSurface.position.y = 0.05;
  poolGroup.add(waterSurface);

  const deepGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(4.9, 2.15),
    new THREE.MeshBasicMaterial({ color: 0x0b5f76, transparent: true, opacity: 0.26, depthWrite: false }),
  );
  deepGlow.rotation.x = -Math.PI / 2;
  deepGlow.position.y = -0.48;
  poolGroup.add(deepGlow);

  const poolLight = new THREE.PointLight(0x7bf4ff, 0.85, 7);
  poolLight.position.set(0, 0.52, 0);
  poolGroup.add(poolLight);

  garden.add(poolGroup);
  addLocalWorldBox(1.6, -0.35, 7.7, 4.55, 'greek-garden-deep-pool');

  garden.position.set(x, getFloorSurfaceHeight('greece', x, z), z);
  garden.rotation.y = rotation;
  garden.scale.setScalar(scale);
  return garden;
}

function createGreekAmphitheater(x: number, z: number, scale: number, rotation = 0.7) {
  const theater = new THREE.Group();
  theater.name = 'ancient-greek-amphitheater';
  const theaterRotation = rotation;
  const stoneMaterial = new THREE.MeshStandardMaterial({ color: 0xc9bfaa, roughness: 0.9, metalness: 0 });
  const wornStoneMaterial = new THREE.MeshStandardMaterial({ color: 0xa89f88, roughness: 0.95, metalness: 0 });
  const lightStoneMaterial = new THREE.MeshStandardMaterial({ color: 0xe0d6bf, roughness: 0.82, metalness: 0.01 });
  const shadowStoneMaterial = new THREE.MeshStandardMaterial({ color: 0x807865, roughness: 0.96, metalness: 0 });
  const bronzeMaterial = new THREE.MeshStandardMaterial({ color: 0x9b6d37, roughness: 0.42, metalness: 0.35 });
  const sandFillMaterial = new THREE.MeshStandardMaterial({ color: 0xcbb887, roughness: 0.98, metalness: 0 });

  const addLocalWorldBoxCollider = (localX: number, localZ: number, width: number, depth: number, label: string, rotation = 0) => {
    const world = rotatedBoxLocalToWorld(localX * scale, localZ * scale, x, z, theaterRotation);
    addWorldBoxCollider(world.x, world.z, width * scale, depth * scale, label, theaterRotation + rotation);
  };

  const addLocalBoxClimbable = (localX: number, localZ: number, width: number, depth: number, height: number, label: string, rotation = 0) => {
    const world = rotatedBoxLocalToWorld(localX * scale, localZ * scale, x, z, theaterRotation);
    addBoxClimbableSurface(world.x, world.z, width * scale, depth * scale, height * scale, label, theaterRotation + rotation);
  };

  const createLocalStatue = (localX: number, localZ: number, rotation: number) => {
    const statue = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.62, 0.28, 18), lightStoneMaterial);
    base.position.y = 0.14;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.3, 0.95, 14), lightStoneMaterial);
    body.position.y = 0.74;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), lightStoneMaterial);
    head.position.y = 1.32;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.1, 0.1), lightStoneMaterial);
    arm.position.set(0.24, 0.98, 0);
    arm.rotation.z = -0.32;
    [base, body, head, arm].forEach((part) => {
      part.castShadow = true;
      part.receiveShadow = true;
      statue.add(part);
    });
    statue.position.set(localX, 0, localZ);
    statue.rotation.y = rotation;
    return statue;
  };

  const earthMoundMaterial = new THREE.MeshStandardMaterial({ color: 0x8d8166, roughness: 0.98, metalness: 0 });
  const earthMound = new THREE.Mesh(new THREE.CylinderGeometry(22.8, 24.8, 0.62, 96), earthMoundMaterial);
  earthMound.position.set(0, 0.02, -1.4);
  earthMound.scale.z = 0.58;
  earthMound.receiveShadow = true;
  theater.add(earthMound);

  const retainingLip = new THREE.Mesh(new THREE.CylinderGeometry(21.2, 21.9, 0.36, 96), shadowStoneMaterial);
  retainingLip.position.set(0, 0.38, -1.4);
  retainingLip.scale.z = 0.56;
  retainingLip.castShadow = true;
  retainingLip.receiveShadow = true;
  theater.add(retainingLip);
  addClimbableSurface({
    x,
    z,
    radius: 23.5 * scale,
    label: 'amphitheater-foundation',
    contains: (worldX, worldZ) => {
      const local = worldToRotatedBoxLocal(worldX, worldZ, x, z, theaterRotation);
      const dx = local.x / (23.5 * scale);
      const dz = (local.z + 1.4 * scale) / (13.8 * scale);
      return dx * dx + dz * dz <= 1;
    },
    heightAt: () => 0.42 * scale,
  });

  for (let row = 0; row < 12; row += 1) {
    const radius = 5.1 + row * 1.18;
    const rowHeight = 0.34 + row * 0.22;
    const blockCount = row < 3 ? 11 : row < 8 ? 15 : 19;
    for (let blockIndex = 0; blockIndex < blockCount; blockIndex += 1) {
      const angle = Math.PI * (0.07 + (blockIndex / (blockCount - 1)) * 0.86);
      const blockWidth = THREE.MathUtils.clamp((Math.PI * radius * 0.86) / blockCount * 0.76, 0.8, 1.35);
      const supportHeight = Math.max(0.18, rowHeight - 0.21);
      const support = new THREE.Mesh(
        new THREE.BoxGeometry(blockWidth * 1.08, supportHeight, 1.12),
        row % 2 === 0 ? shadowStoneMaterial : wornStoneMaterial,
      );
      support.position.set(Math.cos(angle) * radius, supportHeight / 2, -Math.sin(angle) * radius * 0.49);
      support.rotation.y = angle - Math.PI / 2;
      support.castShadow = true;
      support.receiveShadow = true;
      theater.add(support);

      const tread = new THREE.Mesh(new THREE.BoxGeometry(blockWidth * 1.1, 0.18, 1.16), row % 2 === 0 ? wornStoneMaterial : shadowStoneMaterial);
      tread.position.set(Math.cos(angle) * radius, rowHeight - 0.22, -Math.sin(angle) * radius * 0.49);
      tread.rotation.y = angle - Math.PI / 2;
      tread.castShadow = true;
      tread.receiveShadow = true;
      theater.add(tread);

      if (blockIndex === Math.floor(blockCount / 2) || blockIndex === 2 || blockIndex === blockCount - 3) {
        const sandFill = new THREE.Mesh(new THREE.BoxGeometry(blockWidth * 0.92, 0.07, 0.78), sandFillMaterial);
        sandFill.position.set(tread.position.x, rowHeight - 0.08, tread.position.z);
        sandFill.rotation.y = tread.rotation.y;
        sandFill.receiveShadow = true;
        theater.add(sandFill);
        continue;
      }

      const block = new THREE.Mesh(new THREE.BoxGeometry(blockWidth, 0.34, 0.82), row % 2 === 0 ? lightStoneMaterial : stoneMaterial);
      block.position.set(Math.cos(angle) * radius, rowHeight, -Math.sin(angle) * radius * 0.49);
      block.rotation.y = angle - Math.PI / 2;
      block.castShadow = true;
      block.receiveShadow = true;
      theater.add(block);

      const riser = new THREE.Mesh(new THREE.BoxGeometry(blockWidth * 0.96, 0.22, 0.12), shadowStoneMaterial);
      riser.position.set(block.position.x, rowHeight - 0.26, block.position.z + 0.35 * Math.sin(angle));
      riser.rotation.y = block.rotation.y;
      riser.castShadow = true;
      riser.receiveShadow = true;
      theater.add(riser);
    }
  }

  const stage = new THREE.Mesh(new THREE.CylinderGeometry(5.4, 5.9, 0.34, 48), lightStoneMaterial);
  stage.position.set(0, 0.23, 2.15);
  stage.scale.z = 0.58;
  stage.receiveShadow = true;
  stage.castShadow = true;
  theater.add(stage);

  const stageTrim = new THREE.Mesh(new THREE.TorusGeometry(5.7, 0.08, 8, 96), bronzeMaterial);
  stageTrim.position.set(0, 0.44, 2.15);
  stageTrim.rotation.x = Math.PI / 2;
  stageTrim.scale.z = 0.58;
  theater.add(stageTrim);

  const backWall = new THREE.Mesh(new THREE.BoxGeometry(13.4, 2.35, 0.55), wornStoneMaterial);
  backWall.position.set(0, 1.28, 5.05);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  theater.add(backWall);
  addLocalWorldBoxCollider(0, 5.05, 13.4, 0.9, 'amphitheater-skene-wall');

  [-5.6, -3.35, -1.12, 1.12, 3.35, 5.6].forEach((columnX) => {
    const column = createGreekColumn(columnX, 4.55, 2.35, 0.23, lightStoneMaterial);
    column.scale.setScalar(0.82);
    theater.add(column);
    const world = rotatedBoxLocalToWorld(columnX * scale, 4.55 * scale, x, z, theaterRotation);
    addWorldCollider(world.x, world.z, 0.36 * scale, 'amphitheater-column');
  });

  [-7.4, 7.4].forEach((sideX) => {
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.25, 8.8), shadowStoneMaterial);
    sideWall.position.set(sideX, 0.72, -1.3);
    sideWall.rotation.y = sideX < 0 ? -0.52 : 0.52;
    sideWall.castShadow = true;
    sideWall.receiveShadow = true;
    theater.add(sideWall);
    addLocalWorldBoxCollider(sideWall.position.x, sideWall.position.z, 0.95, 9.2, 'amphitheater-retaining-wall', sideWall.rotation.y);

    const statue = createLocalStatue(sideX * 0.92, 2.75, sideX < 0 ? 0.28 : -0.28);
    theater.add(statue);
    const world = rotatedBoxLocalToWorld(sideX * 0.92 * scale, 2.75 * scale, x, z, theaterRotation);
    addWorldCollider(world.x, world.z, 0.56 * scale, 'amphitheater-statue');
  });

  [-3.9, 3.9].forEach((lampX) => {
    const brazier = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 0.32, 18), bronzeMaterial);
    brazier.position.set(lampX, 0.62, 1.0);
    brazier.castShadow = true;
    theater.add(brazier);
    const fire = new THREE.PointLight(0xffb764, 0.95, 8);
    fire.position.set(lampX, 1.08, 1.0);
    theater.add(fire);
    const world = rotatedBoxLocalToWorld(lampX * scale, 1.0 * scale, x, z, theaterRotation);
    addWorldCollider(world.x, world.z, 0.46 * scale, 'amphitheater-brazier');
  });

  const stageWorld = rotatedBoxLocalToWorld(0, 2.15 * scale, x, z, theaterRotation);
  addBoxClimbableSurface(stageWorld.x, stageWorld.z, 11.6 * scale, 6.4 * scale, 0.44 * scale, 'amphitheater-stage', theaterRotation);
  addClimbableSurface({
    x,
    z,
    radius: 21.5 * scale,
    label: 'amphitheater-steps',
    contains: (worldX, worldZ) => {
      const local = worldToRotatedBoxLocal(worldX, worldZ, x, z, theaterRotation);
      const normalizedDistance = Math.hypot(local.x, local.z / 0.47) / scale;
      return local.z <= 1.7 * scale && normalizedDistance >= 4.1 && normalizedDistance <= 20.5;
    },
    heightAt: (worldX, worldZ) => {
      const local = worldToRotatedBoxLocal(worldX, worldZ, x, z, theaterRotation);
      const distance = Math.hypot(local.x, local.z / 0.47) / scale;
      const rowProgress = THREE.MathUtils.clamp((distance - 4.1) / 16.4, 0, 1);
      const steppedProgress = Math.floor(rowProgress * 12) / 12;
      return (0.3 + steppedProgress * 2.72) * scale;
    },
  });
  theater.position.set(x, getFloorSurfaceHeight('greece', x, z), z);
  theater.rotation.y = theaterRotation;
  theater.scale.setScalar(scale);
  return theater;
}

function createGreekHarborEdge() {
  const harbor = new THREE.Group();
  harbor.name = 'aegean-harbor-edge';
  const waterMaterial = new THREE.MeshBasicMaterial({ color: 0x2f9dcc, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide });
  const water = createGreekPathRibbon(
    [
      new THREE.Vector2(-64, -70),
      new THREE.Vector2(-36, -66),
      new THREE.Vector2(0, -69),
      new THREE.Vector2(36, -66),
      new THREE.Vector2(64, -70),
    ],
    18,
    waterMaterial,
  );
  water.name = 'aegean-harbor-water';
  harbor.add(water);

  const quayMaterial = new THREE.MeshStandardMaterial({ color: 0xb8aa89, roughness: 0.86, metalness: 0 });
  const quay = new THREE.Mesh(new THREE.BoxGeometry(86, 0.34, 3.2), quayMaterial);
  quay.position.set(0, 0.22, -55.5);
  quay.receiveShadow = true;
  harbor.add(quay);
  addBoxClimbableSurface(0, -55.5, 86, 3.2, 0.39, 'harbor-quay');
  return harbor;
}

function createOliveTree(x: number, z: number, scale: number) {
  const tree = new THREE.Group();
  tree.name = 'olive-tree';
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x6d5b42, roughness: 0.92, metalness: 0 });
  const leafMaterial = new THREE.MeshStandardMaterial({ color: 0x6f8752, roughness: 0.84, metalness: 0 });
  const leafLightMaterial = new THREE.MeshStandardMaterial({ color: 0x9dac78, roughness: 0.86, metalness: 0 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 2.2, 8), trunkMaterial);
  trunk.position.y = 1.1;
  trunk.rotation.z = 0.12;
  trunk.castShadow = true;
  tree.add(trunk);

  [
    [-0.4, 2.45, 0.05, 1.0, leafMaterial],
    [0.52, 2.56, -0.12, 0.88, leafLightMaterial],
    [0.08, 3.0, 0.24, 0.74, leafMaterial],
  ].forEach(([px, py, pz, radius, material]) => {
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(radius as number, 18, 12), material as THREE.Material);
    canopy.position.set(px as number, py as number, pz as number);
    canopy.scale.y = 0.62;
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    tree.add(canopy);
  });

  tree.position.set(x, getWalkableHeightAt(x, z), z);
  tree.scale.setScalar(scale);
  return tree;
}

function createGreekStatue(x: number, z: number, rotation: number, scale: number) {
  const statue = new THREE.Group();
  statue.name = 'marble-statue';
  const marbleMaterial = new THREE.MeshStandardMaterial({ color: 0xe2ddcf, roughness: 0.68, metalness: 0.01 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.78, 0.36, 18), marbleMaterial);
  base.position.y = 0.18;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 1.34, 14), marbleMaterial);
  body.position.y = 1.02;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12), marbleMaterial);
  head.position.y = 1.88;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.16, 0.16), marbleMaterial);
  arm.position.set(0.36, 1.38, 0);
  arm.rotation.z = -0.32;
  [base, body, head, arm].forEach((part) => {
    part.castShadow = true;
    part.receiveShadow = true;
    statue.add(part);
  });
  statue.position.set(x, getWalkableHeightAt(x, z), z);
  statue.rotation.y = rotation;
  statue.scale.setScalar(scale);
  return statue;
}

function makeGrassTexture() {
  const textureCanvas = document.createElement('canvas');
  textureCanvas.width = 256;
  textureCanvas.height = 256;
  const context = textureCanvas.getContext('2d');

  if (!context) {
    return null;
  }

  context.fillStyle = '#77b94d';
  context.fillRect(0, 0, 256, 256);

  const random = mulberry32(412);
  for (let index = 0; index < 950; index += 1) {
    const x = randomRange(random, -24, 280);
    const y = randomRange(random, -24, 280);
    const radius = randomRange(random, 3, 18);
    const light = randomRange(random, 72, 172);
    const color =
      random() > 0.5
        ? `rgba(${light + 34}, ${Math.min(220, light + 76)}, ${Math.max(30, light - 28)}, ${randomRange(random, 0.025, 0.08)})`
        : `rgba(${Math.max(20, light - 48)}, ${Math.min(180, light + 32)}, ${Math.max(18, light - 52)}, ${randomRange(random, 0.025, 0.075)})`;
    drawWrappedCircleInTile(context, x, y, radius, color, 256);
  }

  for (let index = 0; index < 3600; index += 1) {
    const x = randomRange(random, -16, 272);
    const y = randomRange(random, -16, 272);
    const length = randomRange(random, 3, 13);
    const angle = randomRange(random, -1.1, 1.1);
    const strokeStyle = random() > 0.55 ? 'rgba(226, 255, 155, 0.22)' : 'rgba(28, 92, 34, 0.2)';
    drawWrappedGrassBlade(context, x, y, length, angle, randomRange(random, 0.45, 1.15), strokeStyle, 256);
  }

  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(54, 54);
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return texture;
}

function makeGrassNoiseTexture() {
  const textureCanvas = document.createElement('canvas');
  textureCanvas.width = 512;
  textureCanvas.height = 512;
  const context = textureCanvas.getContext('2d');

  if (!context) {
    return null;
  }

  const imageData = context.createImageData(512, 512);
  const random = mulberry32(1204);

  for (let index = 0; index < imageData.data.length; index += 4) {
    const value = random() * 255;
    const greenBias = random() > 0.5 ? 18 : -12;
    imageData.data[index] = Math.max(0, value - 35);
    imageData.data[index + 1] = Math.min(255, value + greenBias);
    imageData.data[index + 2] = Math.max(0, value - 50);
    imageData.data[index + 3] = randomRange(random, 18, 56);
  }

  context.putImageData(imageData, 0, 0);
  context.globalAlpha = 0.35;
  context.filter = 'blur(2px)';
  context.drawImage(textureCanvas, 0, 0);

  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(8.9, 8.9);
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return texture;
}

function makeGreekTerrainTexture() {
  const textureCanvas = document.createElement('canvas');
  textureCanvas.width = 1024;
  textureCanvas.height = 1024;
  const context = textureCanvas.getContext('2d');

  if (!context) {
    return null;
  }

  context.fillStyle = '#d4bc7d';
  context.fillRect(0, 0, 1024, 1024);

  const random = mulberry32(2703);
  for (let index = 0; index < 18000; index += 1) {
    const x = randomRange(random, -72, 1096);
    const y = randomRange(random, -72, 1096);
    const radius = randomRange(random, 0.35, 2.9);
    const warm = randomRange(random, 154, 228);
    const color =
      random() > 0.46
        ? `rgba(${warm}, ${Math.max(120, warm - 28)}, ${Math.max(74, warm - 72)}, ${randomRange(random, 0.035, 0.12)})`
        : `rgba(${Math.max(96, warm - 72)}, ${Math.max(86, warm - 84)}, ${Math.max(70, warm - 96)}, ${randomRange(random, 0.025, 0.09)})`;
    drawWrappedCircle(context, x, y, radius, color);
  }

  context.strokeStyle = 'rgba(244, 229, 184, 0.16)';
  context.lineWidth = 2;
  for (let index = 0; index < 64; index += 1) {
    const x = randomRange(random, -80, 1104);
    const y = randomRange(random, -80, 1104);
    const length = randomRange(random, 24, 92);
    const angle = randomRange(random, -0.7, 0.7);
    for (const offsetX of [-1024, 0, 1024]) {
      for (const offsetY of [-1024, 0, 1024]) {
        context.beginPath();
        context.moveTo(x + offsetX, y + offsetY);
        context.lineTo(x + offsetX + Math.cos(angle) * length, y + offsetY + Math.sin(angle) * length);
        context.stroke();
      }
    }
  }

  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(28, 28);
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return texture;
}

function makeMoonTexture() {
  const textureCanvas = document.createElement('canvas');
  textureCanvas.width = 1024;
  textureCanvas.height = 1024;
  const context = textureCanvas.getContext('2d');

  if (!context) {
    return null;
  }

  context.fillStyle = '#a2a4a1';
  context.fillRect(0, 0, 1024, 1024);

  const random = mulberry32(1902);
  for (let index = 0; index < 24000; index += 1) {
    const x = randomRange(random, -80, 1104);
    const y = randomRange(random, -80, 1104);
    const radius = randomRange(random, 0.28, 2.3);
    const shade = random() > 0.55 ? randomRange(random, 164, 226) : randomRange(random, 62, 132);
    drawWrappedCircle(context, x, y, radius, `rgba(${shade}, ${shade}, ${shade}, ${randomRange(random, 0.035, 0.13)})`);
  }

  for (let index = 0; index < 82; index += 1) {
    const x = randomRange(random, -70, 1094);
    const y = randomRange(random, -70, 1094);
    const radius = randomRange(random, 8, 54);
    drawWrappedCrater(context, x, y, radius);
  }

  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(26.5, 26.5);
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return texture;
}

function drawWrappedCircle(context: CanvasRenderingContext2D, x: number, y: number, radius: number, fillStyle: string) {
  drawWrappedCircleInTile(context, x, y, radius, fillStyle, 1024);
}

function drawWrappedCircleInTile(context: CanvasRenderingContext2D, x: number, y: number, radius: number, fillStyle: string, tileSize: number) {
  context.fillStyle = fillStyle;
  for (const offsetX of [-tileSize, 0, tileSize]) {
    for (const offsetY of [-tileSize, 0, tileSize]) {
      context.beginPath();
      context.arc(x + offsetX, y + offsetY, radius, 0, Math.PI * 2);
      context.fill();
    }
  }
}

function drawWrappedGrassBlade(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  length: number,
  angle: number,
  lineWidth: number,
  strokeStyle: string,
  tileSize: number,
) {
  context.strokeStyle = strokeStyle;
  context.lineWidth = lineWidth;
  context.lineCap = 'round';
  for (const offsetX of [-tileSize, 0, tileSize]) {
    for (const offsetY of [-tileSize, 0, tileSize]) {
      const startX = x + offsetX;
      const startY = y + offsetY;
      context.beginPath();
      context.moveTo(startX, startY);
      context.lineTo(startX + Math.cos(angle) * length, startY + Math.sin(angle) * length);
      context.stroke();
    }
  }
}

function drawWrappedCrater(context: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  for (const offsetX of [-1024, 0, 1024]) {
    for (const offsetY of [-1024, 0, 1024]) {
      const cx = x + offsetX;
      const cy = y + offsetY;
      const gradientCrater = context.createRadialGradient(cx - radius * 0.28, cy - radius * 0.28, radius * 0.1, cx, cy, radius);
      gradientCrater.addColorStop(0, 'rgba(222, 223, 220, 0.12)');
      gradientCrater.addColorStop(0.42, 'rgba(78, 80, 80, 0.15)');
      gradientCrater.addColorStop(0.72, 'rgba(176, 178, 175, 0.09)');
      gradientCrater.addColorStop(1, 'rgba(255, 255, 255, 0)');
      context.fillStyle = gradientCrater;
      context.beginPath();
      context.arc(cx, cy, radius, 0, Math.PI * 2);
      context.fill();
    }
  }
}

function makeSkyTexture() {
  const textureCanvas = document.createElement('canvas');
  textureCanvas.width = 16;
  textureCanvas.height = 512;
  const context = textureCanvas.getContext('2d');

  if (!context) {
    return null;
  }

  const gradient = context.createLinearGradient(0, 0, 0, 512);
  gradient.addColorStop(0, '#0987ff');
  gradient.addColorStop(0.28, '#35adff');
  gradient.addColorStop(0.58, '#94dcff');
  gradient.addColorStop(0.83, '#d6f4ff');
  gradient.addColorStop(1, '#f4fbff');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 16, 512);

  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeMistTexture() {
  const textureCanvas = document.createElement('canvas');
  textureCanvas.width = 512;
  textureCanvas.height = 256;
  const context = textureCanvas.getContext('2d');

  if (!context) {
    return null;
  }

  const gradient = context.createRadialGradient(256, 128, 10, 256, 128, 250);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 0.78)');
  gradient.addColorStop(0.28, 'rgba(234, 251, 255, 0.42)');
  gradient.addColorStop(0.62, 'rgba(220, 247, 255, 0.16)');
  gradient.addColorStop(1, 'rgba(220, 247, 255, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 512, 256);

  const random = mulberry32(808);
  for (let index = 0; index < 90; index += 1) {
    const x = randomRange(random, 0, 512);
    const y = randomRange(random, 0, 256);
    const radius = randomRange(random, 20, 88);
    const puff = context.createRadialGradient(x, y, 0, x, y, radius);
    puff.addColorStop(0, 'rgba(255, 255, 255, 0.18)');
    puff.addColorStop(1, 'rgba(255, 255, 255, 0)');
    context.fillStyle = puff;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
  }

  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function mulberry32(seed: number) {
  return () => {
    let value = (seed += 0x6d2b79f5);
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function randomRange(random: () => number, min: number, max: number) {
  return min + (max - min) * random();
}

function makeRingTexture() {
  const textureCanvas = document.createElement('canvas');
  textureCanvas.width = 256;
  textureCanvas.height = 256;
  const context = textureCanvas.getContext('2d');

  if (!context) {
    return null;
  }

  context.clearRect(0, 0, 256, 256);
  context.strokeStyle = '#46f2bc';
  context.lineWidth = 10;
  context.beginPath();
  context.arc(128, 128, 96, 0, Math.PI * 2);
  context.stroke();
  context.strokeStyle = 'rgba(255, 207, 90, 0.9)';
  context.lineWidth = 5;
  for (let index = 0; index < 4; index += 1) {
    const angle = index * Math.PI * 0.5;
    context.beginPath();
    context.arc(128, 128, 106, angle + 0.12, angle + 0.48);
    context.stroke();
  }

  return new THREE.CanvasTexture(textureCanvas);
}
