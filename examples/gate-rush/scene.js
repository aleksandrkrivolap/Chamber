const COURSE = [
  [-7, 5],
  [-7, -5],
  [0, -8],
  [7, -5],
  [7, 5],
  [0, 8],
];

export function render(move, { canvas, control, action, watching }) {
  const ctx = canvas.getContext('2d');
  const button = document.createElement('button');
  button.id = 'ready';
  Object.assign(button.style, {
    position: 'absolute',
    left: '50%',
    bottom: '86px',
    transform: 'translateX(-50%)',
    zIndex: '10',
    border: '0',
    borderRadius: '999px',
    padding: '14px 30px',
    minWidth: '180px',
    background: '#dbff59',
    color: '#101b20',
    font: '900 14px system-ui',
    letterSpacing: '0',
    boxShadow: '0 6px 0 #829d29, 0 12px 30px #0008',
    cursor: 'pointer',
    touchAction: 'manipulation',
  });
  canvas.parentElement.appendChild(button);
  let phase = 'waiting',
    layout = null;
  button.addEventListener('click', () => {
    if (!watching && (phase === 'waiting' || phase === 'finished')) action('ready');
  });
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', (e) => {
    if (watching || phase !== 'racing' || !layout) return;
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left - layout.cx) / layout.scale;
    const z = (e.clientY - rect.top - layout.cy) / layout.scale;
    move(Math.max(-9, Math.min(9, x)), Math.max(-9, Math.min(9, z)));
  });
  const circle = (x, y, r, fill) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    if (fill) ctx.fill();
    else ctx.stroke();
  };
  const text = (value, x, y, size, color, align = 'left', weight = 700) => {
    ctx.font = `${weight} ${size}px system-ui, sans-serif`;
    ctx.textAlign = align;
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
  };
  return (frame, self) => {
    if (frame?.type !== 'frame' || !Array.isArray(frame.players)) return;
    const race = frame.race || { phase: 'waiting', gates: COURSE, racers: [], last: null };
    phase = race.phase || 'waiting';
    const gates = race.gates || COURSE;
    const racers = race.racers || [];
    const cleared = racers.find((r) => r[0] === self)?.[1] || 0;
    const wins = frame.progress?.inventory?.wins || 0;
    const playing = racers.some(([id]) => id === self);
    const me = playing && frame.players.find((p) => p[0] === self);
    const rival = frame.players.find((p) => p[0] !== self && racers.some(([id]) => id === p[0]));
    const rect = canvas.getBoundingClientRect();
    const w = rect.width || canvas.clientWidth || 800,
      h = rect.height || canvas.clientHeight || 600;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const top = 115,
      bottom = 72,
      areaH = Math.max(1, h - top - bottom);
    const scale = Math.max(1, Math.min((w - 32) / 21, (areaH - 24) / 21));
    const cx = w / 2,
      cy = top + areaH / 2;
    layout = { cx, cy, scale };
    canvas.dataset.phase = phase;
    canvas.dataset.cleared = String(cleared);
    canvas.dataset.wins = String(wins);
    canvas.dataset.winner = race.last?.label || '';
    canvas.dataset.targets = JSON.stringify(
      gates.map((g) => [
        Math.round(rect.left + cx + g[0] * scale),
        Math.round(rect.top + cy + g[1] * scale),
      ]),
    );
    button.hidden = watching || (phase !== 'waiting' && phase !== 'finished');
    button.disabled = phase === 'waiting' && playing;
    button.textContent =
      phase === 'finished' ? 'REMATCH' : playing ? 'WAITING FOR RIVAL' : 'READY TO RACE';
    button.style.bottom = `${Math.max(76, h - cy - 24)}px`;
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#111d35');
    bg.addColorStop(1, '#070c18');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // Stadium: layered field, lane marks and glowing perimeter.
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(cx - 10.2 * scale, cy - 10.2 * scale, 20.4 * scale, 20.4 * scale, 1.5 * scale);
    ctx.fillStyle = '#0b2029';
    ctx.fill();
    ctx.clip();
    for (let i = -10; i <= 10; i += 2) {
      ctx.fillStyle = i % 4 === 0 ? '#102c31' : '#0d262d';
      ctx.fillRect(cx - 10 * scale, cy + i * scale, 20 * scale, 2 * scale);
    }
    ctx.strokeStyle = '#62e9d01a';
    ctx.lineWidth = 1;
    for (let i = -8; i <= 8; i += 2) {
      ctx.beginPath();
      ctx.moveTo(cx + i * scale, cy - 10 * scale);
      ctx.lineTo(cx + i * scale, cy + 10 * scale);
      ctx.stroke();
    }
    ctx.strokeStyle = '#98ffdf30';
    ctx.lineWidth = 2;
    circle(cx, cy, 3 * scale, false);
    ctx.restore();
    ctx.strokeStyle = '#69f9dc';
    ctx.lineWidth = 2;
    ctx.shadowColor = '#37f8ce';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.roundRect(cx - 10.2 * scale, cy - 10.2 * scale, 20.4 * scale, 20.4 * scale, 1.5 * scale);
    ctx.stroke();
    ctx.shadowBlur = 0;
    // Dashed racing line connects the original gates.
    ctx.beginPath();
    gates.forEach((g, i) => {
      const x = cx + g[0] * scale,
        y = cy + g[1] * scale;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    });
    ctx.setLineDash([4, 7]);
    ctx.strokeStyle = '#a2ffe236';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);
    gates.forEach((g, i) => {
      const x = cx + g[0] * scale,
        y = cy + g[1] * scale,
        active = i === cleared,
        done = i < cleared;
      ctx.fillStyle = active ? '#ff87512b' : done ? '#63f8d522' : '#819ca21a';
      circle(x, y, 1.25 * scale, true);
      ctx.strokeStyle = active ? '#ff9860' : done ? '#6df9d5' : '#63818b';
      ctx.lineWidth = active ? 3 : 2;
      ctx.shadowColor = active ? '#ff713e' : 'transparent';
      ctx.shadowBlur = active ? 14 : 0;
      circle(x, y, 1.25 * scale, false);
      ctx.shadowBlur = 0;
      text(
        String(i + 1),
        x,
        y + 4,
        Math.max(10, Math.min(16, scale * 0.7)),
        active ? '#fff0d6' : done ? '#a4ffe8' : '#a1b7bd',
        'center',
        900,
      );
    });
    function player(p, color, label) {
      if (!p) return;
      const x = cx + p[1] * scale,
        y = cy + p[2] * scale;
      ctx.fillStyle = '#0008';
      circle(x + 2, y + 4, Math.max(6, scale * 0.58), true);
      ctx.shadowColor = color;
      ctx.shadowBlur = 16;
      ctx.fillStyle = color;
      circle(x, y, Math.max(6, scale * 0.5), true);
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      circle(x, y, Math.max(6, scale * 0.5), false);
      text(label, x, y - Math.max(12, scale * 0.8), 10, '#fff', 'center', 900);
    }
    if (phase === 'racing' || phase === 'countdown') {
      player(rival, '#ff77ae', playing ? 'RIVAL' : 'P1');
      player(
        me || frame.players.find((p) => p[0] !== rival?.[0] && racers.some(([id]) => id === p[0])),
        '#74ffe0',
        playing ? 'YOU' : 'P2',
      );
    }
    // Fixed HUD lives within the reserved top chrome.
    text('GATE RUSH', 20, 31, 18, '#f4fff9', 'left', 900);
    text('DUEL', 20, 49, 10, '#75f6d3', 'left', 900);
    text(`${Math.min(cleared, gates.length)} / ${gates.length}`, w / 2, 30, 19, '#fff', 'center', 900);
    text('GATES CLEARED', w / 2, 47, 9, '#9eb8bd', 'center', 800);
    text(String(wins), w - 20, 30, 19, '#dbff59', 'right', 900);
    text('LIFETIME WINS', w - 20, 47, 9, '#9eb8bd', 'right', 800);
    const status =
      phase === 'waiting'
        ? watching
          ? 'WAITING FOR RACERS'
          : 'DUEL  /  ' + racers.length + ' OF 2 READY'
        : phase === 'countdown'
          ? `GET READY  ${Math.max(1, Math.ceil((race.remainingMs || 0) / 1000))}`
          : phase === 'racing'
            ? 'ROUND ' + race.round + '  /  ' + (playing ? 'GATE ' + (cleared + 1) : 'SPECTATING')
            : `${race.last?.label || 'A RACER'} WINS THE ROUND`;
    text(
      status,
      w / 2,
      78,
      Math.max(9, Math.min(12, w / 32)),
      phase === 'finished' ? '#dbff59' : '#d4e9e8',
      'center',
      800,
    );
    if (phase === 'racing') {
      const other = racers.find((r) => r[0] !== self);
      text(`RIVAL  ${other?.[1] || 0}/${gates.length}`, w / 2, 96, 10, '#ff9dc2', 'center', 800);
    }
    if (phase === 'finished' && race.last?.elapsedMs != null)
      text(`${(race.last.elapsedMs / 1000).toFixed(2)} SEC`, w / 2, 96, 10, '#a9c5c7', 'center', 800);
  };
}
