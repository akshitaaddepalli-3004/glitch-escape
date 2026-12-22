/* Glitch Escape: tuning constants, content definitions and persisted player data. */
window.GE = {};

GE.W = 1280;
GE.H = 720;

// On touch screens the playing field takes the screen's shape instead of leaving black bars:
// wider on phones (height stays 720), taller on iPads (width stays 1280), so everything keeps its
// size and there is just more room. Computers keep 16:9. game.js refines this (see fitField).
GE.ASPECT = 16 / 9;
(function () {
  const mq = (q) => !!(window.matchMedia && window.matchMedia(q).matches);
  const touch = mq('(pointer: coarse)') || (navigator.maxTouchPoints > 0 && !mq('(any-pointer: fine)'));
  const sw = window.screen && screen.width, sh = window.screen && screen.height;
  if (!touch || !sw || !sh) return;
  GE.fieldCanWiden = true; // game.js refines this from the real visible area (see fitField)
  const screenAspect = Math.max(sw, sh) / Math.min(sw, sh);
  GE.ASPECT = Math.min(2.4, Math.max(4 / 3, screenAspect));
  if (GE.ASPECT >= 16 / 9) GE.W = Math.round(720 * GE.ASPECT);
  else GE.H = Math.round(1280 / GE.ASPECT);
})();
document.documentElement.style.setProperty('--aspect', String(GE.ASPECT));

GE.CFG = {
  WIN_TIME: 90,
  MAX_HP: 3,
  PLAYER_R: 12, // hitbox is a little smaller than Byte's body (radius 13), so near-misses feel fair
  PLAYER_ACCEL: 3200,
  PLAYER_FRICTION: 9,
  SHIELD_DURATION: 2.5,
  SHIELD_COOLDOWN: 8,
  PARRY_WINDOW: 0.3,
  INVULN: 1.4,
  DASH_SPEED: 950,
  DASH_TIME: 0.16,
  DASH_IFRAMES: 0.24,
  DASH_COOLDOWN: 1.3,
  SHARDS_FOR_BOMB: 10,
  POWERUP_EVERY: 9,
  POWERUP_CHANCE: 1, // a power-up arrives every POWERUP_EVERY seconds when none is on screen
  POWERUP_LIFE: 7,
  WARP_TIME: 5,
  WARP_FACTOR: 0.45,
  MULT_TIME: 10,
  NEAR_MARGIN: 30,
  EVENT_WARN: 2.2,
  MAX_SCORES: 5,
  MAX_CORRUPTION: 10,
};

GE.PHASES = [
  { id: 'boot', name: 'Boot', desc: 'Warm-up. Learn the layout.' },
  { id: 'storm', name: 'Storm', desc: 'A hazard event every 10 seconds, each announced first.' },
  { id: 'panic', name: 'Kernel Panic', desc: 'The Kernel boss appears.' },
];

GE.DIFFICULTIES = {
  Easy: {
    count: 7, speed: 0.9, ramp: 14, gap: 230, rain: 0.16, bossHp: 6,
    roster: ['normal', 'homer', 'orbiter'],
    desc: 'Static, Seekers and Orbiters only. Wider Firewall gaps.',
  },
  Medium: {
    count: 9, speed: 1.0, ramp: 15, gap: 190, rain: 0.11, bossHp: 8,
    roster: ['normal', 'homer', 'orbiter', 'dasher', 'splitter'],
    desc: 'Adds Dashers and Splitters.',
  },
  Hard: {
    count: 12, speed: 1.2, ramp: 12, gap: 160, rain: 0.08, bossHp: 10,
    roster: ['normal', 'homer', 'orbiter', 'dasher', 'splitter', 'spawner', 'mimic'],
    desc: 'Every glitch type, including Nests and Mimics.',
  },
};

GE.SPAWN_WEIGHTS = { normal: 40, homer: 16, orbiter: 11, dasher: 14, splitter: 10, spawner: 7, mimic: 10 };

GE.GLITCH_INFO = {
  normal: { name: 'Static', desc: 'Drifts randomly and blinks short distances.' },
  homer: { name: 'Seeker', desc: 'Slowly turns to hunt you down.' },
  orbiter: { name: 'Orbiter', desc: 'Circles along a dotted path, blocking routes.' },
  dasher: { name: 'Dasher', desc: 'Flashes a warning line, then charges.' },
  splitter: { name: 'Splitter', desc: 'Breaks into two smaller pieces when shielded.' },
  spawner: { name: 'Nest', desc: 'Takes 5 shield hits. Spawns Static over time.' },
  mimic: { name: 'Mimic', desc: 'Mirrors your position across the screen.' },
  boss: { name: 'Kernel', desc: 'The boss. Shield into it to damage it. A data bomb or a Purge hits it twice as hard. Fires rings of packets and splits when shielded.' },
};

GE.EVENT_INFO = {
  firewall: { name: 'Firewall', hint: 'A laser wall will sweep across. Line up with the green gap, or dash or shield through.' },
  blackout: { name: 'Blackout', hint: 'Your vision will shrink to a circle. Glitch outlines stay faintly visible.' },
  rain: { name: 'Packet Rain', hint: 'Fast packets will fall from the top. Keep moving sideways.' },
};

GE.POWERUP_INFO = {
  repair: { name: 'Repair', desc: 'Restores 1 integrity, or gives a free shield at full integrity.' },
  warp: { name: 'Time Warp', desc: 'Slows every glitch and hazard for 5 seconds.' },
  purge: { name: 'Purge', desc: 'A shockwave that wipes out nearby glitches.' },
  mult: { name: 'Score x2', desc: 'Doubles every point for 10 seconds.' },
};

GE.MODIFIERS = {
  overclock: { name: 'Overclocked', desc: 'Glitches move 25% faster.', bonus: 0.3 },
  swarm: { name: 'Swarm', desc: '4 extra glitches at all times.', bonus: 0.3 },
  offline: { name: 'Offline', desc: 'No power-ups spawn.', bonus: 0.25 },
  glass: { name: 'Glass Core', desc: 'You have only 1 integrity.', bonus: 0.6 },
  dim: { name: 'Dim Signal', desc: 'Your vision is always limited.', bonus: 0.5 },
};

GE.ACHIEVEMENTS = {
  hello: { name: 'Hello, World', desc: 'Escape for the first time.' },
  flawless: { name: 'Flawless', desc: 'Escape without taking a hit.' },
  root: { name: 'Root Access', desc: 'Escape on Hard.' },
  kernel: { name: 'Panic Averted', desc: 'Destroy the Kernel boss.' },
  parry: { name: 'Counter-Signal', desc: 'Land 5 perfect parries in one run.' },
  combo: { name: 'Thread the Needle', desc: 'Reach a x5 close-call combo.' },
  bomb: { name: 'Big Red Button', desc: 'Detonate a data bomb.' },
  gc: { name: 'Garbage Collector', desc: 'Destroy 40 glitches in one run.' },
  blink: { name: 'Blink', desc: 'Dash 25 times in one run.' },
  overclocker: { name: 'Overclocker', desc: 'Escape with 2 or more modifiers on.' },
  daily: { name: 'Daily Driver', desc: 'Finish a daily challenge.' },
  highroller: { name: 'High Roller', desc: 'Score 5,000 points in one run.' },
};

GE.SKINS = [
  { id: 'patch', name: 'Byte', body: '#00e5ff', accent: '#7b5cff', unlock: null, req: 'Available from the start' },
  { id: 'ember', name: 'Ember', body: '#ff8a3d', accent: '#ff2e63', unlock: { ach: 'hello' }, req: 'Escape once' },
  { id: 'mint', name: 'Mint', body: '#5dffb0', accent: '#00a3ff', unlock: { count: 3 }, req: 'Earn 3 achievements' },
  { id: 'violet', name: 'Violet', body: '#b48cff', accent: '#ff4fd8', unlock: { ach: 'kernel' }, req: 'Destroy the Kernel' },
  { id: 'gold', name: 'Gold', body: '#ffd166', accent: '#ff9f1c', unlock: { ach: 'flawless' }, req: 'Escape without a hit' },
  { id: 'prism', name: 'Prism', body: 'rainbow', accent: '#ffffff', unlock: { count: 8 }, req: 'Earn 8 achievements' },
];

GE.PALETTES = {
  neon: {
    bg: '#05050b',
    grid: 'rgba(0,240,255,0.055)',
    accent2: '#ffe74c',
    warn: '#ff9f1c',
    shield: '#ffd166',
    danger: '#ff3864',
    safe: '#7cff6b',
    normal: ['#ff2e63', '#ff5d3a', '#ff9f1c'],
    homer: '#b14cff',
    orbiter: '#ff6bd6',
    dasher: '#f4f7ff',
    splitter: '#a6ff3c',
    spawner: '#ff1f3d',
    mimic: '#c9d2ff',
    boss: '#ff1f5a',
    power: { repair: '#3cffb4', warp: '#4d8bff', purge: '#ff3864', mult: '#c6ff00' },
  },
  // Okabe–Ito palette: distinguishable under the common forms of color-vision deficiency.
  colorblind: {
    bg: '#05050b',
    grid: 'rgba(86,180,233,0.06)',
    accent2: '#F0E442',
    warn: '#E69F00',
    shield: '#F0E442',
    danger: '#D55E00',
    safe: '#009E73',
    normal: ['#E69F00', '#F5B841'],
    homer: '#CC79A7',
    orbiter: '#56B4E9',
    dasher: '#FFFFFF',
    splitter: '#F0E442',
    spawner: '#D55E00',
    mimic: '#BBBBBB',
    boss: '#D55E00',
    power: { repair: '#009E73', warp: '#0072B2', purge: '#D55E00', mult: '#F0E442' },
  },
};

/* ---------------------------------------------------------------- helpers */

// Small, fast, seedable PRNG (mulberry32) so the daily challenge is the same for everyone.
GE.makeRng = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

GE.hashString = (str) => {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
};

// Treat left/right modifier keys as one key, so "Shift" means either Shift.
GE.normKey = (code) => (/^(Shift|Control|Alt|Meta)/.test(code) ? code.replace(/(Left|Right)$/, '') : code);
GE.keyLabel = (code) => {
  const names = { Space: 'Space', Shift: 'Shift', Control: 'Ctrl', Alt: 'Alt', Meta: 'Cmd', Enter: 'Enter', Tab: 'Tab', Backquote: '`', Slash: '/', Period: '.', Comma: ',', Semicolon: ';' };
  if (names[code]) return names[code];
  return code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num ').replace(/^Arrow/, '');
};

/* ------------------------------------------------------------ persistence */

GE.store = {
  load(key, fallback) {
    try {
      const v = JSON.parse(localStorage.getItem(key));
      return v == null ? fallback : v;
    } catch (e) {
      return fallback;
    }
  },
  save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage unavailable */ }
  },
};

GE.defaultData = () => ({
  highScores: [],
  gamesPlayed: 0,
  corruption: 0,
  tutorialDone: false,
  achievements: {},
  skin: 'patch',
  daily: { date: '', best: 0, played: 0 },
});
GE.data = Object.assign(GE.defaultData(), GE.store.load('glitchEscape.data', {}));
GE.saveData = () => GE.store.save('glitchEscape.data', GE.data);

const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
GE.defaultKeys = () => ({ shield: 'Space', dash: 'Shift', bomb: 'KeyE' });
GE.settings = Object.assign({
  reducedMotion: !!prefersReducedMotion,
  crt: !prefersReducedMotion,
  highContrast: false,
  palette: 'neon',
  gameSpeed: 1,
  volume: 0.5,
  adaptive: true,
  allowBlackout: true,
  autoDash: false,
  difficulty: 'Easy', // new players start on Easy; the menu remembers their last choice after that
  mods: [],
  touchMove: 'joystick', // 'joystick' (stays in the corner, wide touch area), 'floating' (appears under your thumb) or 'follow'
  swapSides: false, // false: joystick left, buttons right
  bigButtons: false,
  uiSize: 'standard', // touch screens: 'standard', 'large' or 'xl'
  vibration: true,
}, GE.store.load('glitchEscape.settings', {}));
GE.settings.keys = Object.assign(GE.defaultKeys(), GE.settings.keys || {});
if (!['joystick', 'floating', 'follow'].includes(GE.settings.touchMove)) GE.settings.touchMove = 'joystick';
GE.saveSettings = () => GE.store.save('glitchEscape.settings', GE.settings);

// Touch devices (phones, tablets) get on-screen controls and touch wording instead of key names.
// It switches on as soon as someone touches the screen, and off again if they press a game key,
// so an iPad with a keyboard attached still shows the right hints.
const mq = (q) => !!(window.matchMedia && window.matchMedia(q).matches);
GE.touchUI = mq('(pointer: coarse)') || (navigator.maxTouchPoints > 0 && !mq('(any-pointer: fine)'));
GE.onTouchUIChange = [];
GE.setTouchUI = (on) => {
  if (GE.touchUI === on) return;
  GE.touchUI = on;
  document.body.classList.toggle('touch', on);
  GE.onTouchUIChange.forEach((fn) => fn(on));
};
GE.canVibrate = typeof navigator.vibrate === 'function';
GE.vibrate = (pattern) => {
  if (GE.canVibrate && GE.settings.vibration && GE.touchUI) { try { navigator.vibrate(pattern); } catch (e) { /* ignored */ } }
};

GE.palette = () => GE.PALETTES[GE.settings.palette] || GE.PALETTES.neon;
