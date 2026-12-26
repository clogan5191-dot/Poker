// Plays random hands and checks, after every move, that chips add up and that nobody is
// sent a card they should not see. Also verifies a sample of hands as the browser would.
import assert from 'node:assert/strict';
import { prepareDeck, randomInt, verifyHand } from '../../public/js/fair.js';
import * as g from '../../src/game/engine.js';

const NAMES = 'abcdefghi'.split('');
const everyone = new Set(NAMES);
const chips = (s) => s.seats.reduce((t, x) => t + (x?.stack ?? 0), 0) + Object.values(s.bank).reduce((a, b) => a + b, 0)
  + (s.hand && s.hand.phase !== 'done' ? s.hand.players.reduce((t, p) => t + p.contributed, 0) : 0);

export async function playRandomGames(games) {
  let dealt = 0;
  for (let game = 0; game < games; game += 1) {
    const s = g.createTable('SIM');
    delete s.config.finalPlayers;
    delete s.config.rebuys; // unlimited, so every game runs its full length
    const count = 2 + randomInt(8);
    for (let i = 0; i < count; i += 1) g.sit(s, { id: NAMES[i], username: NAMES[i] }, i, 0);
    g.startGame(s, 'a', 0);
    let now = 0;
    for (let h = 0; h < 40; h += 1) {
      now = Math.max(now + 1, s.deadline ?? 0);
      g.tick(s, now);
      NAMES.slice(0, count).forEach((id, i) => {
        if (g.seatOf(s, id) < 0) g.sit(s, { id, username: id }, i, now);
        if (s.seats[i].stack === 0) g.rebuy(s, id, now);
        g.setSittingOut(s, id, false, now);
      });
      if (!s.deadline || now < s.deadline) now = s.deadline ?? now;
      assert.ok(g.shouldDeal(s, now));
      const total = chips(s);
      const id = `${game}-${h}`;
      g.openHand(s, await prepareDeck(id), now);
      const seen = new Map();
      for (const p of s.hand.players) {
        const value = randomInt(52);
        seen.set(p.userId, { seals: g.viewFor(s, p.userId, everyone, now).hand.seals, cut: value, seat: p.seat });
        g.addCut(s, p.userId, id, value);
      }
      assert.ok(g.cutsComplete(s, everyone));
      g.dealHand(s, now);
      let steps = 0;
      for (;;) {
        assert.equal(chips(s), total);
        assert.ok(s.seats.every((x) => !x || (Number.isInteger(x.stack) && x.stack >= 0)));
        for (const viewer of [...NAMES.slice(0, count), 'stranger']) {
          const text = JSON.stringify(g.viewFor(s, viewer, everyone, now));
          const allowed = new Set(g.boardCards(s.hand).map((c) => c.salt));
          s.hand.players.forEach((p, i) => {
            if (p.userId === viewer || (s.hand.revealed && !p.folded)) g.holeCards(s.hand, i).forEach((c) => allowed.add(c.salt));
          });
          // Salts are 32 hex digits and seals are 64, so this finds every card sent, wherever it is.
          const sent = new Set(text.match(/[0-9a-f]{32,}/g).filter((x) => x.length !== 64));
          assert.deepEqual([...sent].sort(), [...allowed].sort());
        }
        if (s.hand.phase === 'done') break;
        assert.ok((steps += 1) < 400, 'hand never ended');
        if (s.hand.phase !== 'betting' || randomInt(40) === 0) { now = s.deadline; g.tick(s, now); continue; }
        if (randomInt(60) === 0) { g.stand(s, NAMES[s.hand.players[randomInt(s.hand.players.length)].seat], now); continue; }
        const seat = s.hand.players[s.hand.toAct].seat;
        const legal = g.legalActions(s, seat);
        const roll = randomInt(10);
        const move = legal.raise && roll < 3 ? 'raise' : roll === 9 && !legal.canCheck ? 'fold' : legal.canCheck ? 'check' : 'call';
        const to = move === 'raise' ? (roll === 0 ? legal.raise.max : legal.raise.min + randomInt(legal.raise.max - legal.raise.min + 1)) : undefined;
        g.act(s, NAMES[seat], { handId: id, move, to }, now);
      }
      if (randomInt(5) === 0) for (const p of s.hand.players) {
        const view = g.viewFor(s, p.userId, everyone, now);
        for (const check of await verifyHand(seen.get(p.userId), view.hand, view.seats)) assert.ok(check.ok, check.label);
      }
      dealt += 1;
    }
  }
  assert.equal(dealt, games * 40);
}
