// One live table. Holds the only copy of the deck and sends each player their own view.
import { DurableObject } from 'cloudflare:workers';
import { prepareDeck } from '../public/js/fair.js';
import * as game from './game/engine.js';

export class TableRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.queue = Promise.resolve();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => { this.state = (await ctx.storage.get('state')) ?? null; });
  }

  async fetch(request) {
    const user = { id: request.headers.get('X-User-Id'), username: request.headers.get('X-Username') };
    if (!this.state) {
      this.state = game.createTable(request.headers.get('X-Table'));
      await this.ctx.storage.put('state', this.state);
    }
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(user);
    this.broadcast();
    return new Response(null, { status: 101, webSocket: client });
  }

  // Everything that changes the game runs one at a time, in order.
  update(change) {
    const run = this.queue.then(async () => {
      const before = structuredClone(this.state);
      try {
        await change();
        await this.settle();
        await this.save();
      } catch (error) {
        this.state = before;
        throw error;
      }
      this.broadcast();
    });
    this.queue = run.catch(() => {});
    return run;
  }

  async settle() {
    const now = Date.now();
    if (game.cutsComplete(this.state, this.connected())) game.dealHand(this.state, now);
    game.tick(this.state, now);
    if (game.shouldDeal(this.state, now)) game.openHand(this.state, await prepareDeck(crypto.randomUUID()), Date.now());
  }

  async save() {
    await this.ctx.storage.put('state', this.state);
    if (this.state.deadline === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(this.state.deadline);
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
    const now = Date.now();
    switch (message.type) {
      case 'sit': return game.sit(this.state, user, message.seat, now);
      case 'stand': return game.stand(this.state, user.id, now);
      case 'sit-out': return game.setSittingOut(this.state, user.id, message.out, now);
      case 'rebuy': return game.rebuy(this.state, user.id, now);
      case 'decline': return game.declineRebuy(this.state, user.id, now);
      case 'new-game': return game.newGame(this.state, user.id, now);
      case 'start': return game.startGame(this.state, user.id, now);
      case 'cut': return game.addCut(this.state, user.id, message.handId, message.value);
      case 'act': return game.act(this.state, user.id, { handId: message.handId, move: message.move, to: message.to }, now);
      default: throw new game.GameError('That message is not valid.');
    }
  }

  webSocketClose(socket) {
    this.broadcast(socket);
  }

  webSocketError(socket) {
    this.broadcast(socket);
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
      const view = game.viewFor(this.state, socket.deserializeAttachment().id, connected, now);
      try { socket.send(JSON.stringify({ type: 'view', view })); } catch { /* it will reconnect */ }
    }
  }
}
