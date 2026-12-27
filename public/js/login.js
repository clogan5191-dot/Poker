import { $, api } from './ui.js';
import { loginKey } from './account.js';

let creating = false;
const form = $('form');

$('switch').onclick = () => {
  creating = !creating;
  $('title').textContent = creating ? 'Create an account' : 'Sign in';
  $('submit').textContent = creating ? 'Create account' : 'Sign in';
  $('switch').textContent = creating ? 'Already have an account? Sign in' : 'New here? Create an account';
  $('invite').hidden = !creating;
  $('forgot').hidden = creating;
  form.invite.required = creating;
  form.password.autocomplete = creating ? 'new-password' : 'current-password';
  $('error').textContent = '';
};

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
