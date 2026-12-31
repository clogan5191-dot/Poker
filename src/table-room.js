// One live table. Holds the only copy of the deck and sends each player their own view.
import { DurableObject } from 'cloudflare:workers';
import { prepareDeck } from '../public/js/fair.js';
import * as game from './game/engine.js';
import { saveGame } from './league.js';

export class TableRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.env = env;
    this.queue = Promise.resolve();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => { this.state = (await ctx.storage.get('state')) ?? null; });
  }

  async fetch(request) {
    const user = { id: request.headers.get('X-User-Id'), username: request.headers.get('X-Username'), admin: request.headers.get('X-Admin') === 'yes', canPlay: request.headers.get('X-Can-Play') === 'yes' };
    if (!this.state) {
      const league = request.headers.get('X-League');
      this.state = game.createTable(request.headers.get('X-Table'), league ? { id: league, name: decodeURIComponent(request.headers.get('X-League-Name')) } : null);
      await this.ctx.storage.put('state', this.state);
    }
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(user);
    await this.update(() => {});
    return new Response(null, { status: 101, webSocket: client });
  }

  // Everything that changes the game runs one at a time, in order.
  update(change, except) {
    const run = this.queue.then(async () => {
      const before = structuredClone(this.state);
      try {
        game.setPresence(this.state, this.connected(except));
        await change();
        await this.settle(except);
        await this.save();
      } catch (error) {
        this.state = before;
        throw error;
      }
      await this.record();
      this.broadcast(except);
    });
    this.queue = run.catch(() => {});
    return run;
  }

  async settle(except) {
    const now = game.clock(this.state, Date.now());
    game.refresh(this.state, now);
    if (game.cutsComplete(this.state, this.connected(except))) game.dealHand(this.state, now);
    game.tick(this.state, now);
    if (game.shouldDeal(this.state, now)) game.openHand(this.state, await prepareDeck(crypto.randomUUID()), Date.now());
  }

  async save() {
    await this.ctx.storage.put('state', this.state);
    if (this.state.deadline === null || this.state.pausedAt) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(this.state.deadline);
  }

  // Puts finished league games in the database. If that fails the game carries on and it tries again.
  async record() {
    if (!this.state.unsaved?.length) return;
    try {
      while (this.state.unsaved.length) {
        const result = this.state.unsaved[0];
        const status = await saveGame(this.env, this.state.league.id, this.state.code, result);
        this.state.unsaved.shift();
        if (this.state.result?.number === result.number) this.state.result.status = status;
      }
    } catch (error) {
      console.error(error);
      const retry = Date.now() + 15_000;
      if (this.state.deadline === null || this.state.pausedAt || this.state.deadline > retry) await this.ctx.storage.setAlarm(retry);
    }
    await this.ctx.storage.put('state', this.state);
  }

  alarm() {
    return this.update(() => {});
  }

  async webSocketMessage(socket, raw) {
    const user = socket.deserializeAttachment();
    try {
      if (typeof raw !== 'string' || raw.length > 500) throw new game.GameError('That message is not valid.');
      let message;
      try { message = JSON.parse(raw); } catch { throw new game.GameError('That message is not valid.'); }
      await this.update(() => this.apply(user, message ?? {}));
    } catch (error) {
      if (!(error instanceof game.GameError)) console.error(error);
      const text = error instanceof game.GameError ? error.message : 'Something went wrong. Try again.';
      try { socket.send(JSON.stringify({ type: 'error', message: text })); } catch { /* already gone */ }
    }
  }

  apply(user, message) {
    const now = game.clock(this.state, Date.now());
    switch (message.type) {
      case 'sit':
        if (user.canPlay === false) throw new game.GameError('Only players in this league can sit here. Ask an admin to add you.');
        return game.sit(this.state, user, message.seat, now);
      case 'stand': return game.stand(this.state, user.id, now);
      case 'sit-out': return game.setSittingOut(this.state, user.id, message.out, now);
      case 'rebuy': return game.rebuy(this.state, user.id, now);
      case 'decline': return game.declineRebuy(this.state, user.id, now);
      case 'new-game': return game.newGame(this.state, user.id, now);
      case 'start': return game.startGame(this.state, user.id, now);
      case 'pause':
        if (!user.admin) throw new game.GameError('Only an admin can pause the game.');
        return game.setPaused(this.state, !!message.on, Date.now());
      case 'end-game':
        if (!user.admin) throw new game.GameError('Only an admin can end the game.');
        return game.endGame(this.state, Date.now());
      case 'cut': return game.addCut(this.state, user.id, message.handId, message.value);
      case 'act': return game.act(this.state, user.id, { handId: message.handId, move: message.move, to: message.to }, now);
      default: throw new game.GameError('That message is not valid.');
    }
  }

  webSocketClose(socket) {
    return this.update(() => {}, socket);
  }

  webSocketError(socket) {
    return this.update(() => {}, socket);
  }

  sockets(except) {
    return this.ctx.getWebSockets().filter((s) => s !== except && s.readyState === WebSocket.OPEN);
  }

  connected(except) {
    return new Set(this.sockets(except).map((s) => s.deserializeAttachment().id));
  }

  broadcast(except) {
    const now = Date.now();
    const connected = this.connected(except);
    for (const socket of this.sockets(except)) {
      const user = socket.deserializeAttachment();
      const view = { ...game.viewFor(this.state, user.id, connected, now), admin: !!user.admin, canPlay: user.canPlay !== false };
      try { socket.send(JSON.stringify({ type: 'view', view })); } catch { /* it will reconnect */ }
    }
  }
}
