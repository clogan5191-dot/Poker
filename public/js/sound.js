// Table sounds. The chips are a real recording from Kenney's Casino Audio pack (kenney.nl, CC0),
// softened. The warning beeps are made in the browser.
let context = null;
let chips = null;
let on = true;
try { on = localStorage.getItem('sound') !== 'off'; } catch { /* storage is blocked: keep the default */ }

export const soundOn = () => on;
export function setSound(value) {
  on = value;
  try { localStorage.setItem('sound', value ? 'on' : 'off'); } catch { /* lasts until the page closes */ }
}

// Browsers only allow sound after a tap, click or key press.
function unlock() {
  const Audio = window.AudioContext ?? window.webkitAudioContext;
  if (!Audio) return;
  if (!context) {
    context = new Audio();
    fetch('/sounds/chips.mp3').then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`chip sound: ${r.status}`))))
      .then((data) => context.decodeAudioData(data)).then((sound) => { chips = sound; })
      .catch((error) => console.warn(error)); // the game plays fine without it
  }
  if (context.state !== 'running') context.resume().catch(() => {});
}
if (typeof window !== 'undefined') for (const event of ['pointerup', 'click', 'keydown']) window.addEventListener(event, unlock);

const ready = () => on && context?.state === 'running';

export function playChips() {
  if (!ready() || !chips) return;
  const source = context.createBufferSource();
  source.buffer = chips;
  source.playbackRate.value = 0.96 + Math.random() * 0.08; // so no two bets sound the same
  source.connect(context.destination);
  source.start();
}

function beep(pitch, after, length, level) {
  const start = context.currentTime + after;
  const tone = context.createOscillator();
  const volume = context.createGain();
  tone.frequency.value = pitch;
  volume.gain.setValueAtTime(0, start);
  volume.gain.linearRampToValueAtTime(level, start + 0.01);
  volume.gain.exponentialRampToValueAtTime(0.001, start + length);
  tone.connect(volume).connect(context.destination);
  tone.start(start);
  tone.stop(start + length);
}

export function playWarning() {
  if (on) navigator.vibrate?.([120, 80, 120]);
  if (!ready()) return;
  beep(880, 0, 0.2, 0.3);
  beep(660, 0.22, 0.3, 0.3);
}
export function playTick() {
  if (ready()) beep(990, 0, 0.09, 0.2);
}

// True when the player whose turn it was put chips in. Blinds don't count.
export function chipsWentIn(before, after) {
  if (before?.hand?.phase !== 'betting' || before.hand.id !== after.hand?.id || before.hand.toAct === null) return false;
  const seat = before.hand.toAct;
  // Going all-in for less ends with chips handed back, so the pot alone can't tell.
  return after.hand.pot > before.hand.pot || (!before.seats[seat]?.allIn && !!after.seats[seat]?.allIn);
}
