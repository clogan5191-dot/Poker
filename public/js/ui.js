// Small helpers shared by the pages.
export const $ = (id) => document.getElementById(id);

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'class') el.className = value;
    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key in el) el[key] = value;
    else el.setAttribute(key, value);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

export async function api(path, body) {
  const response = await fetch(`/api${path}`, body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error ?? 'Something went wrong. Try again.'), { status: response.status });
  return data;
}

export const loginUrl = () => `/login?next=${encodeURIComponent(location.pathname + location.search)}`;

const SUITS = { c: ['♣', 'clubs'], d: ['♦', 'diamonds'], h: ['♥', 'hearts'], s: ['♠', 'spades'] };
const RANK_WORDS = { A: 'Ace', K: 'King', Q: 'Queen', J: 'Jack', T: '10' };

export function cardEl(card, extra = '') {
  if (!card) return h('span', { class: `card back ${extra}`, role: 'img', 'aria-label': 'Face-down card' });
  const [symbol, name] = SUITS[card[1]];
  return h('span', { class: `card ${name} ${extra}`, role: 'img', 'aria-label': `${RANK_WORDS[card[0]] ?? card[0]} of ${name}` },
    h('b', {}, card[0] === 'T' ? '10' : card[0]), h('i', {}, `${symbol}\uFE0E`));
}
