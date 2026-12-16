import { readFile } from 'node:fs/promises';
import { Pool } from 'pg';
import { starterFiles } from './files.js';

export function postgres(connectionString, world = 'default') {
  const pool = new Pool({ connectionString });
  const schemaPath = new URL('./init.sql', import.meta.url);
  return {
    ensureSchema, readState, applyMutationBatch, readAgentFilesystem, upsertFilesystemNode,
    ping: () => pool.query('SELECT 1'),
    close: () => pool.end(),
  };

  async function ensureSchema() {
    if (!/^[\w-]{1,64}$/.test(world)) throw Error('Invalid Studio world');
    // Existing, unbound databases belong to the original default world.
    await pool.query('CREATE TABLE IF NOT EXISTS studio_binding(singleton boolean PRIMARY KEY CHECK(singleton), world text NOT NULL)');
    await pool.query(`INSERT INTO studio_binding VALUES(true, CASE WHEN to_regclass('agents') IS NULL THEN $1 ELSE 'default' END)
      ON CONFLICT DO NOTHING`, [world]);
    const { rows } = await pool.query('SELECT world FROM studio_binding');
    if (rows.length !== 1 || rows[0].world !== world) throw Error('Postgres belongs to another Studio world');
    const schema = await readFile(schemaPath, 'utf8');
    await pool.query(schema);
  }

  async function readState(room = 'meadow') {
    const [agents, types, skills, cards, wiki, events, messages, calls, files] = await Promise.all([
      pool.query('SELECT * FROM agents ORDER BY updated_at DESC LIMIT 50'),
      pool.query('SELECT * FROM agent_types ORDER BY title ASC'),
      pool.query('SELECT * FROM skills ORDER BY title ASC'),
      pool.query('SELECT * FROM agent_cards WHERE room_id=$1 ORDER BY updated_at DESC LIMIT 50', [room]),
      pool.query('SELECT * FROM wiki_pages ORDER BY updated_at DESC LIMIT 50'),
      pool.query('SELECT * FROM agent_events WHERE room_id=$1 ORDER BY created_at DESC LIMIT 100', [room]),
      pool.query('SELECT * FROM conversation_messages WHERE room_id=$1 ORDER BY created_at DESC LIMIT 100', [room]),
      pool.query('SELECT * FROM tool_calls WHERE room_id=$1 ORDER BY created_at DESC LIMIT 100', [room]),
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

    const files = starterFiles(agent);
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

  async function applyMutationBatch(mutations, room = 'meadow') {
    if (!Array.isArray(mutations) || mutations.length > 80) {
      throw new Error('mutations must be an array');
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const mutation of mutations) {
        await applyMutation({ ...mutation, body: { ...mutation.body, room } }, client);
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
        INSERT INTO agent_events (room_id, agent_id, type, label, payload, position_x, position_y, position_z)
        VALUES ($8, $1, $2, $3, $4, $5, $6, $7)
      `,
      [
        agent?.id ?? body.agentId ?? null,
        requireString(body.type, 'type'),
        body.label ?? null,
        JSON.stringify(body.payload ?? {}),
        agent?.position?.x ?? body.position?.x ?? null,
        agent?.position?.y ?? body.position?.y ?? null,
        agent?.position?.z ?? body.position?.z ?? null,
        body.room,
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
        INSERT INTO conversation_messages (room_id,
          conversation_id, agent_id, channel, sender_type, sender_label, body, metadata
        )
        VALUES ($8, $1, $2, $3, $4, $5, $6, $7)
      `,
      [
        conversationId,
        agent?.id ?? body.agentId ?? null,
        requireChannel(body.channel),
        requireSenderType(body.senderType ?? inferSenderType(body.sender)),
        requireString(body.sender, 'sender'),
        requireString(body.body, 'body'),
        JSON.stringify(body.metadata ?? {}),
        body.room,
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
        INSERT INTO tool_calls (room_id,
          agent_id, conversation_id, tool_name, status, input, output, error, started_at, completed_at
        )
        VALUES ($8, $1, $2, $3, $4, $5, $6, $7, NOW(), CASE WHEN $4 IN ('succeeded', 'failed') THEN NOW() ELSE NULL END)
      `,
      [
        agent?.id ?? body.agentId ?? null,
        conversationId,
        requireString(body.toolName, 'toolName'),
        requireCallStatus(body.status ?? 'succeeded'),
        JSON.stringify(body.input ?? {}),
        JSON.stringify(body.output ?? {}),
        body.error ?? null,
        body.room,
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
        INSERT INTO agent_cards (room_id, agent_id, title, body, tags, metadata)
        VALUES ($6, $1, $2, $3, $4, $5)
      `,
      [
        agent?.id ?? body.agentId,
        requireString(body.title, 'title'),
        requireString(body.body, 'body'),
        Array.isArray(body.tags) ? body.tags : [],
        JSON.stringify(body.metadata ?? {}),
        body.room,
      ],
    );
  }

  async function insertSnapshot(body, db = pool) {
    const agent = body.agent;
    validateAgent(agent);
    await upsertAgent(agent, db);

    await db.query(
      `
        INSERT INTO agent_snapshots (room_id,
          agent_id, status, health, energy, selected_tool,
          position_x, position_y, position_z, reason
        )
        VALUES ($10, $1, $2, $3, $4, $5, $6, $7, $8, $9)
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
        body.room,
      ],
    );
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
}
