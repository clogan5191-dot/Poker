import { $, api } from './ui.js';
import { loginKey } from './account.js';

const form = $('form');

// Admins create the players' accounts. /login?setup is only for making an admin's own first one.
const creating = new URLSearchParams(location.search).has('setup');
if (creating) {
  $('title').textContent = 'Create the admin account';
  $('submit').textContent = 'Create account';
  $('invite').hidden = false;
  $('forgot').hidden = true;
  form.invite.required = true;
  form.password.autocomplete = 'new-password';
}

form.onsubmit = async (event) => {
  event.preventDefault();
  $('error').textContent = '';
  $('submit').disabled = true;
  try {
    const username = form.username.value.trim();
    const key = await loginKey(username, form.password.value);
    await api(creating ? '/sign-up' : '/sign-in', { username, key, invite: form.invite.value });
    const next = new URL(new URLSearchParams(location.search).get('next') ?? '/lobby', location.origin);
    location.href = next.origin === location.origin ? next.href : '/lobby';
  } catch (error) {
    $('error').textContent = error.message;
    $('submit').disabled = false;
  }
};
