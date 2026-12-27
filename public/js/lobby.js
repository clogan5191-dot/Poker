import { $, api, h, loginUrl, shareLink } from './ui.js';

const fail = (error) => {
  if (error.status === 401) location.href = loginUrl();
  else $('error').textContent = error.message;
};
const go = (code) => `/table?code=${code}`;
let me;

/* ---------- Tables ---------- */

let listed = '';
async function refresh() {
  const { tables } = await api('/tables');
  $('waiting').hidden = me.admin || tables.length > 0;
  if (tables.join() !== listed) {
    listed = tables.join();
    $('open').replaceChildren(...tables.map((code) => h('li', {}, h('a', { href: go(code) }, h('strong', {}, code), h('span', { class: 'join' }, 'Join')))));
  }
  const earlier = me.tables.filter((t) => !tables.includes(t.code));
  $('recent').hidden = !earlier.length;
  $('tables').replaceChildren(...earlier.map((t) => h('li', {}, h('a', { href: go(t.code) },
    h('span', {}, t.code), h('span', {}, `Last there ${new Date(t.last_at).toLocaleDateString()}`)))));
}

$('create').onclick = () => {
  $('create').disabled = true;
  api('/tables', { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }).then((t) => { location.href = go(t.code); })
    .catch((error) => { $('create').disabled = false; fail(error); });
};

/* ---------- Players and password resets (admins) ---------- */

async function reset(username) {
  const link = await api('/players/reset', { username });
  const url = `${location.origin}/reset#${link.token}`;
  const button = h('button', { class: 'primary', onclick: async () => {
    try { if (await shareLink('New poker password', url)) button.textContent = 'Copied'; } catch { field.select(); }
  } }, matchMedia('(pointer: coarse)').matches && navigator.share ? 'Send link' : 'Copy link');
  const field = h('input', { readOnly: true, value: url, 'aria-label': `Reset link for ${link.username}`, onfocus: () => field.select() });
  $('link').replaceChildren(h('p', {}, 'Send this to ', h('strong', {}, link.username), '. It works once, within 24 hours. Anyone with the link can use it, so send it only to them.'), field, button);
  $('link').hidden = false;
  $('link').scrollIntoView({ block: 'nearest' });
}

async function showPlayers() {
  const { players } = await api('/players');
  $('names').replaceChildren(...players.map((name) => h('li', { class: 'player' }, h('span', {}, name),
    h('button', { 'aria-label': `Reset ${name}’s password`, onclick: () => reset(name).catch(fail) }, 'Reset'))));
  $('players').hidden = false;
}

/* ---------- Start ---------- */

api('/me').then(async (user) => {
  me = user;
  $('me').textContent = user.username;
  $('create').hidden = !user.admin;
  if (user.admin) showPlayers().catch(fail);
  await refresh();
  setInterval(() => { if (!document.hidden) refresh().catch(() => {}); }, 8000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh().catch(() => {}); });
}).catch(fail);
$('out').onclick = () => api('/sign-out', {}).then(() => { location.href = '/'; }).catch(fail);
