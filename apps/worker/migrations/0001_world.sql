CREATE TABLE agents (
  world_id TEXT NOT NULL,
  id TEXT NOT NULL,
  data TEXT NOT NULL CHECK(json_valid(data)),
  PRIMARY KEY (world_id, id)
);
CREATE TABLE files (
  world_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  path TEXT NOT NULL,
  data TEXT NOT NULL CHECK(json_valid(data)),
  PRIMARY KEY (world_id, agent_id, path),
  FOREIGN KEY (world_id, agent_id) REFERENCES agents(world_id, id) ON DELETE CASCADE
);
CREATE TABLE history (
  id INTEGER PRIMARY KEY,
  world_id TEXT NOT NULL,
  room_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  data TEXT NOT NULL CHECK(json_valid(data)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX history_recent ON history(world_id, room_id, kind, id);
