import { attachRooms } from './rooms.mjs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { postgres } from '@gnt/storage/postgres';
import { rooms, mutationRoutes } from '@gnt/protocol';

const port = Number(process.env.CHAMBER_API_PORT ?? 8787);
const databaseUrl = process.env.DATABASE_URL ?? 'postgres://chamber:chamber@localhost:55432/chamber';
const projectRoot = fileURLToPath(new URL('../..', import.meta.url));
const ollamaUrl = process.env.OLLAMA_URL ?? 'http://127.0.0.1:11434';
const ollamaModel = process.env.OLLAMA_MODEL ?? 'gemma4:26b';
const ollamaTimeoutMs = Number(process.env.OLLAMA_TIMEOUT_MS ?? 20000);
const devTerminalCommand = process.env.CHAMBER_DEV_TERMINAL_COMMAND ?? 'codex exec --skip-git-repo-check --sandbox workspace-write --color never -';
const devTerminalEnabled = process.env.CHAMBER_DEV_TERMINAL === '1';
const devTerminalClients = new Set();
let devTerminal = null;
const devTerminalBuffer = [];

const store = postgres(databaseUrl);
await store.ensureSchema();

const server = createServer(async (req, res) => {
  setCorsHeaders(res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  try {
    const url = new URL(req.url, 'http://localhost');
    const room = url.searchParams.get('room') ?? 'meadow';
    if (!rooms.includes(room)) {
      sendJson(res, 400, { ok: false, error: 'Unknown room' });
      return;
    }
    const path = url.pathname;
    if (req.method === 'GET' && path === '/health') {
      await store.ping();
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'GET' && path === '/api/state') {
      sendJson(res, 200, await store.readState(room));
      return;
    }

    if (req.method === 'POST' && path === '/api/sync/batch') {
      const body = await readJson(req);
      await store.applyMutationBatch(body.mutations, room);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'GET' && path.startsWith('/api/agents/') && path.endsWith('/fs')) {
      const agentId = decodeURIComponent(path.split('/')[3]);
      sendJson(res, 200, await store.readAgentFilesystem(agentId));
      return;
    }

    if (req.method === 'POST' && mutationRoutes.has(path)) {
      await store.applyMutationBatch([{ path, body: await readJson(req) }], room);
      sendJson(res, mutationRoutes.get(path), { ok: true });
      return;
    }

    if (req.method === 'POST' && path === '/api/fs/upsert') {
      const body = await readJson(req);
      await store.upsertFilesystemNode(body);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'POST' && path === '/api/ai/next-action') {
      const body = await readJson(req);
      sendJson(res, 200, await chooseNextAgentAction(body));
      return;
    }

    if (req.method === 'GET' && path === '/api/dev-terminal/status') {
      sendJson(res, 200, getDevTerminalStatus());
      return;
    }

    if (req.method === 'GET' && path === '/api/dev-terminal/events') {
      openDevTerminalEvents(req, res);
      return;
    }

    if (req.method === 'POST' && path === '/api/dev-terminal/start') {
      sendJson(res, 200, await startDevTerminal());
      return;
    }

    if (req.method === 'POST' && path === '/api/dev-terminal/input') {
      const body = await readJson(req);
      sendJson(res, 200, writeDevTerminalInput(body.input));
      return;
    }

    if (req.method === 'POST' && path === '/api/dev-terminal/stop') {
      sendJson(res, 200, stopDevTerminal());
      return;
    }

    sendJson(res, 404, { ok: false, error: 'Not found' });
  } catch (error) {
    console.error(error);
    sendJson(res, 500, { ok: false, error: 'Internal server error' });
  }
});

const closeRooms = attachRooms(server, process.env.VITE_WORLD_ID || 'default');
server.listen(port, process.env.CHAMBER_API_HOST ?? '127.0.0.1', () => {
  console.log(`API listening on port ${port}`);
});

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

async function shutdown() {
  if (devTerminal?.process) {
    devTerminal.process.kill('SIGTERM');
  }
  closeRooms();
  await store.close();
  server.close(() => process.exit(0));
}

async function chooseNextAgentAction(body) {
  const availableActions = Array.isArray(body.availableActions) ? body.availableActions : [];
  const allowedIds = new Set(availableActions.map((action) => action?.id).filter((id) => typeof id === 'string'));
  if (!allowedIds.size) {
    return { ok: false, actionId: null, source: 'none', error: 'No available actions' };
  }

  const prompt = [
    'You are choosing the next autonomous action for one agent in a 3D world.',
    'Return strict JSON only, no markdown.',
    'Schema: {"actionId":"one available id","reason":"short reason"}',
    '',
    `Agent: ${JSON.stringify(body.agent ?? {})}`,
    `Nearby agents: ${JSON.stringify(body.nearbyAgents ?? [])}`,
    `Recent events: ${JSON.stringify(body.recentEvents ?? [])}`,
    `Available actions: ${JSON.stringify(availableActions)}`,
  ].join('\n');

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), ollamaTimeoutMs);
    const response = await fetch(`${ollamaUrl}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: ollamaModel,
        prompt,
        stream: false,
        format: 'json',
        options: {
          temperature: 0.55,
          num_predict: 96,
        },
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!response.ok) {
      throw new Error(`Ollama failed: ${response.status}`);
    }

    const data = await response.json();
    const parsed = parseOllamaJson(data.response);
    const actionId = typeof parsed.actionId === 'string' ? parsed.actionId : null;
    if (!actionId || !allowedIds.has(actionId)) {
      return { ok: false, actionId: null, source: 'ollama', model: ollamaModel, error: 'Model returned unavailable action' };
    }

    return {
      ok: true,
      actionId,
      reason: typeof parsed.reason === 'string' ? parsed.reason : '',
      source: 'ollama',
      model: ollamaModel,
    };
  } catch (error) {
    return {
      ok: false,
      actionId: null,
      source: 'ollama',
      model: ollamaModel,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

function parseOllamaJson(value) {
  if (typeof value !== 'string') {
    return {};
  }

  try {
    return JSON.parse(value);
  } catch {
    const match = value.match(/\{[\s\S]*\}/);
    if (!match) {
      return {};
    }
    try {
      return JSON.parse(match[0]);
    } catch {
      return {};
    }
  }
}

function getDevTerminalStatus() {
  return {
    ok: true,
    enabled: devTerminalEnabled,
    running: Boolean(devTerminal?.process && !devTerminal.process.killed),
    command: devTerminalCommand,
    cwd: projectRoot,
  };
}

async function startDevTerminal() {
  if (!devTerminalEnabled) {
    return { ok: false, error: 'Dev terminal is disabled. Set CHAMBER_DEV_TERMINAL=1 to enable it.' };
  }

  broadcastDevTerminal('status', { running: Boolean(devTerminal?.process && !devTerminal.process.killed), command: devTerminalCommand, cwd: projectRoot });
  return getDevTerminalStatus();
}

function writeDevTerminalInput(input) {
  if (typeof input !== 'string') {
    return { ok: false, error: 'input must be a string' };
  }

  const prompt = input.trim();
  if (!prompt) {
    return { ok: false, error: 'input is empty' };
  }

  if (!devTerminalEnabled) {
    return { ok: false, error: 'Dev terminal is disabled. Set CHAMBER_DEV_TERMINAL=1 to enable it.' };
  }

  if (devTerminal?.process && !devTerminal.process.killed) {
    return { ok: false, error: 'Codex is already running. Wait for it to finish or press Stop.' };
  }

  runCodexPrompt(prompt);
  return { ok: true };
}

function stopDevTerminal() {
  if (!devTerminal?.process || devTerminal.process.killed) {
    return { ok: true, running: false };
  }

  windowedKill(devTerminal.process);
  return { ok: true, running: false };
}

function runCodexPrompt(prompt) {
  const child = spawn('codex', [
    'exec',
    '--skip-git-repo-check',
    '--sandbox',
    'workspace-write',
    '--color',
    'never',
    '-',
  ], {
    cwd: projectRoot,
    env: {
      ...process.env,
      TERM: 'xterm-256color',
      NO_COLOR: '1',
    },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  devTerminal = {
    process: child,
    command: devTerminalCommand,
    startedAt: new Date().toISOString(),
  };

  const header = `\n[codex exec] ${new Date().toLocaleTimeString()}\n${prompt}\n\n`;
  rememberDevTerminalOutput(header);
  broadcastDevTerminal('output', { text: header });
  broadcastDevTerminal('status', { running: true, command: devTerminalCommand, cwd: projectRoot });

  child.stdin.end(prompt);

  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    publishDevTerminalOutput(chunk);
  });

  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    publishDevTerminalOutput(chunk);
  });

  child.on('exit', (code) => {
    const footer = `\n[codex exit ${code ?? 0}]\n`;
    rememberDevTerminalOutput(footer);
    broadcastDevTerminal('output', { text: footer });
    broadcastDevTerminal('exit', { code });
    devTerminal = null;
  });
}

function windowedKill(child) {
  setTimeout(() => {
    if (!child.killed) {
      child.kill('SIGTERM');
    }
  }, 250);
  setTimeout(() => {
    if (!child.killed) {
      child.kill('SIGKILL');
    }
  }, 2000);
}

function openDevTerminalEvents(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'Access-Control-Allow-Origin': '*',
  });
  res.write('\n');
  devTerminalClients.add(res);

  for (const text of devTerminalBuffer) {
    writeSse(res, 'output', { text });
  }
  writeSse(res, 'status', getDevTerminalStatus());

  req.on('close', () => {
    devTerminalClients.delete(res);
  });
}

function rememberDevTerminalOutput(text) {
  devTerminalBuffer.push(text);
  if (devTerminalBuffer.length > 300) {
    devTerminalBuffer.splice(0, devTerminalBuffer.length - 300);
  }
}

function publishDevTerminalOutput(text) {
  const clean = sanitizeDevTerminalOutput(text);
  if (!clean) {
    return;
  }

  rememberDevTerminalOutput(clean);
  broadcastDevTerminal('output', { text: clean });
}

function sanitizeDevTerminalOutput(text) {
  if (text.includes('failed to warm featured plugin ids cache')) {
    return '';
  }

  return text
    .split('\n')
    .filter((line) => !line.includes('WARN codex_core_plugins::manifest'))
    .filter((line) => !line.includes('failed to record rollout items'))
    .join('\n');
}

function broadcastDevTerminal(event, payload) {
  for (const client of devTerminalClients) {
    writeSse(client, event, payload);
  }
}

function writeSse(res, event, payload) {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 1024) {
        reject(new Error('Request body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
  });
}
