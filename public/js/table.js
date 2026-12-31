import { $, api, cardEl, h, loginUrl, madeHand, ordinal, shareLink } from './ui.js';
import { randomInt, verifyHand } from './fair.js';
import { chipsWentIn, playChips, playTick, playWarning, setSound, soundOn } from './sound.js';

const code = (new URLSearchParams(location.search).get('code') ?? '').toUpperCase();
const money = (n) => n.toLocaleString('en-US');
let socket;
let view = null;
let clockOffset = 0;
let retry = 0;
let raiseTo = null;     // what the slider is set to
let raiseTurn = '';     // which decision that belongs to
let sentTurn = '';      // the decision already answered, so a double tap does nothing
const WARN_SECONDS = 10;  // when to warn you that your turn is running out
let warnedAt = null;    // the last second a warning sounded for
let shown = new Set();  // cards already on screen, so only new ones animate
let shownHand = '';
const proofs = new Map(); // what this browser recorded before each deal, and the checks after

/* ---------- Connection ---------- */

function connect() {
  socket = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/tables/${code}/ws`);
  socket.onmessage = ({ data }) => {
    if (data === 'pong') return;
    const message = JSON.parse(data);
    if (message.type === 'error') { sentTurn = ''; toast(message.message); renderControls(); return; }
    retry = 0;
    const before = view?.running && view.config.bigBlind;
    if (chipsWentIn(view, message.view)) playChips();
    view = message.view;
    if (before && view.running && view.config.bigBlind > before) toast(`Blinds are now ${view.config.smallBlind}/${view.config.bigBlind}.`);
    clockOffset = view.now - Date.now();
    trackFairness();
    render();
  };
  socket.onclose = () => {
    $('toast').textContent = 'Reconnecting…';
    $('toast').classList.add('show', 'stay');
    setTimeout(connect, Math.min(8000, 500 * 2 ** retry));
    retry += 1;
  };
  socket.onopen = () => $('toast').classList.remove('show', 'stay');
}
const send = (message) => {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  else toast('Not connected. Trying again…');
};
setInterval(() => { if (socket?.readyState === WebSocket.OPEN) socket.send('ping'); }, 30_000);

let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 3500);
}

/* ---------- Fairness ---------- */

// Keeps the seals from before the deal, cuts the deck, and checks the hand afterwards.
function trackFairness() {
  const { hand, you, seats } = view;
  if (!hand || you === null || !hand.order.includes(you)) return;
  if (hand.phase === 'cutting' && !proofs.has(hand.id)) {
    const cut = randomInt(52);
    proofs.set(hand.id, { number: hand.number, seat: you, seals: hand.seals, cut, checks: null });
    send({ type: 'cut', handId: hand.id, value: cut });
    if (proofs.size > 20) proofs.delete(proofs.keys().next().value);
  }
  const proof = proofs.get(hand.id);
  if (hand.phase === 'done' && proof && !proof.checks) {
    proof.checks = [];
    proof.finalCut = hand.cut;
    verifyHand(proof, hand, seats).then((checks) => {
      proof.checks = checks;
      if (checks.some((c) => !c.ok)) toast(`Hand ${proof.number} did not pass its fairness checks.`);
      if ($('panel').open) renderPanel();
    });
  }
}

/* ---------- Drawing the table ---------- */

function render() {
  if (view.hand?.id !== shownHand) { shownHand = view.hand?.id; shown = new Set(); }
  $('pause').hidden = !view.admin || !(view.running || view.paused);
  $('pause').textContent = view.paused ? 'Resume' : 'Pause';
  $('pause').classList.toggle('primary', view.paused);
  renderSeats();
  renderCentre();
  renderControls();
  if ($('panel').open) renderPanel();
  for (const c of [...(view.hand?.board ?? []), ...view.seats.flatMap((s) => s?.cards ?? [])]) if (c) shown.add(c.card);
}

const drawCard = (c, winning, order = 0) => {
  const el = cardEl(c?.card, [c && !shown.has(c.card) ? 'new' : '', winning ? (winning.has(c?.card) ? 'win' : 'dim') : ''].join(' '));
  el.style.setProperty('--order', order);
  return el;
};

const wins = () => (view.hand?.phase === 'done' ? view.hand.results.flatMap((r) => r.winners) : []);
function winningCards() {
  const cards = wins().flatMap((w) => madeHand(w.cards));
  return cards.length ? new Set(cards) : null;
}

function renderSeats() {
  const { seats, you, hand } = view;
  const count = seats.length;
  const winners = new Map();
  for (const w of wins()) winners.set(w.seat, (winners.get(w.seat) ?? 0) + w.amount);
  const best = winningCards();

  $('seats').replaceChildren(...seats.flatMap((s, seat) => {
    const place = `p${(seat - (you ?? 0) + count) % count}`;
    if (!s) {
      return you === null && view.canPlay ? h('button', { class: `seat empty ${place}`, onclick: () => send({ type: 'sit', seat }) }, 'Sit') : [];
    }
    const acting = hand?.toAct === seat;
    const won = winners.get(seat);
    const status = won ? `Won ${money(won)}` : s.leaving ? 'Leaving' : !s.connected ? 'Offline'
      : s.out && !s.inHand ? 'Out' : s.sittingOut ? 'Sitting out' : s.stack === 0 && !s.allIn ? 'Out of chips' : s.lastAction ?? '';
    const classes = ['seat', place, seat === you && 'you', acting && 'acting', s.folded && 'folded', won && 'won', (s.sittingOut || !s.connected) && 'away'];
    return [
      h('div', { class: classes.filter(Boolean).join(' ') },
        h('div', { class: 'cards' }, s.folded && seat !== you ? [] : s.cards.map((c, i) => drawCard(c, c && best && won ? best : null, i))),
        h('div', { class: 'plate' }, h('strong', {}, s.username), h('span', {}, money(s.stack)),
          h('em', {}, status), acting && h('div', { class: 'timer' }, h('div', { id: 'timer' }))),
        hand && hand.button === seat && h('span', { class: 'dealer', title: 'Dealer button' }, 'D')),
      s.bet > 0 && hand.phase !== 'done' ? h('span', { class: `bet ${place}` }, money(s.bet)) : []
    ].flat();
  }));
  moveTimer();
}

const minutes = (until) => {
  const left = Math.max(0, Math.ceil((until - Date.now() - clockOffset) / 1000));
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
};

function moveTimer() {
  if ($('blinds')) $('blinds').textContent = `Blinds ${view.config.smallBlind}/${view.config.bigBlind}${!view.blindsUpAt ? '' : view.blindsUpAt - Date.now() - clockOffset > 0 ? ` · up in ${minutes(view.blindsUpAt)}` : ' · up next hand'}`;
  warnTurn();
  if ($('alone') && view.aloneBy) $('alone').textContent = minutes(view.aloneBy);
  if ($('choice') && view.decideBy) $('choice').textContent = `${Math.max(0, Math.ceil((view.decideBy - Date.now() - clockOffset) / 1000))}s`;
  const bar = $('timer');
  if (!bar || !view.deadline) return;
  const left = Math.max(0, view.deadline - Date.now() - clockOffset);
  bar.style.width = `${(left / view.config.turnMs) * 100}%`;
  bar.classList.toggle('low', left < 8000);
}

// Your last ten seconds: takes over the blinds line, with a sound at ten and ticks from five.
function warnTurn() {
  const left = view?.legal && view.deadline && sentTurn !== turnKey(view.hand) ? Math.ceil((view.deadline - Date.now() - clockOffset) / 1000) : Infinity;
  const warning = left <= WARN_SECONDS;
  document.querySelector('.seat.you')?.classList.toggle('hurry', warning);
  $('blinds')?.classList.toggle('warn', warning);
  if (!warning) { warnedAt = null; return; }
  const seconds = Math.max(0, left);
  if ($('blinds')) $('blinds').textContent = `You ${view.legal.canCheck ? 'check' : 'fold'} in ${seconds}s`;
  if (warnedAt === null) playWarning();
  else if (seconds < warnedAt && seconds > 0 && seconds <= 5) playTick();
  warnedAt = seconds;
}
setInterval(moveTimer, 200);

// Who won, with what. Pots won by the same people are added together; side pots get a smaller line.
function winnerBanner(results) {
  const pots = [];
  for (const r of results) {
    const names = r.winners.map((w) => w.username).join(' and ');
    const same = pots.find((p) => p.names === names);
    if (same) same.amount += r.amount;
    else pots.push({ names, amount: r.amount, hand: r.hand, winners: r.winners });
  }
  const line = (p) => `${p.names} ${p.winners.length > 1 ? 'split' : 'wins'} ${money(p.amount)}`;
  const [main, ...side] = pots;
  const first = !shown.has('winner'); // only pop in once, not on every update
  shown.add('winner');
  return h('div', { class: first ? 'winner new' : 'winner' },
    h('p', { class: 'who' }, line(main)),
    h('p', { class: 'what' }, main.hand ?? 'Everyone else folded'),
    // No room for these on a phone when there are side pots; the board still lights up.
    !side.length && main.winners.length === 1 && main.winners[0].cards.length > 0 && h('div', { class: 'five' }, madeHand(main.winners[0].cards).map((c) => cardEl(c))),
    side.map((p) => h('p', { class: 'side' }, `${line(p)} · ${p.hand}`)));
}

// Who scored in a league game, and whether it was saved.
function leagueResult() {
  const { places, status, early } = view.result;
  const counts = places.length >= view.league.minPlayers && status !== 'ended';
  const message = places.length < view.league.minPlayers ? `League games need ${view.league.minPlayers} players, so this one doesn’t count.`
    : status === 'ended' ? 'The league has ended, so this one doesn’t count.' : status === 'saved' ? 'Saved to the league.' : 'Saving…';
  return [
    early && h('p', { class: 'note' }, 'Ended early. Places go by chips.'),
    counts && h('ol', { class: 'points' }, places.filter((p) => p.points > 0).map((p) => h('li', {},
      h('span', {}, `${ordinal(p.place)} ${p.username}${p.mostHands ? ' (most hands)' : ''}`), h('strong', {}, `+${p.points}`)))),
    h('p', { class: 'note' }, message, ' ', h('a', { href: `/league?id=${view.league.id}` }, 'Standings'))
  ].filter(Boolean);
}

function renderCentre() {
  const { hand, seats, running, config } = view;
  const seated = seats.filter(Boolean).length;
  const lines = [];
  if (hand && (running || hand.phase !== 'done')) {
    const best = winningCards();
    if (hand.phase === 'cutting') lines.push(h('p', { class: 'note' }, 'Deck sealed. Cutting…'));
    else {
      lines.push(h('div', { class: 'board' }, Array.from({ length: 5 }, (_, i) =>
        (hand.board[i] ? drawCard(hand.board[i], best, i < 3 ? i : 0) : h('span', { class: 'card slot' })))));
      if (hand.phase === 'done') {
        lines.push(winnerBanner(hand.results));
      } else lines.push(h('p', { class: 'pot' }, 'Pot ', h('strong', {}, money(hand.pot))), h('p', { class: 'blinds', id: 'blinds' }));
    }
    if (view.decideBy) lines.push(h('p', { class: 'note' }, 'Waiting for rebuys: ', h('strong', { id: 'choice' })));
  } else if (view.winner) {
    lines.push(h('p', { class: 'champion' }, `${view.winner.username} wins the game!`),
      ...(view.league && view.result ? leagueResult() : [h('p', { class: 'note' }, view.result?.early ? `Ended early, with ${money(view.winner.chips)} chips.` : `All ${money(view.winner.chips)} chips.`)]));
  } else {
    if (view.league) lines.push(h('p', { class: 'league' }, view.league.name));
    lines.push(h('p', { class: 'note' }, `No-limit Hold’em · blinds ${config.smallBlind}/${config.bigBlind}`),
      h('p', { class: 'note' }, seated < 2 ? 'Waiting for players. Send them the link above.' : 'Ready when you are.'));
    if (view.league && seated < view.league.minPlayers) lines.push(h('p', { class: 'note' }, `Needs ${view.league.minPlayers} players to count.`));
  }
  const note = (...text) => lines.push(h('p', { class: 'note' }, ...text));
  if (hand && hand.phase !== 'cutting' && hand.phase !== 'done') for (const f of hand.forfeits) note(`${f.username} is out. ${money(f.chips)} chips added to the pot.`);
  if (view.aloneBy) note('Waiting for missing players: ', h('strong', { id: 'alone' }));
  else for (const a of view.away) note(`${a.username} is away: ${a.dealsLeft ? `can miss ${a.dealsLeft} more deal${a.dealsLeft > 1 ? 's' : ''}` : 'out at the next deal'}.`);
  if (view.ending) note('This is the last hand.');
  if (view.paused) lines.unshift(h('p', { class: 'champion' }, 'Paused'));
  $('centre').replaceChildren(...lines);
  moveTimer();
}

/* ---------- Your controls ---------- */

const turnKey = (hand) => `${hand.id}|${hand.stage}|${hand.currentBet}|${hand.pot}`;

function renderControls() {
  const box = $('controls');
  if (!view) return;
  const { you, seats, hand, legal, running, config } = view;
  const me = you === null ? null : seats[you];
  const button = (text, onclick, cls = '', disabled = false) => h('button', { onclick, class: cls, disabled }, text);
  const best = view.yourHand ? h('p', { class: 'best' }, 'Your hand: ', h('strong', {}, view.yourHand)) : [];
  const sliding = document.activeElement?.id === 'slider';

  if (!me) return box.replaceChildren(h('p', { class: 'note' }, view.canPlay ? 'Tap an empty seat to join the game.' : 'You can watch, but only players in this league can sit. An admin can add you; then reload this page.'));
  if (legal) {
    const turn = turnKey(hand);
    if (turn !== raiseTurn) { raiseTurn = turn; raiseTo = legal.raise?.min ?? null; }
    else if (sliding) return undefined; // don't pull the slider out from under a thumb
    const answered = sentTurn === turn;
    const move = (m, to) => () => { sentTurn = turn; send({ type: 'act', handId: hand.id, move: m, to }); renderControls(); };
    const rows = [];
    if (legal.raise) {
      const { min, max } = legal.raise;
      const clamp = (n) => Math.max(min, Math.min(max, Math.round(n)));
      const verb = hand.currentBet ? 'Raise to' : 'Bet';
      const go = button('', () => move('raise', raiseTo)(), 'raise', answered);
      const slider = h('input', { type: 'range', id: 'slider', min, max, step: 1, value: raiseTo, 'aria-label': verb });
      const set = (n) => { raiseTo = clamp(n); slider.value = raiseTo; go.textContent = raiseTo === max ? `All-in ${money(max)}` : `${verb} ${money(raiseTo)}`; };
      // Rounds the slider to 10s, but the ends stay exact.
      slider.oninput = () => { const n = Number(slider.value); set(n >= max || n <= min ? n : Math.round(n / 10) * 10); };
      slider.onchange = () => slider.blur();
      const pot = (part) => hand.currentBet + (hand.pot + legal.toCall) * part;
      set(raiseTo);
      rows.push(h('div', { class: 'sizes' }, button('Min', () => set(min)), button('½ pot', () => set(pot(0.5))), button('Pot', () => set(pot(1))), button('Max', () => set(max))),
        slider,
        h('div', { class: 'moves' }, button('Fold', move('fold'), 'fold', answered),
          legal.canCheck ? button('Check', move('check'), 'primary', answered) : button(`Call ${money(legal.toCall)}`, move('call'), 'primary', answered), go));
    } else {
      rows.push(h('div', { class: 'moves' }, button('Fold', move('fold'), 'fold', answered),
        legal.canCheck ? button('Check', move('check'), 'primary', answered) : button(`${legal.toCall === me.stack ? 'All-in' : 'Call'} ${money(legal.toCall)}`, move('call'), 'primary', answered)));
    }
    return box.replaceChildren(...[best, rows].flat());
  }

  const playing = hand && hand.phase !== 'done' && me.inHand;
  const row = [];
  if (view.winner) {
    if (seats.filter(Boolean).length > 1) row.push(button('New game', () => send({ type: 'new-game' }), 'primary'));
  } else if (view.canRebuy && !playing) {
    row.push(button(`Rebuy ${money(config.startingChips)}`, () => send({ type: 'rebuy' }), 'primary'));
    if (config.rebuys !== undefined) row.push(button('No, I’m out', () => send({ type: 'decline' })));
  } else if (!running && seats.filter((s) => s && s.stack > 0 && !s.sittingOut).length > 1) row.push(button('Deal the first hand', () => send({ type: 'start' }), 'primary'));
  if (me.stack > 0 || playing) row.push(me.sittingOut ? button('I’m back', () => send({ type: 'sit-out', out: false }), 'primary') : button('Sit out', () => send({ type: 'sit-out', out: true })));
  row.push(button('Leave seat', () => { if (!playing || confirm('Leave now? You’ll fold this hand, but keep the rest of your chips.')) send({ type: 'stand' }); }));
  return box.replaceChildren(...[best, h('div', { class: 'moves quiet' }, row)].flat());
}

/* ---------- Scores and fairness ---------- */

function renderPanel() {
  const signed = (n) => (n > 0 ? `+${money(n)}` : money(n));
  const limited = view.config.rebuys !== undefined;
  const rebuy = (s) => (s.rebuys >= view.config.rebuys ? 'Used' : s.out ? 'Turned down' : 'Available');
  const list = [...proofs.values()].filter((p) => p.checks?.length).reverse();
  $('panel-body').replaceChildren(
    h('div', { class: 'row tools' },
      h('button', { onclick: () => { setSound(!soundOn()); renderPanel(); } }, soundOn() ? 'Turn sound off' : 'Turn sound on'),
      view.admin && view.running && !view.ending && h('button', { onclick: () => {
        if (confirm('End the game after this hand? Places will go by how many chips each player has.')) { send({ type: 'end-game' }); $('panel').close(); }
      } }, 'End the game')),
    h('h2', {}, 'Scores'),
    view.scores.length ? h('table', { class: 'data' },
      h('thead', {}, h('tr', {}, ['Player', limited ? 'Rebuy' : 'Bought in', 'Hands won', 'Chips', 'Up or down'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, view.scores.map((s) => h('tr', {}, h('th', { scope: 'row' }, s.username), h('td', {}, limited ? rebuy(s) : money(s.bought)), h('td', {}, s.handsWon), h('td', {}, money(s.chips)),
        h('td', { class: s.net > 0 ? 'up' : s.net < 0 ? 'down' : '' }, signed(s.net)))))) : h('p', {}, 'Nobody has sat down yet.'),
    h('h2', {}, 'Fairness checks'),
    h('p', {}, 'Your browser checked these hands against the seals it got before the deal. ', h('a', { href: '/fairness', target: '_blank' }, 'How it works')),
    list.length ? h('div', {}, list.map((p, i) => h('details', { open: i === 0 },
      h('summary', {}, `Hand ${p.number}: ${p.checks.every((c) => c.ok) ? 'passed' : 'FAILED'}`),
      h('ul', { class: 'checks' }, p.checks.map((c) => h('li', { class: c.ok ? 'ok' : 'bad' }, `${c.ok ? '✓' : '✗'} ${c.label}`))),
      h('p', { class: 'note' }, `Your cut: ${p.cut}. Final cut: ${p.finalCut}. First seal: ${p.seals[0].slice(0, 16)}…`))))
      : h('p', { class: 'note' }, 'Hands you play will show up here.'));
}
$('pause').onclick = () => send({ type: 'pause', on: !view.paused });
$('menu').onclick = () => { if (view) { renderPanel(); $('panel').showModal(); } };

/* ---------- Start ---------- */

$('share').textContent = `Invite · ${code}`;
$('share').onclick = () => shareLink('Poker', location.href).then((copied) => { if (copied) toast('Table link copied.'); }).catch(() => toast(`This table is ${code}`));
api(`/tables/${encodeURIComponent(code)}`).then(connect).catch((error) => {
  if (error.status === 401) location.href = loginUrl();
  else $('centre').replaceChildren(h('p', { class: 'note' }, error.message), h('a', { class: 'button', href: '/lobby' }, 'Back to the lobby'));
});
