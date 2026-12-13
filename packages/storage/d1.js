import { starterFiles } from './files.js';

const historyKinds = new Map([
  ['/api/chats', 'messages'], ['/api/events', 'events'], ['/api/cards', 'cards'],
  ['/api/calls', 'calls'], ['/api/snapshots', 'snapshots'],
]);

export function d1(db, world, room) {
  const query = (sql, ...values) => db.prepare(sql).bind(world, ...values);
  const file = (agentId, path, node, overwrite) => query(
    'INSERT INTO files (world_id, agent_id, path, data) VALUES (?, ?, ?, ?) ON CONFLICT(world_id, agent_id, path) ' +
    (overwrite ? 'DO UPDATE SET data=excluded.data' : 'DO NOTHING'),
    agentId, path, JSON.stringify({ ...node, agent_id: agentId, path }),
  );

  function statements({ path, body }) {
    if (path === '/api/agents/delete') {
      return [query('DELETE FROM agents WHERE world_id=? AND id=?', body.agentId)];
    }
    const writes = [];
    const { agent, ...entry } = body;
    if (agent) {
      if (!agent.id || !agent.name || !agent.position) throw new Error('Invalid agent');
      const { x, y, z } = agent.position;
      const data = { ...agent, agent_type_id: agent.agentTypeId, selected_tool: agent.selectedTool,
        position_x: x, position_y: y, position_z: z };
      writes.push(query(
        'INSERT INTO agents VALUES (?, ?, ?) ON CONFLICT(world_id, id) DO UPDATE SET data=excluded.data',
        agent.id, JSON.stringify(data),
      ));
    }
    if (path === '/api/agents/upsert' && agent) {
      for (const [node_type, name, key, content, mime_type, metadata] of starterFiles(agent)) {
        writes.push(file(agent.id, key, { node_type, name, content, mime_type, metadata }, false));
      }
    } else {
      const kind = historyKinds.get(path);
      if (!kind) throw new Error('Unsupported mutation');
      writes.push(query(
        'INSERT INTO history(world_id, room_id, kind, data) VALUES (?, ?, ?, ?)',
        room, kind, JSON.stringify({ ...entry, agent_id: agent?.id ?? entry.agentId, sender_label: entry.sender }),
      ));
    }
    return writes;
  }

  return {
    ping: () => db.prepare('SELECT 1').first(),
    async readState() {
      const kinds = [...historyKinds.values()];
      const [agents, files, ...history] = await db.batch([
        query('SELECT data FROM agents WHERE world_id=? ORDER BY id'),
        query('SELECT data FROM files WHERE world_id=? ORDER BY agent_id, path LIMIT 500'),
        ...kinds.map(kind => query(
          'SELECT id,data,created_at FROM history WHERE world_id=? AND room_id=? AND kind=? ORDER BY id DESC LIMIT 100',
          room, kind,
        )),
      ]);
      const values = result => result.results.map(({data, ...fields}) => ({ ...JSON.parse(data), ...fields }));
      return { ok: true, agents: values(agents), files: values(files), agentTypes: [], skills: [], wiki: [],
        ...Object.fromEntries(kinds.map((kind, i) => [kind, values(history[i])])) };
    },
    async applyMutationBatch(mutations) {
      if (!Array.isArray(mutations) || mutations.length > 80) throw new Error('Invalid batch');
      const writes = mutations.flatMap(statements);
      if (writes.length) await db.batch(writes);
    },
    async readAgentFilesystem(agentId) {
      const rows = await query('SELECT data FROM files WHERE world_id=? AND agent_id=? ORDER BY path', agentId).all();
      return { ok: true, agentId, nodes: rows.results.map(row => JSON.parse(row.data)) };
    },
    async upsertFilesystemNode(body) {
      const { agentId, path, name, content, metadata, nodeType, mimeType } = body;
      await file(agentId, path, { name, content, metadata, node_type: nodeType, mime_type: mimeType }, true).run();
    },
  };
}
