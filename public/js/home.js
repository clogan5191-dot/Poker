import { $, api, cardEl } from './ui.js';
$('fan').append(...['Ts', 'Js', 'Qs', 'Ks', 'As'].map((c) => cardEl(c)));
api('/me').then(() => { $('enter').textContent = 'Go to the lobby'; }).catch(() => {});
