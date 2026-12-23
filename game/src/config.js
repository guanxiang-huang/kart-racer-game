// Sunset Cove Kart Club: the roster, the item shelf and the house rules.
// Every name, colour and contraption here is invented for this game.

export const LAPS = 3;
export const RACER_COUNT = 8;

export const RACERS = [
  { name: 'Pip', body: '#ff5964', dark: '#c22f3d', helmet: '#ffe74c', skill: 1.0 },
  { name: 'Marina', body: '#2ec4b6', dark: '#178f84', helmet: '#ffffff', skill: 0.985 },
  { name: 'Bruno', body: '#ff9f1c', dark: '#d97a06', helmet: '#3a2e39', skill: 0.972 },
  { name: 'Cleo', body: '#9b5de5', dark: '#7438bd', helmet: '#f1fa8c', skill: 0.99 },
  { name: 'Dante', body: '#4361ee', dark: '#2b3fae', helmet: '#ff8fab', skill: 0.965 },
  { name: 'Esme', body: '#f15bb5', dark: '#c2338c', helmet: '#caf0f8', skill: 0.978 },
  { name: 'Felix', body: '#43aa8b', dark: '#2c7a60', helmet: '#ffd166', skill: 0.958 },
  { name: 'Gia', body: '#f4f1de', dark: '#c9c2a3', helmet: '#e07a5f', skill: 0.969 },
];

// The four things a gift crate can hold. `blurb` is shown in the item slot
// and on the title screen so a first-time driver knows what Space will do.
export const ITEMS = {
  chili: { name: 'Chili Boost', blurb: 'A mouthful of sunset peppers: big speed, briefly.', color: '#ff5964' },
  bubble: { name: 'Bubble Shield', blurb: 'A soap bubble that pops instead of you spinning.', color: '#7bdff2' },
  anchor: { name: 'Anchor Drop', blurb: 'Leave a harbour anchor behind for the next kart.', color: '#8d99ae' },
  gust: { name: 'Seagull Gust', blurb: 'Startled gulls whirl the nearest rival ahead.', color: '#ffe74c' },
};
export const ITEM_KEYS = Object.keys(ITEMS);

export const PHYSICS = {
  maxSpeed: 452, // world units per second on asphalt
  boostSpeed: 612,
  reverseSpeed: 150,
  accel: 372,
  brake: 560,
  turnRate: 2.75, // radians per second at full lock
  driftTurnRate: 3.85,
  grip: 9.5, // lateral velocity damping, per second
  driftGrip: 2.1,
  kartRadius: 21,
};

export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds == null) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

export function ordinal(n) {
  return ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'][n - 1] || `${n}th`;
}
