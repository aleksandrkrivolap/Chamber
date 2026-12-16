import { attachRooms } from './rooms.mjs';
import { createServer } from 'node:http';
import { authenticate, studioAccess, studioBytes, visibleState } from '@gnt/protocol/access';
import { postgres } from '@gnt/storage/postgres';
import { rooms, mutationRoutes } from '@gnt/protocol';

const port = Number(process.env.CHAMBER_API_PORT ?? 8787);
const databaseUrl = process.env.DATABASE_URL ?? 'postgres://chamber:chamber@localhost:55432/chamber';
const ollamaUrl = process.env.OLLAMA_URL ?? 'http://127.0.0.1:11434';
const ollamaModel = process.env.OLLAMA_MODEL ?? 'gemma4:26b';
const ollamaTimeoutMs = Number(process.env.OLLAMA_TIMEOUT_MS ?? 20000);
const world = process.env.WORLD_ID || process.env.VITE_WORLD_ID || 'default';
const origin = process.env.CHAMBER_STUDIO_ORIGIN || 'http://localhost:5173';
const buckets = new Map();

async function authorize(req) {
  const now = Date.now();
  const ip = req.socket.remoteAddress;
  if (req.headers.origin && req.headers.origin !== origin) return { status: 403 };
  let bucket = buckets.get(ip);
  if (!bucket || bucket.until <= now) {
    if (buckets.size >= 4096) {
      for (const [key, value] of buckets) if (value.until <= now) buckets.delete(key);
      if (buckets.size >= 4096) return { status: 429 };
    }
    bucket = { count: 0, until: now + 60000 };
    buckets.set(ip, bucket);
  }
  if (++bucket.count > 180) return { status: 429 };
  const grant = await authenticate(process.env.CHAMBER_STUDIO_GRANTS, world,
    req.headers.authorization, req.headers.upgrade ? req.headers['sec-websocket-protocol'] : undefined);
  return { grant };
}

const store = postgres(databaseUrl, world);
await store.ensureSchema();

const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.headers.origin === origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type');
  }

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

    const auth = await authorize(req);
    const status = auth.status ?? studioAccess(auth.grant, url, req.method, world);
    if (status !== 200) return sendJson(res, status, { error: 'Access denied' });
    if (req.method === 'POST' && Number(req.headers['content-length']) > studioBytes)
      return sendJson(res, 413, { error: 'Body too large' });
    if (req.method === 'GET' && path === '/api/session')
      return sendJson(res, 200, { role: auth.grant.role, world });
    if (req.method === 'GET' && path === '/api/state') {
      sendJson(res, 200, visibleState(auth.grant.role, await store.readState(room)));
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

    sendJson(res, 404, { ok: false, error: 'Not found' });
  } catch (error) {
    if (error.status === 413 || error instanceof SyntaxError)
      return sendJson(res, error.status ?? 400, { error: 'Invalid body' });
    console.error(error.name);
    sendJson(res, 500, { ok: false, error: 'Internal server error' });
  }
});

const closeRooms = attachRooms(server, world, authorize);
server.listen(port, process.env.CHAMBER_API_HOST ?? '127.0.0.1', () => {
  console.log(`API listening on port ${port}`);
});

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

async function shutdown() {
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

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

async function readJson(req) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > studioBytes) {
      req.resume();
      throw Object.assign(Error('Body too large'), { status: 413 });
    }
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString());
}
