import { $, api } from './ui.js';
import { loginKey } from './account.js';

// The token sits after the # so it is never part of a web address the server logs.
const token = location.hash.slice(1);
const form = $('form');
const fail = (error) => { $('error').textContent = error.message; $('submit').disabled = false; };

api('/reset/check', { token }).then(({ username }) => {
  form.username.value = username;
  form.hidden = false;
  form.password.focus();
}).catch(fail);

form.onsubmit = async (event) => {
  event.preventDefault();
  $('error').textContent = '';
  $('submit').disabled = true;
  try {
    await api('/reset', { token, key: await loginKey(form.username.value, form.password.value) });
    location.replace('/lobby');
  } catch (error) { fail(error); }
};
