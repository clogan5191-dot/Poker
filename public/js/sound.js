// Table sounds, made in the browser so there are no audio files to load.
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
  context ??= new Audio();
  if (context.state !== 'running') context.resume().catch(() => {});
}
if (typeof window !== 'undefined') for (const event of ['pointerup', 'click', 'keydown']) window.addEventListener(event, unlock);

const ready = () => on && context?.state === 'running';

// A handful of clay chips landing: short bright clicks, bunched up at the start.
export function chipSamples(rate, random = Math.random) {
  const samples = new Float32Array(Math.round(rate * 0.55));
  for (let chip = 0; chip < 9; chip += 1) {
    const start = Math.round(rate * (0.4 * (chip / 9) ** 1.4 + random() * 0.02));
    const pitch = 2300 + random() * 1900;
    const level = (1 - chip / 14) * (0.6 + random() * 0.4);
    for (let i = 0; i < rate * 0.09 && start + i < samples.length; i += 1) {
      const t = i / rate;
      const ring = Math.sin(2 * Math.PI * pitch * t) + 0.6 * Math.sin(2 * Math.PI * pitch * 1.52 * t);
      samples[start + i] += level * (ring * Math.exp(-t * 75) + (random() * 2 - 1) * Math.exp(-t * 320));
    }
  }
  const peak = samples.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
  return samples.map((x) => (x / peak) * 0.5);
}

export function playChips() {
  if (!ready()) return;
  if (!chips) {
    const samples = chipSamples(context.sampleRate);
    chips = context.createBuffer(1, samples.length, context.sampleRate);
    chips.copyToChannel(samples, 0);
  }
  const source = context.createBufferSource();
  source.buffer = chips;
  source.playbackRate.value = 0.92 + Math.random() * 0.16; // so no two bets sound the same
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
