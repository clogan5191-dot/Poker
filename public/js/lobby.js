import { $, api, h, loginUrl, shareLink } from './ui.js';
import { loginKey } from './account.js';

const fail = (error) => {
  if (error.status === 401) location.href = loginUrl();
  else { $('error').textContent = error.message; $('error').scrollIntoView({ block: 'center' }); }
};
const go = (code) => `/table?code=${code}`;
let me;

/* ---------- Tables ---------- */

let listed = '';
async function refresh() {
  const { tables } = await api('/tables');
  $('waiting').hidden = me.admin || tables.length > 0;
  const now = JSON.stringify(tables);
  if (now !== listed) {
    listed = now;
    $('open').replaceChildren(...tables.map((t) => h('li', {}, h('a', { href: go(t.code) },
      h('span', {}, h('strong', {}, t.code), h('small', {}, t.league ?? 'Just for fun')), h('span', { class: 'join' }, 'Join')))));
  }
  const earlier = me.tables.filter((t) => !tables.some((open) => open.code === t.code));
  $('recent').hidden = !earlier.length;
  $('tables').replaceChildren(...earlier.map((t) => h('li', {}, h('a', { href: go(t.code) },
    h('span', {}, t.code), h('span', {}, `Last there ${new Date(t.last_at).toLocaleDateString()}`)))));
}

$('create').onclick = () => {
  $('create').disabled = true;
  api('/tables', { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, league: $('for').value || null }).then((t) => { location.href = go(t.code); })
    .catch((error) => { $('create').disabled = false; fail(error); });
};

// Runs a form's work once at a time and shows what went wrong.
function onSubmit(id, work) {
  $(id).onsubmit = async (event) => {
    event.preventDefault();
    const form = event.target;
    const button = form.querySelector('button');
    $('error').textContent = '';
    button.disabled = true;
    try { await work(form); } catch (error) { fail(error); } finally { button.disabled = false; }
  };
}

/* ---------- Leagues ---------- */

async function showLeagues() {
  const { leagues } = await api('/leagues');
  $('leagues').replaceChildren(...leagues.map((l) => h('li', {}, h('a', { href: `/league?id=${l.id}` }, h('span', {}, l.name), h('span', {}, l.ended ? 'Ended' : 'Standings')))));
  $('for').replaceChildren(...leagues.filter((l) => !l.ended).map((l) => h('option', { value: l.id }, l.name)), h('option', { value: '' }, 'Just for fun'));
}
onSubmit('league-form', async (form) => {
  const { id } = await api('/leagues', { name: form.elements.name.value });
  location.href = `/league?id=${id}`;
});

/* ---------- Accounts (admins) ---------- */

onSubmit('add', async (form) => {
  $('players-done').textContent = '';
  const username = form.username.value.trim();
  await api('/players/add', { username, key: await loginKey(username, form.password.value) });
  await showPlayers();
  form.reset(); // before saying it worked, so it can't wipe the next name being typed
  $('players-done').textContent = `${username} can sign in now.`;
});

function editPassword(username) {
  $('players-done').textContent = '';
  const close = () => { $('edit').hidden = true; };
  const form = h('form', { class: 'stack', id: 'set-password' },
    h('label', {}, `New password for ${username} `, h('input', { name: 'password', required: true, minLength: 8, autocomplete: 'off', autocapitalize: 'none', spellcheck: false, placeholder: 'At least 8 characters' })),
    h('div', { class: 'row' }, h('button', { class: 'primary' }, 'Save password'), h('button', { type: 'button', onclick: close }, 'Cancel')),
    h('button', { type: 'button', class: 'link', onclick: () => sendLink(username).catch(fail) }, 'Or send a link so they can choose it'));
  $('edit').replaceChildren(form);
  $('edit').hidden = false;
  onSubmit('set-password', async () => {
    await api('/players/password', { username, key: await loginKey(username, form.password.value) });
    close();
    $('players-done').textContent = `${username} has a new password.`;
  });
  form.password.focus();
}

async function sendLink(username) {
  const link = await api('/players/reset', { username });
  const url = `${location.origin}/reset#${link.token}`;
  const button = h('button', { class: 'primary', onclick: async () => {
    try { if (await shareLink('New poker password', url)) button.textContent = 'Copied'; } catch { field.select(); }
  } }, matchMedia('(pointer: coarse)').matches && navigator.share ? 'Send link' : 'Copy link');
  const field = h('input', { readOnly: true, value: url, 'aria-label': `Reset link for ${link.username}`, onfocus: () => field.select() });
  $('edit').replaceChildren(h('p', {}, 'Send this to ', h('strong', {}, link.username), '. It works once, within 24 hours.'), field, button);
}

async function showPlayers() {
  const { players } = await api('/players');
  $('names').replaceChildren(...players.map((name) => h('li', { class: 'player' }, h('span', {}, name),
    h('button', { 'aria-label': `Set ${name}’s password`, onclick: () => editPassword(name) }, 'Set password'))));
  $('players').hidden = false;
}

onSubmit('password', async (form) => {
  $('password-done').textContent = '';
  await api('/password', { current: await loginKey(me.username, form.current.value), key: await loginKey(me.username, form.password.value) });
  form.reset();
  $('password-done').textContent = 'Your password is changed.';
});

/* ---------- Start ---------- */

api('/me').then(async (user) => {
  me = user;
  $('me').textContent = user.username;
  $('start').hidden = !user.admin;
  $('new-league').hidden = !user.admin;
  showLeagues().catch(fail);
  if (user.admin) showPlayers().catch(fail);
  await refresh();
  setInterval(() => { if (!document.hidden) refresh().catch(() => {}); }, 8000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh().catch(() => {}); });
}).catch(fail);
$('out').onclick = () => api('/sign-out', {}).then(() => { location.href = '/'; }).catch(fail);
