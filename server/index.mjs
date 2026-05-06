import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { Pool } from 'pg';

const port = Number(process.env.CHAMBER_API_PORT ?? 8787);
const databaseUrl = process.env.DATABASE_URL ?? 'postgres://chamber:chamber@localhost:55432/chamber';
const schemaPath = fileURLToPath(new URL('../db/init.sql', import.meta.url));
const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const ollamaUrl = process.env.OLLAMA_URL ?? 'http://127.0.0.1:11434';
const ollamaModel = process.env.OLLAMA_MODEL ?? 'gemma4:26b';
const ollamaTimeoutMs = Number(process.env.OLLAMA_TIMEOUT_MS ?? 20000);
const devTerminalCommand = process.env.CHAMBER_DEV_TERMINAL_COMMAND ?? 'codex exec --skip-git-repo-check --sandbox workspace-write --color never -';
const devTerminalEnabled = process.env.CHAMBER_DEV_TERMINAL !== '0';
const devTerminalClients = new Set();
let devTerminal = null;
const devTerminalBuffer = [];

const pool = new Pool({
  connectionString: databaseUrl,
});

await ensureSchema();

const server = createServer(async (req, res) => {
  setCorsHeaders(res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  try {
    if (req.method === 'GET' && req.url === '/health') {
      await pool.query('SELECT 1');
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'GET' && req.url === '/api/state') {
      sendJson(res, 200, await readState());
      return;
    }

    if (req.method === 'POST' && req.url === '/api/sync/batch') {
      const body = await readJson(req);
      await applyMutationBatch(body.mutations);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'GET' && req.url?.startsWith('/api/agents/') && req.url.endsWith('/fs')) {
      const agentId = decodeURIComponent(req.url.split('/')[3]);
      sendJson(res, 200, await readAgentFilesystem(agentId));
      return;
    }

    if (req.method === 'POST' && req.url === '/api/agents/upsert') {
      const body = await readJson(req);
      await upsertAgent(body.agent);
      await ensureAgentFilesystem(body.agent);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'POST' && req.url === '/api/agents/delete') {
      const body = await readJson(req);
      await deleteAgent(body.agentId);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'POST' && req.url === '/api/events') {
      const body = await readJson(req);
      await insertEvent(body);
      sendJson(res, 201, { ok: true });
      return;
    }

    if (req.method === 'POST' && req.url === '/api/chats') {
      const body = await readJson(req);
      await insertChat(body);
      sendJson(res, 201, { ok: true });
      return;
    }

    if (req.method === 'POST' && req.url === '/api/calls') {
      const body = await readJson(req);
      await insertToolCall(body);
      sendJson(res, 201, { ok: true });
      return;
    }

    if (req.method === 'POST' && req.url === '/api/cards') {
      const body = await readJson(req);
      await insertAgentCard(body);
      sendJson(res, 201, { ok: true });
      return;
    }

    if (req.method === 'POST' && req.url === '/api/snapshots') {
      const body = await readJson(req);
      await insertSnapshot(body);
      sendJson(res, 201, { ok: true });
      return;
    }

    if (req.method === 'POST' && req.url === '/api/fs/upsert') {
      const body = await readJson(req);
      await upsertFilesystemNode(body);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'POST' && req.url === '/api/ai/next-action') {
      const body = await readJson(req);
      sendJson(res, 200, await chooseNextAgentAction(body));
      return;
    }

    if (req.method === 'GET' && req.url === '/api/dev-terminal/status') {
      sendJson(res, 200, getDevTerminalStatus());
      return;
    }

    if (req.method === 'GET' && req.url === '/api/dev-terminal/events') {
      openDevTerminalEvents(req, res);
      return;
    }

    if (req.method === 'POST' && req.url === '/api/dev-terminal/start') {
      sendJson(res, 200, await startDevTerminal());
      return;
    }

    if (req.method === 'POST' && req.url === '/api/dev-terminal/input') {
      const body = await readJson(req);
      sendJson(res, 200, writeDevTerminalInput(body.input));
      return;
    }

    if (req.method === 'POST' && req.url === '/api/dev-terminal/stop') {
      sendJson(res, 200, stopDevTerminal());
      return;
    }

    sendJson(res, 404, { ok: false, error: 'Not found' });
  } catch (error) {
    console.error(error);
    sendJson(res, 500, { ok: false, error: 'Internal server error' });
  }
});

server.listen(port, () => {
  console.log(`Chamber API listening on http://localhost:${port}`);
});

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

async function shutdown() {
  if (devTerminal?.process) {
    devTerminal.process.kill('SIGTERM');
  }
  await pool.end();
  server.close(() => process.exit(0));
}

async function ensureSchema() {
  const schema = await readFile(schemaPath, 'utf8');
  await pool.query(schema);
}

async function readState() {
  const [agents, types, skills, cards, wiki, events, messages, calls, files] = await Promise.all([
    pool.query('SELECT * FROM agents ORDER BY updated_at DESC LIMIT 50'),
    pool.query('SELECT * FROM agent_types ORDER BY title ASC'),
    pool.query('SELECT * FROM skills ORDER BY title ASC'),
    pool.query('SELECT * FROM agent_cards ORDER BY updated_at DESC LIMIT 50'),
    pool.query('SELECT * FROM wiki_pages ORDER BY updated_at DESC LIMIT 50'),
    pool.query('SELECT * FROM agent_events ORDER BY created_at DESC LIMIT 100'),
    pool.query('SELECT * FROM conversation_messages ORDER BY created_at DESC LIMIT 100'),
    pool.query('SELECT * FROM tool_calls ORDER BY created_at DESC LIMIT 100'),
    pool.query('SELECT * FROM agent_fs_nodes ORDER BY agent_id ASC, path ASC LIMIT 500'),
  ]);

  return {
    ok: true,
    agents: agents.rows,
    agentTypes: types.rows,
    skills: skills.rows,
    cards: cards.rows,
    wiki: wiki.rows,
    events: events.rows,
    messages: messages.rows,
    calls: calls.rows,
    files: files.rows,
  };
}

async function upsertAgent(agent, db = pool) {
  validateAgent(agent);

  await db.query(
    `
      INSERT INTO agents (
        id, agent_type_id, name, callsign, role, summary, status, health, energy,
        selected_tool, position_x, position_y, position_z, profile, memory, updated_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, NOW())
      ON CONFLICT (id) DO UPDATE SET
        agent_type_id = EXCLUDED.agent_type_id,
        name = EXCLUDED.name,
        callsign = EXCLUDED.callsign,
        role = EXCLUDED.role,
        summary = EXCLUDED.summary,
        status = EXCLUDED.status,
        health = EXCLUDED.health,
        energy = EXCLUDED.energy,
        selected_tool = EXCLUDED.selected_tool,
        position_x = EXCLUDED.position_x,
        position_y = EXCLUDED.position_y,
        position_z = EXCLUDED.position_z,
        profile = EXCLUDED.profile || jsonb_build_object(
          'color', COALESCE(agents.profile->'color', EXCLUDED.profile->'color'),
          'modelUrl', COALESCE(agents.profile->'modelUrl', EXCLUDED.profile->'modelUrl'),
          'visualAsset', COALESCE(agents.profile->'visualAsset', EXCLUDED.profile->'visualAsset')
        ),
        memory = agents.memory || EXCLUDED.memory,
        updated_at = NOW()
    `,
    [
      agent.id,
      agent.agentTypeId ?? 'field-operator',
      agent.name,
      agent.callsign,
      agent.role,
      agent.summary ?? '',
      agent.status,
      Math.round(agent.health),
      Math.round(agent.energy),
      agent.selectedTool,
      Number(agent.position.x),
      Number(agent.position.y),
      Number(agent.position.z),
      JSON.stringify(agent.profile ?? {}),
      JSON.stringify(agent.memory ?? {}),
    ],
  );
}

async function ensureAgentFilesystem(agent, db = pool) {
  if (!agent?.id) {
    return;
  }

  const name = agent.name ?? agent.callsign ?? agent.id;
  const callsign = agent.callsign ?? agent.id;
  const role = agent.role ?? 'Field Operator';
  const files = [
    ['folder', 'root', '/', '', 'inode/directory', { seed: true }],
    ['folder', 'memory', '/memory', '', 'inode/directory', { seed: true }],
    ['folder', 'tasks', '/tasks', '', 'inode/directory', { seed: true }],
    ['folder', 'logs', '/logs', '', 'inode/directory', { seed: true }],
    ['file', 'heartbeat.md', '/heartbeat.md', `# Heartbeat\n\nStatus: ${agent.status ?? 'online'}\nEnergy: ${agent.energy ?? 'unknown'}\n`, 'text/markdown', { seed: true, kind: 'heartbeat' }],
    ['file', 'soul.md', '/soul.md', `# Soul\n\nI am ${name} (${callsign}), a persistent Chamber agent.\n\nI can move, scan, hold, report, chat, and interact with the environment through tools.\n`, 'text/markdown', { seed: true, kind: 'soul' }],
    ['file', 'profile.md', '/profile.md', `# Profile\n\nName: ${name}\nCallsign: ${callsign}\nRole: ${role}\n`, 'text/markdown', { seed: true, kind: 'profile' }],
    ['file', 'tools.md', '/tools.md', '# Tools\n\n- move\n- scan\n- hold\n- report\n- chat\n', 'text/markdown', { seed: true, kind: 'tools' }],
  ];

  for (const [nodeType, fileName, path, content, mimeType, metadata] of files) {
    await db.query(
      `
        INSERT INTO agent_fs_nodes (agent_id, parent_id, node_type, name, path, content, mime_type, metadata)
        VALUES ($1, NULL, $2, $3, $4, $5, $6, $7)
        ON CONFLICT (agent_id, path) DO NOTHING
      `,
      [agent.id, nodeType, fileName, path, content, mimeType, JSON.stringify(metadata)],
    );
  }
}

async function readAgentFilesystem(agentId) {
  const result = await pool.query(
    `
      SELECT * FROM agent_fs_nodes
      WHERE agent_id = $1
      ORDER BY path ASC
    `,
    [requireString(agentId, 'agentId')],
  );

  return {
    ok: true,
    agentId,
    nodes: result.rows,
  };
}

async function upsertFilesystemNode(body) {
  await pool.query(
    `
      INSERT INTO agent_fs_nodes (agent_id, parent_id, node_type, name, path, content, mime_type, metadata)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (agent_id, path) DO UPDATE SET
        name = EXCLUDED.name,
        node_type = EXCLUDED.node_type,
        content = EXCLUDED.content,
        mime_type = EXCLUDED.mime_type,
        metadata = EXCLUDED.metadata,
        updated_at = NOW()
    `,
    [
      requireString(body.agentId, 'agentId'),
      body.parentId ?? null,
      requireFilesystemNodeType(body.nodeType),
      requireString(body.name, 'name'),
      requireString(body.path, 'path'),
      body.content ?? '',
      body.mimeType ?? 'text/markdown',
      JSON.stringify(body.metadata ?? {}),
    ],
  );
}

async function deleteAgent(agentId, db = pool) {
  await db.query('DELETE FROM agents WHERE id = $1', [requireString(agentId, 'agentId')]);
}

async function applyMutationBatch(mutations) {
  if (!Array.isArray(mutations)) {
    throw new Error('mutations must be an array');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const mutation of mutations.slice(0, 80)) {
      await applyMutation(mutation, client);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function applyMutation(mutation, client = pool) {
  const path = requireString(mutation?.path, 'path');
  const body = mutation?.body ?? {};
  switch (path) {
    case '/api/agents/upsert':
      await upsertAgent(body.agent, client);
      await ensureAgentFilesystem(body.agent, client);
      break;
    case '/api/agents/delete':
      await deleteAgent(body.agentId, client);
      break;
    case '/api/events':
      await insertEvent(body, client);
      break;
    case '/api/chats':
      await insertChat(body, client);
      break;
    case '/api/calls':
      await insertToolCall(body, client);
      break;
    case '/api/cards':
      await insertAgentCard(body, client);
      break;
    case '/api/snapshots':
      await insertSnapshot(body, client);
      break;
    default:
      throw new Error(`Unsupported batch mutation path: ${path}`);
  }
}

async function insertEvent(body, db = pool) {
  const agent = body.agent;
  if (agent) {
    await upsertAgent(agent, db);
  }

  await db.query(
    `
      INSERT INTO agent_events (agent_id, type, label, payload, position_x, position_y, position_z)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
    `,
    [
      agent?.id ?? body.agentId ?? null,
      requireString(body.type, 'type'),
      body.label ?? null,
      JSON.stringify(body.payload ?? {}),
      agent?.position?.x ?? body.position?.x ?? null,
      agent?.position?.y ?? body.position?.y ?? null,
      agent?.position?.z ?? body.position?.z ?? null,
    ],
  );
}

async function insertChat(body, db = pool) {
  const agent = body.agent;
  if (agent) {
    await upsertAgent(agent, db);
  }

  const conversationId = await ensureConversation({
    channel: requireChannel(body.channel),
    agentId: agent?.id ?? body.agentId ?? null,
    title: body.channel === 'global' ? 'Global Squad Chat' : `${agent?.callsign ?? body.agentId} Dialogue`,
  }, db);

  await db.query(
    `
      INSERT INTO conversation_messages (
        conversation_id, agent_id, channel, sender_type, sender_label, body, metadata
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
    `,
    [
      conversationId,
      agent?.id ?? body.agentId ?? null,
      requireChannel(body.channel),
      requireSenderType(body.senderType ?? inferSenderType(body.sender)),
      requireString(body.sender, 'sender'),
      requireString(body.body, 'body'),
      JSON.stringify(body.metadata ?? {}),
    ],
  );
}

async function insertToolCall(body, db = pool) {
  const agent = body.agent;
  if (agent) {
    await upsertAgent(agent, db);
  }

  const conversationId = body.channel
    ? await ensureConversation({
        channel: requireChannel(body.channel),
        agentId: agent?.id ?? body.agentId ?? null,
        title: body.channel === 'global' ? 'Global Squad Chat' : `${agent?.callsign ?? body.agentId} Dialogue`,
      }, db)
    : null;

  await db.query(
    `
      INSERT INTO tool_calls (
        agent_id, conversation_id, tool_name, status, input, output, error, started_at, completed_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), CASE WHEN $4 IN ('succeeded', 'failed') THEN NOW() ELSE NULL END)
    `,
    [
      agent?.id ?? body.agentId ?? null,
      conversationId,
      requireString(body.toolName, 'toolName'),
      requireCallStatus(body.status ?? 'succeeded'),
      JSON.stringify(body.input ?? {}),
      JSON.stringify(body.output ?? {}),
      body.error ?? null,
    ],
  );
}

async function insertAgentCard(body, db = pool) {
  const agent = body.agent;
  if (agent) {
    await upsertAgent(agent, db);
  }

  await db.query(
    `
      INSERT INTO agent_cards (agent_id, title, body, tags, metadata)
      VALUES ($1, $2, $3, $4, $5)
    `,
    [
      agent?.id ?? body.agentId,
      requireString(body.title, 'title'),
      requireString(body.body, 'body'),
      Array.isArray(body.tags) ? body.tags : [],
      JSON.stringify(body.metadata ?? {}),
    ],
  );
}

async function insertSnapshot(body, db = pool) {
  const agent = body.agent;
  validateAgent(agent);
  await upsertAgent(agent, db);

  await db.query(
    `
      INSERT INTO agent_snapshots (
        agent_id, status, health, energy, selected_tool,
        position_x, position_y, position_z, reason
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    `,
    [
      agent.id,
      agent.status,
      Math.round(agent.health),
      Math.round(agent.energy),
      agent.selectedTool,
      agent.position.x,
      agent.position.y,
      agent.position.z,
      body.reason ?? null,
    ],
  );
}

async function chooseNextAgentAction(body) {
  const availableActions = Array.isArray(body.availableActions) ? body.availableActions : [];
  const allowedIds = new Set(availableActions.map((action) => action?.id).filter((id) => typeof id === 'string'));
  if (!allowedIds.size) {
    return { ok: false, actionId: null, source: 'none', error: 'No available actions' };
  }

  const prompt = [
    'You are choosing the next autonomous action for one Chamber 3D agent.',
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

async function ensureConversation({ channel, agentId, title }, db = pool) {
  const conversationKey = channel === 'global' ? 'global:main' : `agent:${agentId}`;
  const result = await db.query(
    `
      INSERT INTO conversations (conversation_key, scope, agent_id, title, updated_at)
      VALUES ($1, $2, $3, $4, NOW())
      ON CONFLICT (conversation_key) DO UPDATE SET
        title = EXCLUDED.title,
        updated_at = NOW()
      RETURNING id
    `,
    [conversationKey, channel, channel === 'global' ? null : agentId, title],
  );

  return result.rows[0].id;
}

function validateAgent(agent) {
  if (!agent || typeof agent !== 'object') {
    throw new Error('agent is required');
  }

  requireString(agent.id, 'agent.id');
  requireString(agent.name, 'agent.name');
  requireString(agent.callsign, 'agent.callsign');
  requireString(agent.role, 'agent.role');
  requireString(agent.status, 'agent.status');
  requireString(agent.selectedTool, 'agent.selectedTool');

  if (!agent.position || typeof agent.position !== 'object') {
    throw new Error('agent.position is required');
  }
}

function requireString(value, field) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`${field} must be a non-empty string`);
  }
  return value;
}

function requireChannel(value) {
  if (value !== 'agent' && value !== 'global') {
    throw new Error('channel must be agent or global');
  }
  return value;
}

function requireSenderType(value) {
  if (!['user', 'agent', 'system', 'tool'].includes(value)) {
    throw new Error('senderType must be user, agent, system, or tool');
  }
  return value;
}

function requireCallStatus(value) {
  if (!['queued', 'running', 'succeeded', 'failed'].includes(value)) {
    throw new Error('status must be queued, running, succeeded, or failed');
  }
  return value;
}

function requireFilesystemNodeType(value) {
  if (value !== 'folder' && value !== 'file') {
    throw new Error('nodeType must be folder or file');
  }
  return value;
}

function inferSenderType(sender) {
  if (sender === 'You' || sender === 'Commander') {
    return 'user';
  }
  if (sender === 'Command') {
    return 'system';
  }
  return 'agent';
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
