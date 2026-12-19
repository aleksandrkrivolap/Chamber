import '../game-input.js';
import {
  createIcons,
  Globe,
  Bot,
  Package,
  Box,
  Plus,
  Copy,
  UserPlus,
  LogOut,
  Users,
  Gem,
  Clock,
} from 'lucide';
import { render } from './scene.js';
import { environmentPlayer } from './environment.js';
createIcons({ icons: { Globe, Bot, Package, Box, Plus, Copy, UserPlus, LogOut, Users, Gem, Clock } });
const $ = (id) => document.getElementById(id);
const world = new URLSearchParams(location.search).get('world') || 'lobby';
const ticket = new URLSearchParams(location.hash.slice(1)).get('invite');
const go = (id) => location.assign('/?world=' + encodeURIComponent(id));
let notice;
function toast(msg) {
  const output = document.querySelector('output');
  output.textContent = msg;
  output.hidden = false;
  clearTimeout(notice);
  notice = setTimeout(() => (output.hidden = true), 6000);
}
async function api(route, body) {
  const response = await fetch(
    '/v1/' + route,
    body
      ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
      : {},
  );
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Service unavailable');
  return data;
}
const attempt = (fn) => async () => {
  try {
    await fn();
  } catch (err) {
    toast(err.message);
  }
};
function modal(title, value, action, submit, link = false) {
  const dialog = document.querySelector('dialog'),
    input = dialog.querySelector('input');
  dialog.querySelector('h2').textContent = title;
  input.readOnly = link;
  input.value = value;
  $('ok').textContent = action;
  $('cancel').onclick = () => dialog.close();
  dialog.querySelector('form').onsubmit = (e) => {
    e.preventDefault();
    attempt(async () => {
      await submit(input.value);
      dialog.close();
    })();
  };
  dialog.showModal();
  input.select();
}
async function start() {
  const session = await api('session');
  const current = session.worlds.find((w) => w.id === world);
  for (const w of session.worlds) $('world').add(new Option(w.name, w.id, false, w.id === world));
  $('world').onchange = () => go($('world').value);
  $('logout').hidden = !session.account;
  $('logout').onclick = attempt(async () => {
    await api('logout', {});
    go('lobby');
  });
  for (const id of ['create', 'clone', 'invite']) $(id).hidden = !session.clientId;
  if (!session.account && session.clientId) {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.onload = () => {
      google.accounts.id.initialize({
        client_id: session.clientId,
        callback: ({ credential }) =>
          attempt(async () => {
            await api('login', { credential });
            location.reload();
          })(),
      });
      google.accounts.id.renderButton($('google'), { theme: 'filled_black', type: 'icon' });
    };
    script.onerror = () => toast('Google sign-in unavailable');
    document.head.append(script);
  }
  if (ticket) {
    if (!session.account && !session.selfHosted) toast('Sign in with Google to join this world');
    else {
      try {
        return go((await api('join', { ticket })).world);
      } catch (err) {
        toast(err.message);
        history.replaceState(null, '', location.pathname);
      }
    }
  }
  function create(clone) {
    if (!session.account) return toast('Sign in with Google first');
    if ('connected' in session) return location.assign('/?clone='+encodeURIComponent(clone ? world : 'lobby'));
    modal(
      clone ? 'Clone world template' : 'Create world',
      clone ? current.name + ' copy' : '',
      'Create',
      async (name) => go((await api('worlds', { name, source: clone ? world : undefined })).id),
    );
  }
  $('create').onclick = () => create(false);
  $('clone').onclick = () => create(true);
  $('invite').onclick = attempt(async () => {
    if (world === 'lobby')
      return modal(
        'Public link',
        location.origin + '/',
        'Copy',
        (v) => navigator.clipboard.writeText(v),
        true,
      );
    if (!current?.owner && !current?.admin) return toast('Management access required');
    const { ticket } = await api('invite', { world });
    modal(
      'Single use link · 24 hours',
      location.origin + '/#invite=' + ticket,
      'Copy',
      (v) => navigator.clipboard.writeText(v),
      true,
    );
  });
  if (!current) {
    $('world').add(new Option('Access required', '', false, true));
    $('status').textContent = 'Private';
    $('clone').hidden = true;
    return toast(session.selfHosted ? 'Open a new invitation from the host' : 'Sign in with the invited Google account');
  }
  if (session.selfHosted && current.studio) {
    document.body.dataset.scene = world;
    document.body.dataset.id = world;
    $('scene').id = 'game';
    $('players').parentElement.id = 'online';
    for (const id of ['gems','age','deliveries']) $(id).parentElement.remove();
    const race = document.createElement('output');
    race.id = 'race';
    document.body.append(race);
    return import('../src/main.ts');
  }
  let ws,
    seq = 0,
    id,
    delay = 750;
  if (current.owner || current.admin) {
    $('publish').hidden = false;
    $('publish').title = current.listed ? 'Remove from directory' : 'Publish name in directory';
    $('publish').style.color = current.listed ? 'var(--mint)' : 'white';
    $('publish').onclick = attempt(async () => {
      if (
        !confirm(
          current.listed
            ? 'Remove public listing?'
            : 'Publish the world name and address? Joining still requires an invitation.',
        )
      )
        return;
      await api('publish', { world, listed: !current.listed });
      location.reload();
    });
    $('agent').hidden = false;
    $('agent').onclick = () => {
      if (ws.readyState === 1) ws.send($('agent').dataset.action);
    };
  }
  const move = (x, z, control) => {
    if (ws.readyState === 1) ws.send(JSON.stringify(control
      ? {type:'run',seq:++seq,...control}
      : {type:'move',seq:++seq,x,z}));
  };
  let base;
  const coast=current.mode==='coast'||current.room==='coast';
  if(coast){
    document.body.classList.add('coast-loading');
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  }
  const update = coast
    ? (await import('../../coast/client.js')).play((input)=>move(0,0,input))
    : environmentPlayer(world,move,(msg,id)=>{
    base??=render((x,z)=>{
      if (!document.body.classList.contains('custom-game')) move(x,z);
    });
    base(msg,id);
  },toast);
  window.addEventListener('room-chat-send',({detail})=>{
    if(ws?.readyState===1)ws.send(JSON.stringify({type:'chat',text:detail}));
  });
  function connect() {
    ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/v1/live/' + world);
    ws.onclose = () => {
      $('status').textContent = 'Reconnecting';
      setTimeout(connect, delay);
      delay = Math.min(delay * 2, 15000);
    };
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if(msg.type==='room-chat'){
        window.dispatchEvent(new CustomEvent('room-chat',{detail:msg}));
        return;
      }
      update(msg, (id = msg.id ?? id));
      if (msg.type === 'welcome') return;
      // Race games own their HUD. The default pickup bar obscures touch controls.
      if (msg.type === 'frame') document.body.toggleAttribute('data-race', !!msg.race);
      if (msg.roster) window.dispatchEvent(new CustomEvent('room-roster', { detail: { players: msg.roster, self:id } }));
      delay = 750;
      $('status').textContent = document.body.dataset.playable==='true'?'Live':'Loading';
      $('players').textContent = msg.count;
      $('gems').textContent = msg.harvested;
      $('deliveries').textContent = msg.deliveries;
      $('agent').dataset.action = msg.courier ? 'pause' : 'resume';
      $('agent').title = msg.courier ? 'Pause courier' : 'Resume courier';
      $('agent').style.color = msg.courier ? 'var(--mint)' : 'white';
      $('age').textContent = msg.seconds<3600 ? Math.floor(msg.seconds)+'s' : Math.floor(msg.seconds/3600)+'h';
    };
  }
  connect();
}
attempt(start)();
