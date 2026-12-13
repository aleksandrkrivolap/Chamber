CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS agent_types (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  default_model TEXT,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS agents (
  id TEXT PRIMARY KEY,
  agent_type_id TEXT REFERENCES agent_types(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  callsign TEXT NOT NULL,
  role TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  health INTEGER NOT NULL,
  energy INTEGER NOT NULL,
  selected_tool TEXT NOT NULL,
  position_x DOUBLE PRECISION NOT NULL,
  position_y DOUBLE PRECISION NOT NULL,
  position_z DOUBLE PRECISION NOT NULL,
  profile JSONB NOT NULL DEFAULT '{}'::jsonb,
  memory JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS agents_type_idx ON agents(agent_type_id);
CREATE INDEX IF NOT EXISTS agents_status_idx ON agents(status);

CREATE TABLE IF NOT EXISTS skills (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  input_schema JSONB NOT NULL DEFAULT '{}'::jsonb,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS agent_skills (
  agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  skill_id TEXT NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  level INTEGER NOT NULL DEFAULT 1,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (agent_id, skill_id)
);

CREATE TABLE IF NOT EXISTS agent_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS agent_cards_agent_idx ON agent_cards(agent_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_key TEXT NOT NULL UNIQUE,
  scope TEXT NOT NULL CHECK (scope IN ('agent', 'global')),
  agent_id TEXT REFERENCES agents(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS conversations_agent_idx ON conversations(agent_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS conversation_messages (
  id BIGSERIAL PRIMARY KEY,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  agent_id TEXT REFERENCES agents(id) ON DELETE SET NULL,
  channel TEXT NOT NULL CHECK (channel IN ('agent', 'global')),
  sender_type TEXT NOT NULL CHECK (sender_type IN ('user', 'agent', 'system', 'tool')),
  sender_label TEXT NOT NULL,
  body TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS conversation_messages_conversation_idx ON conversation_messages(conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS conversation_messages_agent_idx ON conversation_messages(agent_id, created_at DESC);

CREATE TABLE IF NOT EXISTS tool_calls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id TEXT REFERENCES agents(id) ON DELETE SET NULL,
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  tool_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
  input JSONB NOT NULL DEFAULT '{}'::jsonb,
  output JSONB NOT NULL DEFAULT '{}'::jsonb,
  error TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS tool_calls_agent_created_idx ON tool_calls(agent_id, created_at DESC);
CREATE INDEX IF NOT EXISTS tool_calls_tool_created_idx ON tool_calls(tool_name, created_at DESC);

CREATE TABLE IF NOT EXISTS wiki_pages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS wiki_pages_tags_idx ON wiki_pages USING GIN(tags);

CREATE TABLE IF NOT EXISTS agent_fs_nodes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES agent_fs_nodes(id) ON DELETE CASCADE,
  node_type TEXT NOT NULL CHECK (node_type IN ('folder', 'file')),
  name TEXT NOT NULL,
  path TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  mime_type TEXT NOT NULL DEFAULT 'text/markdown',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (agent_id, path)
);

CREATE INDEX IF NOT EXISTS agent_fs_nodes_agent_parent_idx ON agent_fs_nodes(agent_id, parent_id);
CREATE INDEX IF NOT EXISTS agent_fs_nodes_agent_path_idx ON agent_fs_nodes(agent_id, path);

CREATE TABLE IF NOT EXISTS agent_events (
  id BIGSERIAL PRIMARY KEY,
  agent_id TEXT REFERENCES agents(id) ON DELETE SET NULL,
  type TEXT NOT NULL,
  label TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  position_x DOUBLE PRECISION,
  position_y DOUBLE PRECISION,
  position_z DOUBLE PRECISION,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS agent_events_agent_created_idx ON agent_events(agent_id, created_at DESC);
CREATE INDEX IF NOT EXISTS agent_events_type_created_idx ON agent_events(type, created_at DESC);

CREATE TABLE IF NOT EXISTS agent_snapshots (
  id BIGSERIAL PRIMARY KEY,
  agent_id TEXT REFERENCES agents(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  health INTEGER NOT NULL,
  energy INTEGER NOT NULL,
  selected_tool TEXT NOT NULL,
  position_x DOUBLE PRECISION NOT NULL,
  position_y DOUBLE PRECISION NOT NULL,
  position_z DOUBLE PRECISION NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS agent_snapshots_agent_created_idx ON agent_snapshots(agent_id, created_at DESC);

-- Existing prototype history belongs to the original meadow room.
ALTER TABLE agent_events ADD COLUMN IF NOT EXISTS room_id TEXT NOT NULL DEFAULT 'meadow';
ALTER TABLE conversation_messages ADD COLUMN IF NOT EXISTS room_id TEXT NOT NULL DEFAULT 'meadow';
ALTER TABLE tool_calls ADD COLUMN IF NOT EXISTS room_id TEXT NOT NULL DEFAULT 'meadow';
ALTER TABLE agent_cards ADD COLUMN IF NOT EXISTS room_id TEXT NOT NULL DEFAULT 'meadow';
ALTER TABLE agent_snapshots ADD COLUMN IF NOT EXISTS room_id TEXT NOT NULL DEFAULT 'meadow';

INSERT INTO agent_types (id, title, description, default_model, config)
VALUES (
  'field-operator',
  'Field Operator',
  'General-purpose playable field agent with movement, scan, hold, report, and chat skills.',
  'RobotExpressive.glb',
  '{"visualStyle":"cartoon meadow scout"}'::jsonb
)
ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  default_model = EXCLUDED.default_model,
  config = EXCLUDED.config,
  updated_at = NOW();

INSERT INTO agents (
  id, agent_type_id, name, callsign, role, summary, status, health, energy,
  selected_tool, position_x, position_y, position_z, profile, memory
)
VALUES (
  'agent-01',
  'field-operator',
  'Mira Vale',
  'Valkyrie-01',
  'Field Operator',
  'First persistent agent. Controls the meadow prototype and stores interaction history.',
  'Idle',
  100,
  88,
  'move',
  0,
  0,
  0,
  '{"temperament":"calm, direct, responsive","visualAsset":"RobotExpressive.glb"}'::jsonb,
  '{"knownScene":"meadow","firstSpawnedBy":"prototype"}'::jsonb
)
ON CONFLICT (id) DO UPDATE SET
  agent_type_id = EXCLUDED.agent_type_id,
  name = EXCLUDED.name,
  callsign = EXCLUDED.callsign,
  role = EXCLUDED.role,
  summary = EXCLUDED.summary,
  status = agents.status,
  health = agents.health,
  energy = agents.energy,
  selected_tool = agents.selected_tool,
  updated_at = NOW();

INSERT INTO skills (id, title, description, input_schema, metadata)
VALUES
  ('move', 'Move', 'Move to a target point in the 3D world.', '{"target":{"type":"vec3"}}'::jsonb, '{"hotkey":"M"}'::jsonb),
  ('scan', 'Scan Area', 'Pulse the local area and report nearby signals.', '{}'::jsonb, '{"hotkey":"F"}'::jsonb),
  ('hold', 'Hold Position', 'Stop movement and hold defensive posture.', '{}'::jsonb, '{"hotkey":"H"}'::jsonb),
  ('report', 'Report', 'Report position, status, and current resources.', '{}'::jsonb, '{"hotkey":"R"}'::jsonb),
  ('chat', 'Chat', 'Talk to the agent through a persistent conversation.', '{"message":{"type":"string"}}'::jsonb, '{"hotkey":"C"}'::jsonb)
ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  input_schema = EXCLUDED.input_schema,
  metadata = EXCLUDED.metadata,
  updated_at = NOW();

INSERT INTO agent_skills (agent_id, skill_id, level, enabled)
VALUES
  ('agent-01', 'move', 1, TRUE),
  ('agent-01', 'scan', 1, TRUE),
  ('agent-01', 'hold', 1, TRUE),
  ('agent-01', 'report', 1, TRUE),
  ('agent-01', 'chat', 1, TRUE)
ON CONFLICT (agent_id, skill_id) DO UPDATE SET
  level = EXCLUDED.level,
  enabled = EXCLUDED.enabled,
  updated_at = NOW();

INSERT INTO wiki_pages (slug, title, body, tags, metadata)
VALUES (
  'chamber-overview',
  'World Overview',
  'This prototype is a browser-based 3D world. Agents have persistent state, skills, dialogue history, calls, cards, and wiki context stored in Postgres.',
  ARRAY['system', 'prototype', 'persistence'],
  '{"source":"seed"}'::jsonb
)
ON CONFLICT (slug) DO UPDATE SET
  title = EXCLUDED.title,
  body = EXCLUDED.body,
  tags = EXCLUDED.tags,
  metadata = EXCLUDED.metadata,
  updated_at = NOW();

INSERT INTO agent_cards (agent_id, title, body, tags, metadata)
SELECT
  'agent-01',
  'Valkyrie-01 Starter Card',
  'Playable meadow agent. Tracks position, commands, chats, tool calls, and snapshots.',
  ARRAY['starter', 'playable'],
  '{"source":"seed"}'::jsonb
WHERE NOT EXISTS (
  SELECT 1 FROM agent_cards
  WHERE agent_id = 'agent-01' AND title = 'Valkyrie-01 Starter Card'
);

INSERT INTO agent_fs_nodes (agent_id, parent_id, node_type, name, path, content, mime_type, metadata)
VALUES
  ('agent-01', NULL, 'folder', 'root', '/', '', 'inode/directory', '{"seed":true}'::jsonb),
  ('agent-01', NULL, 'folder', 'memory', '/memory', '', 'inode/directory', '{"seed":true}'::jsonb),
  ('agent-01', NULL, 'folder', 'tasks', '/tasks', '', 'inode/directory', '{"seed":true}'::jsonb),
  ('agent-01', NULL, 'folder', 'logs', '/logs', '', 'inode/directory', '{"seed":true}'::jsonb),
  ('agent-01', NULL, 'file', 'heartbeat.md', '/heartbeat.md', '# Heartbeat\n\nStatus: online\nCadence: active\n', 'text/markdown', '{"seed":true,"kind":"heartbeat"}'::jsonb),
  ('agent-01', NULL, 'file', 'soul.md', '/soul.md', '# Soul\n\nI am Valkyrie-01, a persistent field agent. I remember commands, movement, chats, and tool calls.\n', 'text/markdown', '{"seed":true,"kind":"soul"}'::jsonb),
  ('agent-01', NULL, 'file', 'profile.md', '/profile.md', '# Profile\n\nRole: Field Operator\nScene: Meadow\n', 'text/markdown', '{"seed":true,"kind":"profile"}'::jsonb),
  ('agent-01', NULL, 'file', 'tools.md', '/tools.md', '# Tools\n\n- move\n- scan\n- hold\n- report\n- chat\n', 'text/markdown', '{"seed":true,"kind":"tools"}'::jsonb)
ON CONFLICT (agent_id, path) DO UPDATE SET
  name = EXCLUDED.name,
  node_type = EXCLUDED.node_type,
  content = EXCLUDED.content,
  mime_type = EXCLUDED.mime_type,
  metadata = agent_fs_nodes.metadata || EXCLUDED.metadata,
  updated_at = NOW();
