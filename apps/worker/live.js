import { DurableObject } from 'cloudflare:workers';
import { Arena, HZ } from '@gnt/protocol/arena';
import physics from '@gnt/protocol/arena.wasm';
import { Coast } from '../coast/runtime.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/health') return Response.json({ protocol: 'gnt/1', hz: HZ });
    if (!url.pathname.startsWith('/v1/')) return env.ASSETS.fetch(request);
    const match = /^\/v1\/live\/([a-z0-9-]{1,64})$/.exec(url.pathname);
    if (!match) {
      if (
        !['session', 'publish', 'worlds', 'invite', 'join', 'login', 'logout'].includes(url.pathname.slice(4))
      )
        return new Response(null, { status: 404 });
      if (!env.REGISTRY)
        return url.pathname === '/v1/session'
          ? Response.json({ account: false, worlds: [
              { id: 'lobby', name: 'Emerald Basin' },
              { id: 'coast', name: 'Sundown Drive', mode: 'coast' },
            ] })
          : new Response(null, { status: 403 });
      if (request.method === 'POST' && Number(request.headers.get('content-length') ?? Infinity) > 16384)
        return new Response(null, { status: 413 });
      return env.REGISTRY.fetch(request);
    }
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket' || request.method !== 'GET')
      return new Response(null, { status: 426 });
    if (request.headers.get('Origin') !== url.origin) return new Response(null, { status: 403 });
    let account = false, participant = '',
      owner = false;
    if (env.REGISTRY) {
      const check = await env.REGISTRY.fetch(
        new Request(url, { headers: { cookie: request.headers.get('cookie') ?? '' } }),
      );
      if (!check.ok) return check;
      ({ account, owner, participant = '' } = await check.json());
    } else if (!['lobby','coast'].includes(match[1])) return new Response(null, { status: 403 });
    const stub = env.WORLDS.get(env.WORLDS.idFromName(match[1] + '/arena'));
    return stub.fetch(url, {
      headers: { Upgrade: 'websocket', account: String(account), owner: String(owner), participant,
        mode: !env.REGISTRY && match[1] === 'coast' ? 'coast' : 'arena' },
    });
  },
};

export class World extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.get('world');
      this.arena = saved?.mode==='coast' ? new Coast(saved) : new Arena(physics, saved);
    });
  }
  async checkpoint() {
    const state = this.arena.state;
    await this.ctx.storage.put('world', state);
    if (state.active) await this.ctx.storage.setAlarm(state.nextDelivery);
    else await this.ctx.storage.deleteAlarm();
  }
  async alarm() {
    this.arena.advance(Date.now());
    await this.checkpoint();
  }
  fetch(request) {
    if ((request.headers.get('mode') === 'coast'||request.headers.get('room')==='coast') && !(this.arena instanceof Coast))
      this.arena = new Coast();
    const owner = request.headers.get('owner') === 'true';
    const pair = new WebSocketPair();
    const socket = pair[1];
    socket.accept();
    const id = this.arena.join(socket, request.headers.get('account') === 'true', {
      identity: request.headers.get('participant'),
      label: request.headers.get('nickname'),
    });
    if (!id) {
      socket.close(1013, 'Full');
      return new Response(null, { status: 503 });
    }
    let closed = false;
    const roomChat = this.chat?.join(socket,request);
    const leave = () => {
      if (closed) return;
      closed = true;
      roomChat?.leave();
      this.arena.leave(id);
      if (!this.arena.players.size) {
        clearInterval(this.timer);
        this.timer = null;
        this.ctx.waitUntil(this.checkpoint());
      }
    };
    if(this.arena instanceof Arena){
      this.arena.players.get(id).disconnect=()=>{
        leave();
        try {socket.close(4001,'World load or heartbeat timeout')} catch { /* Already closed. */ }
      };
    }
    socket.addEventListener('close', leave);
    socket.addEventListener('error', leave);
    let changed = 0;
    socket.addEventListener('message', (e) => {
      if (closed) return;
      if (roomChat?.receive(e.data)) return;
      if (owner && this.arena.setActive && (e.data === 'pause' || e.data === 'resume') && Date.now() - changed >= 2000) {
        changed = Date.now();
        this.arena.setActive(e.data === 'resume', changed);
        this.ctx.waitUntil(this.checkpoint());
      } else this.arena.input(id, e.data);
    });
    this.startLoop();
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  startLoop() {
    if (!this.timer) {
      this.ctx.waitUntil(this.checkpoint());
      let last = Date.now();
      this.timer = setInterval(() => {
        const now = Date.now();
        this.controllers?.expire(now);
        if (!this.arena.players.size) return;
        for (let i = 0; i < 4 && now - last >= 1000 / HZ; i++) {
          this.arena.step(now);
          last += 1000 / HZ;
          if (this.arena.frame % (HZ * 10) === 0) this.ctx.waitUntil(this.checkpoint());
        }
        if (now - last > 200) last = now;
      }, 1000 / HZ);
    }
  }
}
