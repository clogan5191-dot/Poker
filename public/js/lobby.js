import { $, api, h, loginUrl } from './ui.js';

const fail = (error) => {
  if (error.status === 401) location.href = loginUrl();
  else $('error').textContent = error.message;
};
const open = (code) => { location.href = `/table?code=${code}`; };

api('/me').then(({ username, tables }) => {
  $('me').textContent = username;
  $('recent').hidden = !tables.length;
  $('tables').append(...tables.map((t) => h('li', {}, h('a', { href: `/table?code=${t.code}` },
    h('span', { class: 'code' }, t.code), h('span', {}, `Last there ${new Date(t.last_at).toLocaleDateString()}`)))));
}).catch(fail);

$('create').onclick = () => {
  $('create').disabled = true;
  api('/tables', {}).then((t) => open(t.code)).catch((e) => { $('create').disabled = false; fail(e); });
};
$('join').onsubmit = (event) => {
  event.preventDefault();
  const code = event.target.code.value.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) $('error').textContent = 'Table codes are 6 letters and numbers.';
  else api(`/tables/${code}`).then(() => open(code)).catch(fail);
};
$('out').onclick = () => api('/sign-out', {}).then(() => { location.href = '/'; }).catch(fail);
