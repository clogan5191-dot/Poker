import { $, api, h, loginUrl, ordinal } from './ui.js';

const id = new URLSearchParams(location.search).get('id') ?? '';
const fail = (error) => {
  if (error.status === 401) location.href = loginUrl();
  else { $('error').textContent = error.message; $('error').scrollIntoView({ block: 'center' }); }
};
let admin = false;
let everyone = [];
let opened = new Set(); // games the reader has opened, kept open when the page redraws

const change = (path, body) => {
  $('error').textContent = '';
  return api(`/leagues/${id}/${path}`, body).then(render).catch((error) => { fail(error); return api(`/leagues/${id}`).then(render); }).catch(fail);
};
const head = (names) => h('thead', {}, h('tr', {}, names.map((n) => h('th', { scope: 'col' }, n))));

function render(league) {
  document.title = `${league.name} – Poker`;
  $('name').textContent = league.name;
  $('league').hidden = false;

  const top = league.standings.filter((s) => s.rank === 1 && s.points > 0).map((s) => s.username);
  $('champion').hidden = !league.ended;
  $('champion').textContent = !top.length ? 'This league has ended.' : top.length > 1 ? `${top.join(' and ')} share the title!` : `${top[0]} is the champion!`;

  $('standings').replaceChildren(head(['Player', 'Points', 'Games', 'Wins', 'Top 3', 'Most hands', 'Hands won', 'Rebuys']),
    h('tbody', {}, league.standings.map((s) => h('tr', {}, h('th', { scope: 'row' }, `${s.rank}. ${s.username}`),
      h('td', {}, h('strong', {}, s.points)), [s.games, s.wins, s.topThree, s.mostHands, s.handsWon, s.rebuys].map((n) => h('td', {}, n))))));
  if (!league.standings.length) $('standings').replaceChildren(h('caption', { class: 'note' }, 'Nobody is in this league yet.'));
  const [first, second, third] = league.rules.places;
  $('rules').textContent = `Winning is worth ${first} points, second ${second} and third ${third}. Winning the most hands adds ${league.rules.mostHands}. Games need at least ${league.rules.minPlayers} players to count.`;

  $('games').replaceChildren(...(league.games.length ? league.games.map((g) => {
    const winners = g.results.filter((r) => r.place === 1).map((r) => r.username).join(' and ');
    return h('details', { open: opened.has(g.id), ontoggle: (e) => { if (e.target.open) opened.add(g.id); else opened.delete(g.id); } },
      h('summary', {}, `${new Date(g.at).toLocaleDateString()} · ${winners} won${g.voided ? ' · Doesn’t count' : ''}`),
      h('table', { class: `data${g.voided ? ' voided' : ''}` }, head(['Player', 'Hands won', 'Rebuys', 'Points']),
        h('tbody', {}, g.results.map((r) => h('tr', {}, h('th', { scope: 'row' }, `${ordinal(r.place)} ${r.username}`),
          h('td', {}, r.mostHands ? `${r.handsWon} (most)` : r.handsWon), h('td', {}, r.rebuys), h('td', {}, r.points))))),
      h('p', { class: 'note' }, `Table ${g.code}.${g.early ? ' Ended early, so places went by chips.' : ''}`),
      admin && h('button', { onclick: () => change('void', { game: g.id, voided: !g.voided }) }, g.voided ? 'Count this game again' : 'Don’t count this game'));
  }) : [h('p', { class: 'note' }, 'No games yet.')]));

  $('admin').hidden = !admin;
  $('members').replaceChildren(...(league.ended ? [h('p', { class: 'note' }, 'This league has ended. Reopen it to play more games.')] : [
    h('p', { class: 'note' }, 'Tick everyone who is playing. They need an account first, which you can add in the lobby.'),
    ...everyone.map((username) => h('label', { class: 'tick' }, h('input', { type: 'checkbox', checked: league.members.includes(username),
      onchange: (e) => { e.target.disabled = true; change('players', { username, member: e.target.checked }); } }), username))]));
  $('end').textContent = league.ended ? 'Reopen the league' : 'End the league';
  $('end').onclick = () => {
    if (league.ended || confirm('End this league and name the champion? You can reopen it later.')) change('end', { ended: !league.ended });
  };
}

api('/me').then(async (me) => {
  admin = me.admin;
  if (admin) everyone = (await api('/players')).players;
  render(await api(`/leagues/${encodeURIComponent(id)}`));
}).catch(fail);
