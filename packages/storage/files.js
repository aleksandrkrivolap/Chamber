export function starterFiles(agent) {
  const name = agent.name ?? agent.callsign ?? agent.id;
  const callsign = agent.callsign ?? agent.id;
  const role = agent.role ?? 'Field Operator';
  const files = [
    ['folder', 'root', '/', '', 'inode/directory', { seed: true }],
    ['folder', 'memory', '/memory', '', 'inode/directory', { seed: true }],
    ['folder', 'tasks', '/tasks', '', 'inode/directory', { seed: true }],
    ['folder', 'logs', '/logs', '', 'inode/directory', { seed: true }],
    ['file', 'heartbeat.md', '/heartbeat.md', `# Heartbeat\n\nStatus: ${agent.status ?? 'online'}\nEnergy: ${agent.energy ?? 'unknown'}\n`, 'text/markdown', { seed: true, kind: 'heartbeat' }],
    ['file', 'soul.md', '/soul.md', `# Soul\n\nI am ${name} (${callsign}), a persistent agent.\n\nI can move, scan, hold, report, chat, and interact with the environment through tools.\n`, 'text/markdown', { seed: true, kind: 'soul' }],
    ['file', 'profile.md', '/profile.md', `# Profile\n\nName: ${name}\nCallsign: ${callsign}\nRole: ${role}\n`, 'text/markdown', { seed: true, kind: 'profile' }],
    ['file', 'tools.md', '/tools.md', '# Tools\n\n- move\n- scan\n- hold\n- report\n- chat\n', 'text/markdown', { seed: true, kind: 'tools' }],
  ];
  return files;
}
