/* Glitch Escape: simulation, input and canvas rendering. */
(function (GE) {
  'use strict';

  const { CFG } = GE;
  let W = GE.W, H = GE.H; // the field can change shape on touch screens, see fitField()
  let FS = 1; // field scale: below 1 on phones, where the field is zoomed in (see fitField)
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const TAU = Math.PI * 2;
  let k = 1; // backing-store pixels per logical pixel
  // Touch joystick size, in field units. Phones show the field much smaller, so the stick is
  // drawn larger there to stay a comfortable size under the thumb.
  const phoneMQ = window.matchMedia('(max-height: 540px)');
  const joyScale = () => (phoneMQ.matches ? 0.95 : 1);
  let JOY_R = 85;
  const JOY_DEAD = 8;
  const JOY_REACH = 2.6; // the corner joystick reacts to touches up to this many radii from its centre
  // Where the joystick rests: bottom left by default (like most mobile games and controllers),
  // bottom right when the sides are swapped.
  // On phones the field runs under the notch and rounded corners, so the stick is pushed in by the
  // screen's safe area on that side (measured in CSS pixels, converted to field units).
  const insetProbe = document.createElement('div');
  insetProbe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  document.body.appendChild(insetProbe);

  // Phones are wider than 16:9 and iPads are taller. On touch screens held sideways, the playing
  // field takes the shape of the space the game really has, so there are no black bars. The short
  // side is 720 (wide screens) or the long side 1280 (tall screens).
  // Phones also zoom in: their field is only 560 tall, so Byte, glitches and hazards are drawn
  // about 30% bigger. To keep the game playing the same, speeds shrink with the field (FS) and the
  // number of glitches follows the field's area. Only done between runs, never during one.
  function fitField(force) {
    JOY_R = 85 * joyScale();
    if (!GE.fieldCanWiden) return;
    if (!force && (S.mode === 'playing' || S.mode === 'paused' || S.mode === 'tutorial')) return;
    if (window.innerWidth <= window.innerHeight) return; // upright: keep the last landscape shape
    const h = window.innerHeight; // held sideways the stage runs under the home bar too
    const aspect = Math.min(2.4, Math.max(4 / 3, window.innerWidth / Math.max(1, h)));
    const base = phoneMQ.matches ? 560 : 720;
    const w = aspect >= 16 / 9 ? Math.round(base * aspect) : 1280;
    const fh = aspect >= 16 / 9 ? base : Math.round(1280 / aspect);
    FS = base / 720;
    if (w === W && fh === H) return;
    W = w; H = fh; GE.W = w; GE.H = fh; GE.ASPECT = aspect;
    vignette = null;
    document.documentElement.style.setProperty('--aspect', String(aspect));
    resize();
  }
  window.addEventListener('resize', () => fitField(false));
  function safeInset(side) {
    const prop = { left: 'paddingLeft', right: 'paddingRight', bottom: 'paddingBottom' }[side];
    const px = parseFloat(getComputedStyle(insetProbe)[prop]) || 0;
    const w = canvas.getBoundingClientRect().width;
    return w ? (px * W) / w : 0;
  }
  const joyBase = () => (GE.settings.swapSides
    ? { x: W - joyEdge() - safeInset('right') * 0.6, y: H - 115 * joyScale() - safeInset('bottom') }
    : { x: joyEdge() + safeInset('left') * 0.6, y: H - 115 * joyScale() - safeInset('bottom') });
  // Distance from the screen edge to the stick's centre: close to the edge on phones, where thumbs
  // rest near the side, and a little further in on tablets.
  function joyEdge() { return phoneMQ.matches ? JOY_R + 18 : 120; }
  const joySide = () => (GE.settings.swapSides ? 'right' : 'left');
  const onJoySide = (x) => (GE.settings.swapSides ? x > W / 2 : x < W / 2);

  // Gameplay randomness goes through rng() so the daily challenge can be seeded.
  // Purely cosmetic randomness (particles, flicker) uses Math.random via frand().
  let rng = Math.random;
  const rand = (a, b) => a + rng() * (b - a);
  const frand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  const hash = (n) => { const s = Math.sin(n * 12.9898) * 43758.5453; return s - Math.floor(s); };

  function resize() {
    const r = canvas.getBoundingClientRect();
    if (!r.width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    k = (r.width / W) * dpr;
    canvas.width = Math.round(W * k);
    canvas.height = Math.round(H * k);
  }
  if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas);
  else window.addEventListener('resize', resize);
  resize();

  /* ------------------------------------------------------------------ state */

  const S = {};
  GE.state = S;
  const keys = new Set();
  let waveId = 0;

  function freshState(mode, opts) {
    opts = opts || {};
    const daily = mode === 'playing' && !!opts.daily;
    const dcfg = daily ? GE.meta.daily() : null;
    const mods = mode === 'playing' ? (daily ? dcfg.mods.slice() : GE.settings.mods.slice()) : [];
    rng = daily ? GE.makeRng(dcfg.seed) : Math.random;
    const maxHp = mods.includes('glass') ? 1 : CFG.MAX_HP;
    Object.assign(S, {
      mode,
      prevMode: null,
      daily,
      dailyKey: dcfg ? dcfg.key : null,
      diff: daily ? dcfg.difficulty : GE.settings.difficulty,
      mods,
      modBonus: GE.meta.modBonus(mods),
      corr: mode === 'playing' && !daily ? GE.data.corruption : 0,
      t: 0,
      score: 0,
      hp: maxHp,
      maxHp,
      player: {
        x: W / 2, y: H / 2, vx: 0, vy: 0, pvx: 0, pvy: 0,
        look: { x: 0, y: 0 }, lean: 0, thrust: 0, trail: [],
        ant: { x: 0, y: 0, vx: 0, vy: 0 },
      },
      glitches: [], newGlitches: [], powerup: null, shards: [], hazards: [],
      waves: [], particles: [], texts: [], ghosts: [],
      shieldT: 0, shieldCd: 0, shieldCdMax: CFG.SHIELD_COOLDOWN, parryUsed: false,
      dashT: 0, dashCd: 0, dashCdMax: CFG.DASH_COOLDOWN, dashIframe: 0,
      bombShards: 0, bombPulse: 0,
      invuln: 0, readyPulse: 0, slowmo: 0,
      denied: { shield: 0, dash: 0, bomb: 0 },
      effects: { warp: 0, mult: 0 },
      combo: 0, comboT: 0,
      shake: 0, flash: 0, whiteFlash: 0, sliceT: 0,
      spawnTimer: 0, powerTimer: CFG.POWERUP_EVERY * 0.6, powerBag: [], bossPowerFlip: false,
      lastSec: -1, touch: null, gridT: 0,
      phase: 0, schedule: [], event: null, boss: null, bossDefeated: false,
      portal: null, escapeT: 0, escapeBonus: 0,
      expr: { name: 'neutral', t: 0 }, blinkT: 2, blink: 0,
      stats: {
        destroyed: 0, nearMisses: 0, bestCombo: 0, hits: 0, shields: 0, parries: 0,
        dashes: 0, shards: 0, bombs: 0, powerups: 0, powerupsSpawned: 0, gaps: 0, hitsBy: {},
      },
      timeline: [],
      log: { hits: [], powers: [], events: [] },
      assist: { level: 0, lastChange: 0, eased: 0, raised: 0 },
      tut: null,
      result: null,
      newAch: [],
    });
    if (mode === 'playing') S.schedule = buildSchedule();
  }
  freshState('menu');

  const isActive = () => S.mode === 'playing' || S.mode === 'tutorial';
  const mult = () => (S.effects.mult > 0 ? 2 : 1);
  const pts = (n) => Math.round(n * mult() * S.modBonus);
  const diffCfg = () => GE.DIFFICULTIES[S.diff] || GE.DIFFICULTIES.Medium;
  const corrLevel = () => (S.mode === 'menu' ? GE.data.corruption : S.corr);
  const canBeHit = () => S.invuln <= 0 && S.dashIframe <= 0 && S.shieldT <= 0;
  const setExpr = (name, t) => { S.expr = { name, t }; };

  function speedMul() {
    let m;
    if (S.mode === 'menu') m = 0.7;
    else if (S.mode === 'tutorial') m = 0.75;
    else {
      m = diffCfg().speed * (1 + 0.05 * S.corr) * (1 - 0.12 * S.assist.level);
      if (S.mods.includes('overclock')) m *= 1.25;
    }
    if (S.effects.warp > 0) m *= CFG.WARP_FACTOR;
    return m * FS;
  }
  const hazardMul = () => (S.effects.warp > 0 ? CFG.WARP_FACTOR : 1) * FS;
  // Glitch count scales with the field's area compared with a 1280x720 computer screen,
  // so a zoomed-in phone field isn't more crowded and a taller iPad field isn't emptier.
  const densityMul = () => Math.min(1.2, Math.max(0.65, (W * H) / (1280 * 720)));

  function targetCount() {
    let n = Math.round((diffCfg().count + S.corr + Math.floor(S.t / diffCfg().ramp)) * densityMul());
    if (S.mods.includes('swarm')) n += 4;
    n -= S.assist.level * 2;
    if (S.event && S.event.stage === 'active') n -= 2; // fairness: fewer enemies while a hazard is live
    if (S.boss) n -= 3;
    if (S.portal) n += 3;
    return Math.max(3, n);
  }

  /* --------------------------------------------------------------- entities */

  function makeGlitch(type, x, y, spawnT) {
    if (spawnT == null) spawnT = 0.9;
    const g = {
      type, x, y, vx: 0, vy: 0,
      spawnT, spawnMax: Math.max(0.01, spawnT),
      hp: 1, maxHp: 1, r: 12, small: false,
      state: 'idle', stateT: rand(0.1, 0.8), aimMax: 0.75,
      tx: 0, ty: 0, cool: rand(0.6, 1.6),
      hitCd: 0, inNear: false, touched: false, dead: false, wave: -1,
      seed: rng() * 1000, colorIdx: (rng() * 5) | 0,
      angle: rand(0, TAU), glitchFlash: 0, spawnTimer: 0,
    };
    switch (type) {
      case 'normal': g.r = rand(8, 15); break;
      case 'homer': g.r = 13; g.steer = rand(1.2, 2.2); break;
      case 'orbiter':
        g.r = 11;
        g.orbR = rand(70, 120);
        g.ax = clamp(x, g.orbR + 20, W - g.orbR - 20);
        g.ay = clamp(y, g.orbR + 20, H - g.orbR - 20);
        g.orbA = rand(0, TAU);
        g.orbW = rand(1.1, 1.7) * (rng() < 0.5 ? -1 : 1);
        g.x = g.ax + Math.cos(g.orbA) * g.orbR;
        g.y = g.ay + Math.sin(g.orbA) * g.orbR;
        break;
      case 'splitter': g.r = 15; break;
      case 'spawner': g.r = 22; g.hp = g.maxHp = 5; g.spawnTimer = 4; break;
      case 'mimic': g.r = 13; break;
      case 'boss': g.r = 38; g.hp = g.maxHp = diffCfg().bossHp; g.fireT = 3.5; g.charging = false; break;
    }
    return g;
  }

  function spawnPos(minD) {
    const p = S.player;
    for (let i = 0; i < 40; i++) {
      const x = rand(40, W - 40), y = rand(60, H - 60);
      if (dist(x, y, p.x, p.y) > minD) return [x, y];
    }
    return [rand(40, W - 40), rand(60, H - 60)];
  }

  // On touch screens, keep power-ups out from under the joystick and the action buttons,
  // where a thumb would hide them. This moves the spot without using rng(), so the seeded
  // daily challenge plays out the same on a phone as on a computer.
  function touchKeepouts() {
    if (!GE.touchUI) return [];
    const zones = [], b = joyBase();
    zones.push({ x: b.x, y: b.y, r: JOY_R + 70 });
    const tc = document.getElementById('touch-controls');
    if (tc && !tc.hidden) {
      const cr = canvas.getBoundingClientRect(), r = tc.getBoundingClientRect();
      if (cr.width && r.width) {
        const sx = W / cr.width, sy = H / cr.height;
        const x0 = (r.left - cr.left) * sx, y0 = (r.top - cr.top) * sy;
        const x1 = (r.right - cr.left) * sx, y1 = (r.bottom - cr.top) * sy;
        zones.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, r: Math.hypot(x1 - x0, y1 - y0) / 2 + 50 });
      }
    }
    return zones;
  }
  function clearOfTouchControls(x, y) {
    for (const z of touchKeepouts()) {
      const d = dist(x, y, z.x, z.y);
      if (d >= z.r) continue;
      // Slide the spot away from the control, toward the middle of the field, until it is clear.
      let dx = W / 2 - z.x, dy = H / 2 - z.y;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len; dy /= len;
      x = clamp(z.x + dx * z.r, 40, W - 40);
      y = clamp(z.y + dy * z.r, 60, H - 60);
    }
    return [x, y];
  }

  function chooseType() {
    const roster = diffCfg().roster.filter((t) => {
      if (t === 'spawner') return S.t > 15 && S.glitches.filter((g) => g.type === 'spawner').length < 2;
      if (t === 'mimic') return S.glitches.filter((g) => g.type === 'mimic').length < 2;
      return true;
    });
    // Variety: half the time, bring in a roster type that isn't on screen yet, so each difficulty shows its whole cast.
    const present = new Set(S.glitches.concat(S.newGlitches).map((g) => g.type));
    const missing = roster.filter((t) => !present.has(t));
    if (missing.length && rng() < 0.5) return missing[(rng() * missing.length) | 0];
    let total = 0;
    for (const t of roster) total += GE.SPAWN_WEIGHTS[t];
    let r = rng() * total;
    for (const t of roster) { r -= GE.SPAWN_WEIGHTS[t]; if (r <= 0) return t; }
    return 'normal';
  }

  function glitchColor(g, pal) {
    switch (g.type) {
      case 'normal': return pal.normal[g.colorIdx % pal.normal.length];
      case 'dasher': return g.state === 'aim' || g.state === 'dash' ? pal.warn : g.state === 'rest' ? '#6b7186' : pal.dasher;
      default: return pal[g.type] || pal.danger;
    }
  }

  // Power-ups come from a shuffled bag, so every type shows up once before any repeats
  // (no more runs without a single Purge). During the Kernel fight, Purge comes up every other time,
  // since its shockwave and the data bomb are the strongest ways to hurt the Kernel.
  function nextPowerupType() {
    if (S.boss) {
      S.bossPowerFlip = !S.bossPowerFlip;
      if (S.bossPowerFlip) return 'purge';
    }
    if (!S.powerBag.length) {
      const bag = ['purge', 'warp', 'mult', 'repair'];
      for (let i = bag.length - 1; i > 0; i--) { const j = (rng() * (i + 1)) | 0; [bag[i], bag[j]] = [bag[j], bag[i]]; }
      S.powerBag = bag;
    }
    // When Byte is hurt, a Repair still in the bag comes out first.
    if (S.hp < S.maxHp && S.powerBag.includes('repair')) { S.powerBag.splice(S.powerBag.indexOf('repair'), 1); return 'repair'; }
    return S.powerBag.shift();
  }

  function spawnPowerup(type, permanent) {
    if (!type) type = nextPowerupType();
    const [x, y] = clearOfTouchControls(...spawnPos(160));
    const life = permanent ? 9999 : CFG.POWERUP_LIFE;
    S.powerup = { type, x, y, life, max: life, t: 0 };
    if (S.mode === 'playing') S.stats.powerupsSpawned++;
  }

  function dropShards(x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), s = rand(60, 160);
      S.shards.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 12, spin: rand(0, TAU) });
    }
  }

  /* -------------------------------------------------------------- particles */

  function burst(x, y, color, n, speed, life, size) {
    speed = speed || 220; life = life || 0.6; size = size || 3;
    if (GE.settings.reducedMotion) n = Math.ceil(n / 3);
    for (let i = 0; i < n && S.particles.length < 800; i++) {
      const a = frand(0, TAU), s = frand(0.2, 1) * speed;
      S.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: frand(0.5, 1) * life, max: life, color, size: frand(1.5, size) });
    }
  }

  function floatText(x, y, text, color, size) {
    S.texts.push({ x: clamp(x, 140, W - 140), y: clamp(y, 40, H - 20), text, color, size: size || 18, life: 1.2, max: 1.2 });
  }

  const shake = (a) => { S.shake = Math.max(S.shake, a); };

  function updateParticles(dt) {
    for (const p of S.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96; p.vy *= 0.96;
    }
    S.particles = S.particles.filter((p) => p.life > 0);
    for (const t of S.texts) { t.life -= dt; t.y -= 38 * dt; }
    S.texts = S.texts.filter((t) => t.life > 0);
    for (const g of S.ghosts) g.life -= dt;
    S.ghosts = S.ghosts.filter((g) => g.life > 0);
  }

  function unlockAch(id) {
    if (S.mode !== 'playing') return;
    if (GE.meta.unlock(id)) {
      S.newAch.push(id);
      GE.sfx.achievement();
      GE.ui.achievement(id);
    }
  }

  /* ----------------------------------------------------------------- player */

  function inputVector() {
    const p = S.player;
    let ix = 0, iy = 0;
    if (keys.has('up')) iy -= 1;
    if (keys.has('down')) iy += 1;
    if (keys.has('left')) ix -= 1;
    if (keys.has('right')) ix += 1;
    if (S.touch && S.touch.joy) {
      // Virtual joystick: steer by how far the thumb has slid from where it landed,
      // so the thumb never has to cover Byte.
      const dx = S.touch.x - S.touch.ox, dy = S.touch.y - S.touch.oy, d = Math.hypot(dx, dy);
      if (d > JOY_DEAD) { const f = Math.min(1, (d - JOY_DEAD) / (JOY_R - JOY_DEAD)); ix = (dx / d) * f; iy = (dy / d) * f; }
    } else if (S.touch) {
      const dx = S.touch.x - p.x, dy = S.touch.y - p.y, d = Math.hypot(dx, dy);
      if (d > 6) { const f = Math.min(1, d / 90); ix = (dx / d) * f; iy = (dy / d) * f; }
    }
    const len = Math.hypot(ix, iy);
    if (len > 1) { ix /= len; iy /= len; }
    return { x: ix, y: iy };
  }

  function updatePlayer(dt) {
    const p = S.player;
    p.pvx = p.vx; p.pvy = p.vy;

    if (S.dashT > 0) {
      S.dashT -= dt;
      S.ghosts.push({ x: p.x, y: p.y, life: 0.25, lean: p.lean });
    } else {
      const inp = inputVector();
      p.vx += inp.x * CFG.PLAYER_ACCEL * FS * dt;
      p.vy += inp.y * CFG.PLAYER_ACCEL * FS * dt;
      const fr = Math.exp(-CFG.PLAYER_FRICTION * dt);
      p.vx *= fr; p.vy *= fr;
    }

    const ox = p.x, oy = p.y, m = CFG.PLAYER_R + 6;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.x < m) { p.x = m; p.vx = 0; }
    if (p.x > W - m) { p.x = W - m; p.vx = 0; }
    if (p.y < m + 10) { p.y = m + 10; p.vy = 0; }
    if (p.y > H - m) { p.y = H - m; p.vy = 0; }

    const sp = Math.hypot(p.vx, p.vy);
    if (sp > 30) {
      const f = Math.min(1, 10 * dt);
      p.look.x += (p.vx / sp - p.look.x) * f;
      p.look.y += (p.vy / sp - p.look.y) * f;
    }
    p.lean = clamp(p.vx / 360, -1, 1) * 0.3;
    p.thrust = clamp(sp / 330, 0, 1);

    // Springy halo: it lags behind changes in velocity.
    const ant = p.ant, ax = p.vx - p.pvx, ay = p.vy - p.pvy;
    ant.vx += (-ant.x * 170 - ant.vx * 11) * dt - ax * 0.05;
    ant.vy += (-ant.y * 170 - ant.vy * 11) * dt - ay * 0.03;
    ant.x = clamp(ant.x + ant.vx * dt, -9, 9);
    ant.y = clamp(ant.y + ant.vy * dt, -5, 5);

    if (S.tut) S.tut.moved += Math.hypot(p.x - ox, p.y - oy);
    p.trail.push({ x: p.x, y: p.y });
    if (p.trail.length > 14) p.trail.shift();
  }

  function activateShield() {
    if (!isActive()) return;
    if (S.shieldT > 0 || S.shieldCd > 0) { S.denied.shield = 0.35; GE.sfx.denied(); return; }
    S.shieldT = CFG.SHIELD_DURATION;
    S.shieldCdMax = S.mode === 'tutorial' ? 3 : CFG.SHIELD_COOLDOWN;
    S.shieldCd = S.shieldCdMax;
    S.parryUsed = false;
    if (S.mode === 'playing') S.stats.shields++;
    if (S.tut) S.tut.flags.shield = true;
    GE.sfx.shield();
    burst(S.player.x, S.player.y, GE.palette().shield, 14, 160);
  }

  function doDash(dir) {
    if (!isActive()) return false;
    if (S.dashCd > 0) { if (!dir) { S.denied.dash = 0.3; GE.sfx.denied(); } return false; }
    const p = S.player;
    let d = dir || inputVector();
    if (!d.x && !d.y) d = Math.hypot(p.look.x, p.look.y) > 0.2 ? p.look : { x: 0, y: -1 };
    const l = Math.hypot(d.x, d.y) || 1;
    p.vx = (d.x / l) * CFG.DASH_SPEED * FS;
    p.vy = (d.y / l) * CFG.DASH_SPEED * FS;
    p.look = { x: d.x / l, y: d.y / l };
    S.dashT = CFG.DASH_TIME;
    S.dashIframe = CFG.DASH_IFRAMES;
    S.dashCdMax = S.mode === 'tutorial' ? 0.5 : CFG.DASH_COOLDOWN;
    S.dashCd = S.dashCdMax;
    if (S.mode === 'playing') S.stats.dashes++;
    if (S.tut) S.tut.flags.dashes++;
    GE.sfx.dash();
    burst(p.x, p.y, GE.skinColor(GE.meta.skin(), S.gridT), 10, 140);
    return true;
  }

  function detonateBomb() {
    if (!isActive()) return;
    if (S.bombShards < CFG.SHARDS_FOR_BOMB) { S.denied.bomb = 0.35; GE.sfx.denied(); return; }
    S.bombShards = 0;
    S.waves.push({ id: ++waveId, x: S.player.x, y: S.player.y, r: 0, speed: 1700, max: 1500, bomb: true });
    S.hazards.forEach((h) => burst(h.x, h.y, GE.palette().danger, 4, 100));
    S.hazards = [];
    S.whiteFlash = 0.8;
    shake(1);
    GE.sfx.bomb();
    GE.vibrate(140);
    if (S.mode === 'playing') S.stats.bombs++;
    unlockAch('bomb');
    floatText(S.player.x, S.player.y - 40, 'DATA BOMB', '#ffffff', 26);
    GE.announce('Data bomb detonated.');
  }

  // Assist option for players with limited motor control: dodges automatically once per dash cooldown.
  function autoDash() {
    if (S.dashCd > 0 || !canBeHit()) return;
    const p = S.player, R = CFG.PLAYER_R;
    const threats = S.glitches.filter((g) => !g.dead && g.spawnT <= 0).concat(S.hazards);
    for (const g of threats) {
      const dx = p.x - g.x, dy = p.y - g.y, d = Math.hypot(dx, dy) || 1;
      if (d > g.r + R + 22) continue;
      const closing = ((g.vx || 0) - p.vx) * dx + ((g.vy || 0) - p.vy) * dy;
      if (closing > 0 || d < g.r + R + 6) { doDash({ x: dx / d, y: dy / d }); return; }
    }
  }

  /* ---------------------------------------------------------------- glitches */

  function wander(g, dt, speed) {
    g.stateT -= dt;
    if (g.stateT <= 0) {
      const a = rand(0, TAU), s = rand(0.5, 1) * speed;
      g.vx = Math.cos(a) * s;
      g.vy = Math.sin(a) * s;
      g.stateT = rand(0.4, 1.2);
    }
  }

  function updateGlitch(g, dt, sm) {
    if (g.spawnT > 0) { g.spawnT -= dt; return; }
    g.hitCd = Math.max(0, g.hitCd - dt);
    g.glitchFlash = Math.max(0, g.glitchFlash - dt);
    const p = S.player;

    switch (g.type) {
      case 'normal':
        wander(g, dt, 95 * sm);
        if (rng() < dt * 1.1) { g.x += rand(-12, 12); g.y += rand(-12, 12); g.glitchFlash = 0.12; }
        break;

      case 'splitter':
        wander(g, dt, (g.small ? 125 : 80) * sm);
        break;

      case 'homer': {
        const dx = p.x - g.x, dy = p.y - g.y, d = Math.hypot(dx, dy) || 1, s = 95 * sm;
        const f = Math.min(1, g.steer * dt);
        g.vx += ((dx / d) * s - g.vx) * f;
        g.vy += ((dy / d) * s - g.vy) * f;
        g.angle = Math.atan2(g.vy, g.vx);
        break;
      }

      case 'orbiter': {
        g.orbA += g.orbW * sm * dt;
        const nx = g.ax + Math.cos(g.orbA) * g.orbR, ny = g.ay + Math.sin(g.orbA) * g.orbR;
        g.vx = (nx - g.x) / Math.max(dt, 1e-4);
        g.vy = (ny - g.y) / Math.max(dt, 1e-4);
        g.x = nx; g.y = ny;
        g.angle += dt * 3;
        return; // position is set directly; skip generic integration
      }

      case 'mimic': {
        // Moves toward the point that mirrors you across the centre of the screen.
        const tx = W - p.x, ty = H - p.y, dx = tx - g.x, dy = ty - g.y, d = Math.hypot(dx, dy) || 1;
        const s = Math.min(240 * sm, d * 3);
        g.vx += ((dx / d) * s - g.vx) * Math.min(1, 4 * dt);
        g.vy += ((dy / d) * s - g.vy) * Math.min(1, 4 * dt);
        break;
      }

      case 'dasher': {
        g.stateT -= dt;
        if (g.state === 'idle') {
          wander(g, dt, 40 * sm);
          g.cool -= dt;
          g.angle = Math.atan2(p.y - g.y, p.x - g.x);
          const range = S.mode === 'tutorial' ? 4000 : 300;
          if (g.cool <= 0 && S.mode !== 'menu' && dist(g.x, g.y, p.x, p.y) < range) {
            g.state = 'aim';
            g.aimMax = 0.75 / Math.min(1, sm); // the warning never gets shorter than 0.75 s
            g.stateT = g.aimMax;
            g.tx = p.x; g.ty = p.y;
            g.angle = Math.atan2(g.ty - g.y, g.tx - g.x);
          }
        } else if (g.state === 'aim') {
          g.vx *= 0.8; g.vy *= 0.8;
          if (g.stateT <= 0) {
            const dx = g.tx - g.x, dy = g.ty - g.y, d = Math.hypot(dx, dy) || 1;
            const s = 900 * Math.sqrt(sm);
            g.vx = (dx / d) * s; g.vy = (dy / d) * s;
            g.state = 'dash';
            g.stateT = Math.min(0.6, (d + 120) / s);
          }
        } else if (g.state === 'dash') {
          if (Math.random() < 0.8) S.particles.push({ x: g.x, y: g.y, vx: frand(-20, 20), vy: frand(-20, 20), life: 0.3, max: 0.3, color: GE.palette().warn, size: 3 });
          if (g.stateT <= 0) endDash(g);
        } else if (g.state === 'rest') {
          const f = Math.exp(-6 * dt);
          g.vx *= f; g.vy *= f;
          if (g.stateT <= 0) { g.state = 'idle'; g.cool = rand(0.8, 1.8); g.stateT = 0; }
        }
        break;
      }

      case 'spawner':
        wander(g, dt, 30 * sm);
        if (S.mode === 'playing') {
          g.spawnTimer -= dt;
          if (g.spawnTimer <= 0) {
            g.spawnTimer = S.diff === 'Hard' ? 3.5 : 5;
            if (S.glitches.length + S.newGlitches.length < targetCount() + 6) {
              S.newGlitches.push(makeGlitch('normal', g.x + rand(-10, 10), g.y + rand(-10, 10), 0.6));
              burst(g.x, g.y, GE.palette().spawner, 10, 140);
            }
          }
        }
        break;

      case 'boss': {
        const dx = p.x - g.x, dy = p.y - g.y, d = Math.hypot(dx, dy) || 1, s = 48 * sm;
        g.vx += ((dx / d) * s - g.vx) * Math.min(1, 0.8 * dt);
        g.vy += ((dy / d) * s - g.vy) * Math.min(1, 0.8 * dt);
        g.angle += dt * 0.6;
        g.fireT -= dt;
        if (g.fireT <= 0.8) g.charging = true;
        if (g.fireT <= 0) {
          g.fireT = 3.6;
          g.charging = false;
          const n = 10, off = rand(0, TAU);
          for (let i = 0; i < n; i++) {
            const a = off + (i / n) * TAU;
            S.hazards.push({ x: g.x + Math.cos(a) * g.r, y: g.y + Math.sin(a) * g.r, vx: Math.cos(a) * 170, vy: Math.sin(a) * 170, r: 7, kind: 'kernelshot' });
          }
          GE.sfx.bossFire();
        }
        break;
      }
    }

    g.x += g.vx * dt;
    g.y += g.vy * dt;
    let hitWall = false;
    if (g.x < g.r) { g.x = g.r; g.vx = Math.abs(g.vx); hitWall = true; }
    if (g.x > W - g.r) { g.x = W - g.r; g.vx = -Math.abs(g.vx); hitWall = true; }
    if (g.y < g.r) { g.y = g.r; g.vy = Math.abs(g.vy); hitWall = true; }
    if (g.y > H - g.r) { g.y = H - g.r; g.vy = -Math.abs(g.vy); hitWall = true; }
    if (hitWall && g.state === 'dash') endDash(g);
  }

  function endDash(g) {
    g.state = 'rest';
    g.stateT = 1.3;
    if (S.tut) S.tut.flags.dodges++;
  }

  function splitOff(g, n) {
    for (let i = 0; i < n; i++) {
      const c = makeGlitch('splitter', g.x, g.y, 0);
      c.small = true;
      c.r = 8;
      const a = rand(0, TAU);
      c.vx = Math.cos(a) * 260;
      c.vy = Math.sin(a) * 260;
      c.stateT = 0.6;
      c.hitCd = 0.35;
      S.newGlitches.push(c);
    }
  }

  function killGlitch(g) {
    if (g.dead) return;
    g.dead = true;
    const pal = GE.palette(), col = glitchColor(g, pal);
    if (g.type === 'boss') {
      burst(g.x, g.y, col, 70, 480, 1.2, 5);
      burst(g.x, g.y, '#ffffff', 40, 300, 0.9, 3);
      S.boss = null;
      S.bossDefeated = true;
      shake(1.3);
      S.whiteFlash = 0.7;
      if (!GE.settings.reducedMotion) S.slowmo = 0.5;
      GE.sfx.bomb();
      setExpr('happy', 1.6);
      if (S.mode === 'playing') {
        const p = pts(500);
        S.score += p;
        S.stats.destroyed++;
        floatText(g.x, g.y - 50, 'KERNEL DESTROYED +' + p, pal.accent2, 24);
        dropShards(g.x, g.y, 8);
      }
      unlockAch('kernel');
      GE.ui.banner('Kernel destroyed', 'Hold on until the exit portal opens.', 'good', 2.6);
      GE.announce('Kernel destroyed.');
      return;
    }
    burst(g.x, g.y, col, g.type === 'spawner' ? 40 : 16, g.type === 'spawner' ? 320 : 220);
    if (S.mode === 'playing') {
      const p = pts(g.type === 'spawner' ? 100 : g.small ? 5 : 10);
      S.score += p;
      S.stats.destroyed++;
      floatText(g.x, g.y - 16, '+' + p, pal.accent2, g.type === 'spawner' ? 20 : 14);
      dropShards(g.x, g.y, g.type === 'spawner' ? 4 : g.small ? 0 : 1);
    }
    GE.sfx.destroy();
  }

  function damageGlitch(g, n, byShield) {
    g.hp -= n;
    g.hitCd = g.type === 'boss' ? 0.7 : 0.3;
    const a = Math.atan2(g.y - S.player.y, g.x - S.player.x);
    if (g.type === 'boss') {
      g.vx += Math.cos(a) * 260; g.vy += Math.sin(a) * 260;
      burst(g.x, g.y, glitchColor(g, GE.palette()), 20, 260);
      shake(0.5);
      GE.sfx.destroy();
      if (g.hp <= 0) killGlitch(g);
      else if (byShield) splitOff(g, 2);
      return;
    }
    if (g.hp <= 0) {
      if (byShield && g.type === 'splitter' && !g.small) splitOff(g, 2);
      killGlitch(g);
      return;
    }
    burst(g.x, g.y, glitchColor(g, GE.palette()), 8, 160);
    g.x += Math.cos(a) * 36; g.y += Math.sin(a) * 36;
    GE.sfx.destroy();
  }

  /* ------------------------------------------------------------- collisions */

  const hitName = (type) => (GE.GLITCH_INFO[type] ? 'a ' + GE.GLITCH_INFO[type].name
    : type === 'firewall' ? 'the Firewall' : type === 'packet' ? 'a falling packet' : 'a Kernel shot');

  function hitPlayer(type, sx, sy, g) {
    const p = S.player, pal = GE.palette();
    const a = Math.atan2(p.y - sy, p.x - sx);
    p.vx += Math.cos(a) * 380;
    p.vy += Math.sin(a) * 380;
    if (g && g.type !== 'boss') {
      g.x -= Math.cos(a) * 30; g.y -= Math.sin(a) * 30;
      if (g.state === 'dash') endDash(g);
    }

    if (S.mode === 'tutorial') {
      S.invuln = 0.8;
      S.flash = 0.5;
      shake(0.3);
      GE.sfx.hit();
      setExpr('hurt', 0.8);
      floatText(p.x, p.y - 36, 'OUCH! (no damage in training)', pal.warn, 14);
      return;
    }

    S.hp--;
    S.invuln = CFG.INVULN;
    S.stats.hits++;
    S.stats.hitsBy[type] = (S.stats.hitsBy[type] || 0) + 1;
    S.log.hits.push({ t: S.t, type });
    S.combo = 0; S.comboT = 0;
    shake(1);
    S.flash = 1;
    S.sliceT = 0.35;
    setExpr('hurt', CFG.INVULN);
    GE.sfx.hit();
    GE.vibrate(S.hp <= 0 ? [80, 60, 160] : 70);
    burst(p.x, p.y, GE.skinColor(GE.meta.skin(), S.gridT), 26, 300);
    GE.announce(`Hit by ${hitName(type)}. Integrity ${Math.max(0, S.hp)} of ${S.maxHp}.`);
    if (S.hp <= 0) endRun(false);
  }

  function tryParry(g) {
    if (S.parryUsed || CFG.SHIELD_DURATION - S.shieldT > CFG.PARRY_WINDOW) return;
    S.parryUsed = true;
    S.shieldCd = Math.min(S.shieldCd, S.shieldT + 1); // near-instant recharge as the reward
    const pal = GE.palette();
    burst(S.player.x, S.player.y, pal.shield, 30, 320);
    if (!GE.settings.reducedMotion) S.slowmo = 0.22;
    setExpr('happy', 1);
    GE.sfx.parry();
    GE.vibrate([15, 40, 15]);
    if (S.mode === 'playing') {
      S.stats.parries++;
      const p = pts(50);
      S.score += p;
      floatText(S.player.x, S.player.y - 44, 'PERFECT PARRY +' + p, pal.shield, 18);
      if (S.stats.parries >= 5) unlockAch('parry');
    } else {
      floatText(S.player.x, S.player.y - 44, 'PERFECT PARRY', pal.shield, 18);
    }
  }

  function nearMiss(g) {
    S.combo = S.comboT > 0 ? S.combo + 1 : 1;
    S.comboT = 3.5;
    S.stats.nearMisses++;
    S.stats.bestCombo = Math.max(S.stats.bestCombo, S.combo);
    const p = pts(25 * Math.min(4, 1 + 0.5 * (S.combo - 1)));
    S.score += p;
    floatText(g.x, g.y - 22, (S.combo > 1 ? `CLOSE CALL x${S.combo} ` : 'CLOSE CALL ') + '+' + p, GE.palette().accent2, 14);
    GE.sfx.near();
    if (S.combo >= 5) unlockAch('combo');
  }

  function handleCollisions() {
    const p = S.player, shield = S.shieldT > 0, R = CFG.PLAYER_R, pal = GE.palette();

    for (const g of S.glitches) {
      if (g.dead || g.spawnT > 0) continue;
      const d = dist(p.x, p.y, g.x, g.y), rr = g.r + R;
      if (d < rr) {
        g.touched = true;
        if (shield) {
          if (g.hitCd <= 0) { tryParry(g); damageGlitch(g, 1, true); }
        } else if (canBeHit()) {
          hitPlayer(g.type, g.x, g.y, g);
          if (!isActive()) return;
        }
      } else if (d < rr + CFG.NEAR_MARGIN) {
        g.inNear = true;
      } else {
        // A close call counts only once the glitch has fully passed without touching you.
        if (g.inNear && !g.touched && !shield && S.invuln <= 0 && S.mode === 'playing' && g.type !== 'boss') nearMiss(g);
        g.inNear = false;
        g.touched = false;
      }
    }

    for (const h of S.hazards) {
      if (h.dead || dist(p.x, p.y, h.x, h.y) >= h.r + R) continue;
      if (shield) { h.dead = true; burst(h.x, h.y, pal.danger, 6, 120); }
      else if (canBeHit()) { h.dead = true; hitPlayer(h.kind, h.x, h.y); if (!isActive()) return; }
    }

    const e = S.event;
    if (e && e.type === 'firewall' && e.stage === 'active') {
      const w = e.wall;
      const along = w.vertical ? p.x : p.y, across = w.vertical ? p.y : p.x;
      if (Math.abs(along - w.pos) < 7 + R) {
        const inGap = across - R >= w.gapStart && across + R <= w.gapStart + w.gap;
        if (!inGap && canBeHit()) {
          hitPlayer('firewall', w.vertical ? w.pos : p.x, w.vertical ? p.y : w.pos);
          if (!isActive()) return;
        } else if (inGap && !w.threaded && S.mode === 'playing') {
          w.threaded = true;
          S.stats.gaps++;
          const bonus = pts(25);
          S.score += bonus;
          floatText(p.x, p.y - 30, 'THROUGH THE GAP +' + bonus, pal.safe, 15);
        }
      }
    }
  }

  function updateWaves(dt) {
    for (const w of S.waves) {
      w.r += w.speed * dt;
      for (const g of S.glitches) {
        if (g.dead || g.spawnT > 0 || g.wave === w.id) continue;
        if (dist(g.x, g.y, w.x, w.y) < w.r + g.r) {
          g.wave = w.id;
          if (g.type === 'boss' || g.type === 'spawner') damageGlitch(g, 2, false);
          else killGlitch(g);
        }
      }
    }
    S.waves = S.waves.filter((w) => w.r < w.max);
  }

  function updateHazards(dt) {
    const m = hazardMul();
    for (const h of S.hazards) {
      h.x += h.vx * dt * m;
      h.y += h.vy * dt * m;
      if (h.x < -30 || h.x > W + 30 || h.y < -40 || h.y > H + 30) h.dead = true;
    }
    S.hazards = S.hazards.filter((h) => !h.dead);
  }

  function collectShard() {
    S.stats.shards++;
    S.score += pts(5);
    GE.sfx.shard();
    if (S.bombShards >= CFG.SHARDS_FOR_BOMB) return;
    S.bombShards++;
    if (S.bombShards === CFG.SHARDS_FOR_BOMB) {
      S.bombPulse = 1.2;
      GE.sfx.bombReady();
      const bombKey = GE.touchUI ? 'TAP BOMB' : GE.keyLabel(GE.settings.keys.bomb);
      floatText(S.player.x, S.player.y - 40, `DATA BOMB READY [${bombKey}]`, '#ffffff', 16);
      GE.announce(GE.touchUI ? 'Data bomb ready. Tap the Bomb button to detonate.' : `Data bomb ready. Press ${GE.keyLabel(GE.settings.keys.bomb)} to detonate.`);
    }
  }

  function updateShards(dt) {
    const p = S.player, R = CFG.PLAYER_R;
    for (const s of S.shards) {
      s.life -= dt;
      s.spin += dt * 4;
      const dx = p.x - s.x, dy = p.y - s.y, d = Math.hypot(dx, dy) || 1;
      if (d < 210) { s.vx += (dx / d) * 1600 * dt; s.vy += (dy / d) * 1600 * dt; } // shards drift to Byte
      const f = Math.exp(-3 * dt);
      s.vx *= f; s.vy *= f;
      s.x = clamp(s.x + s.vx * dt, 8, W - 8);
      s.y = clamp(s.y + s.vy * dt, 8, H - 8);
      if (d < R + 10) { s.dead = true; collectShard(); }
    }
    S.shards = S.shards.filter((s) => !s.dead && s.life > 0);
  }

  function collectPowerup() {
    const pu = S.powerup;
    if (!pu) return;
    const pal = GE.palette(), info = GE.POWERUP_INFO[pu.type], col = pal.power[pu.type];
    S.powerup = null;
    burst(pu.x, pu.y, col, 30, 260);
    GE.sfx.power();
    setExpr('happy', 0.9);
    if (S.mode === 'playing') {
      S.stats.powerups++;
      S.log.powers.push({ t: S.t, type: pu.type });
    }
    let label = info.name.toUpperCase();
    switch (pu.type) {
      case 'repair':
        if (S.hp < S.maxHp) { S.hp++; label = 'REPAIR +1'; }
        else { S.shieldT = Math.max(S.shieldT, 1.5); label = 'REPAIR: FREE SHIELD'; }
        break;
      case 'warp': S.effects.warp = CFG.WARP_TIME; break;
      case 'purge':
        S.waves.push({ id: ++waveId, x: S.player.x, y: S.player.y, r: 0, speed: 1300, max: 520 });
        GE.sfx.purge();
        shake(0.6);
        break;
      case 'mult': S.effects.mult = CFG.MULT_TIME; break;
    }
    floatText(pu.x, pu.y - 26, label, col, 18);
    GE.announce(`Power-up: ${info.name}. ${info.desc}`);
    if (S.tut) S.tut.flags.power = true;
  }

  /* ---------------------------------------------------- phases and events */

  function buildSchedule() {
    let types = ['firewall', 'blackout', 'rain'];
    for (let i = types.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [types[i], types[j]] = [types[j], types[i]];
    }
    // Players can opt out of vision-limiting events; Dim Signal already limits vision.
    if (!GE.settings.allowBlackout || S.mods.includes('dim')) types = types.map((t) => (t === 'blackout' ? 'firewall' : t));
    return types.map((type, i) => ({ type, at: 34 + i * 10, started: false }));
  }

  function startEvent(type) {
    const info = GE.EVENT_INFO[type];
    const e = { type, stage: 'warn', t: 0, done: false };
    if (type === 'firewall') {
      const vertical = rng() < 0.6, dir = rng() < 0.5 ? 1 : -1, len = vertical ? H : W, gap = diffCfg().gap;
      e.wall = { vertical, dir, pos: dir > 0 ? -20 : (vertical ? W : H) + 20, gapStart: rand(50, len - 50 - gap), gap, speed: 240, threaded: false };
    }
    if (type === 'rain') {
      e.spawn = 0;
      e.marks = Array.from({ length: 14 }, () => rand(30, W - 30));
    }
    S.event = e;
    S.log.events.push({ t: S.t, type });
    GE.ui.banner(`${info.name} incoming`, info.hint, 'warn', CFG.EVENT_WARN);
    GE.sfx.warning();
    GE.announce(`Warning: ${info.name} in 2 seconds. ${info.hint}`);
  }

  function updateEvents(dt) {
    for (const ev of S.schedule) {
      if (!ev.started && !S.event && S.t >= ev.at - CFG.EVENT_WARN) { ev.started = true; startEvent(ev.type); }
    }
    const e = S.event;
    if (!e) return;
    e.t += dt;
    if (e.stage === 'warn') {
      if (e.t >= CFG.EVENT_WARN) { e.stage = 'active'; e.t = 0; e.dur = e.type === 'blackout' ? 7 : 6; }
      return;
    }
    if (e.type === 'firewall') {
      const w = e.wall;
      w.pos += w.dir * w.speed * hazardMul() * dt;
      const end = (w.vertical ? W : H) + 30;
      if ((w.dir > 0 && w.pos > end) || (w.dir < 0 && w.pos < -30)) e.done = true;
    } else if (e.type === 'rain') {
      e.spawn -= dt;
      while (e.spawn <= 0) {
        e.spawn += diffCfg().rain;
        S.hazards.push({ x: rand(10, W - 10), y: -10, vx: rand(-40, 40), vy: rand(330, 400), r: 5, kind: 'packet' });
      }
      if (e.t >= e.dur) e.done = true;
    } else if (e.t >= e.dur) {
      e.done = true;
    }
    if (e.done) S.event = null;
  }

  function spawnBoss() {
    const [x, y] = spawnPos(340);
    const g = makeGlitch('boss', x, y, 2.5);
    S.glitches.push(g);
    S.boss = g;
    // Bring the first Kernel-fight power-up (a Purge) in quickly.
    S.powerTimer = Math.min(S.powerTimer, 3);
    GE.sfx.boss();
  }

  function onPhase(i) {
    const ph = GE.PHASES[i];
    GE.sfx.phase();
    if (i === 1) GE.ui.banner(`Phase 2 · ${ph.name}`, 'A hazard event every 10 seconds. Each one gets a 2-second warning.', 'info', 1.8);
    if (i === 2) {
      GE.ui.banner(`Phase 3 · ${ph.name}`, 'The Kernel splits when you shield it. Destroy it for a big bonus.', 'warn', 3.2);
      spawnBoss();
    }
    GE.announce(`Phase ${i + 1}: ${ph.name}. ${ph.desc}`);
  }

  function openPortal() {
    const p = S.player;
    let best = [W / 2, H / 2], bestD = -1;
    for (let i = 0; i < 24; i++) {
      const x = rand(120, W - 120), y = rand(120, H - 120), d = dist(x, y, p.x, p.y);
      if (d > bestD) { bestD = d; best = [x, y]; }
      if (d > 480) break;
    }
    S.portal = { x: best[0], y: best[1], t: 0 };
    GE.ui.banner('Exit portal open', 'Reach the portal to escape! The faster you get there, the bigger the bonus.', 'good', 3);
    GE.sfx.portal();
    GE.announce('The exit portal is open. Follow the arrow to escape.');
  }

  /* --------------------------------------------------------- adaptive assist */

  // Dynamic difficulty adjustment, kept transparent: an on-screen message and the run report both say when it acts.
  function updateAssist() {
    if (!GE.settings.adaptive) return;
    const a = S.assist, t = S.t, hits = S.log.hits;
    const recent = hits.filter((h) => t - h.t < 20).length;
    const lastHit = hits.length ? hits[hits.length - 1].t : 0;
    if (recent >= 2 && a.level < 2 && t - a.lastChange > 8) {
      a.level++; a.lastChange = t; a.eased++;
      floatText(W / 2, 150, 'SYSTEM STABILIZING: difficulty eased', '#8fd3ff', 14);
      GE.announce('Adaptive difficulty is easing up.');
    } else if (t - lastHit > 25 && a.level > -1 && t - a.lastChange > 15) {
      a.level--; a.lastChange = t; a.raised++;
      floatText(W / 2, 150, 'CORRUPTION SPREADING: difficulty raised', '#ff8fa3', 14);
      GE.announce('Adaptive difficulty is ramping up.');
    }
  }

  /* --------------------------------------------------------------- tutorial */

  const TOUCH_NAMES = { shield: 'Shield', dash: 'Dash', bomb: 'Bomb' };
  const kbd = (action) => (GE.touchUI
    ? `the <b>${TOUCH_NAMES[action]}</b> button`
    : `<kbd>${GE.keyLabel(GE.settings.keys[action])}</kbd>`);

  const TUT_STEPS = [
    {
      text: () => (GE.touchUI
        ? (GE.settings.touchMove === 'follow'
          ? 'Meet <b>Byte</b>, a little data ghost. Touch the screen and Byte flies toward your finger.'
          : GE.settings.touchMove === 'floating'
            ? `Meet <b>Byte</b>, a little data ghost. Put your thumb anywhere on the ${joySide()} side of the screen and slide to steer. The <b>joystick</b> appears under your thumb.`
            : `Meet <b>Byte</b>, a little data ghost. Steer with the <b>joystick</b> in the bottom ${joySide()} corner. Your thumb doesn't have to be exactly on it.`)
        : 'Meet <b>Byte</b>, a little data ghost. Move with <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or the <kbd>arrow keys</kbd>.'),
      done: () => S.tut.moved > 450,
    },
    {
      text: () => `Glitches are appearing; a flickering ring marks each spawn. Press ${kbd('shield')} to shield. It destroys anything it touches. <b>Shield right as something hits you for a Perfect Parry.</b>`,
      enter: () => {
        S.tut.flags.shield = false;
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * TAU + 0.4;
          S.glitches.push(makeGlitch('normal', clamp(S.player.x + Math.cos(a) * 170, 40, W - 40), clamp(S.player.y + Math.sin(a) * 170, 60, H - 60), 0.8));
        }
      },
      done: () => S.tut.flags.shield,
    },
    {
      text: () => `Press ${kbd('dash')} to dash. Byte can't be hurt mid-dash, so you can dash straight through danger. Dash twice.`,
      enter: () => { S.tut.flags.dashes = 0; },
      done: () => S.tut.flags.dashes >= 2,
    },
    {
      text: () => "Byte's halo glows gold when the shield is ready. Now fly into the power-up, or click it.",
      enter: () => spawnPowerup('repair', true),
      done: () => S.tut.flags.power,
    },
    {
      text: () => 'A <b>Dasher</b> flashes an orange warning line before it charges. Step out of the line. Dodge it twice.',
      enter: () => {
        S.tut.flags.dodges = 0;
        S.glitches.forEach(killGlitch);
        const x = S.player.x < W / 2 ? W - 140 : 140;
        const y = S.player.y < H / 2 ? H - 140 : 140;
        const g = makeGlitch('dasher', x, y, 0.6);
        g.cool = 0.6;
        S.glitches.push(g);
      },
      done: () => S.tut.flags.dodges >= 2,
    },
    {
      text: () => `You're ready. Survive three phases (<b>Boot</b>, <b>Storm</b> and <b>Kernel Panic</b>), then reach the <b>exit portal</b>. Destroyed glitches drop shards; collect ${CFG.SHARDS_FOR_BOMB} for a data bomb (${kbd('bomb')}).`,
      final: true,
    },
  ];

  function gotoStep(i) {
    S.tut.step = i;
    const st = TUT_STEPS[i];
    if (st.enter) st.enter();
    const text = st.text();
    GE.ui.tutorialStep(i, TUT_STEPS.length, text, !!st.final);
    GE.announce(text.replace(/<[^>]+>/g, ''));
  }

  // Re-show the current hint, for example after switching between touch and keyboard wording.
  function refreshTutorialText() {
    if (S.mode !== 'tutorial' || !S.tut) return;
    const st = TUT_STEPS[S.tut.step];
    GE.ui.tutorialStep(S.tut.step, TUT_STEPS.length, st.text(), !!st.final);
  }

  function updateTutorial(dt) {
    const tut = S.tut, step = TUT_STEPS[tut.step];
    if (step.final) return;
    if (tut.wait > 0) {
      tut.wait -= dt;
      if (tut.wait <= 0) gotoStep(tut.step + 1);
      return;
    }
    if (step.done()) {
      tut.wait = 0.9;
      GE.sfx.step();
      setExpr('happy', 1);
      floatText(S.player.x, S.player.y - 44, 'NICE!', '#7cff6b', 20);
    }
  }

  /* ------------------------------------------------------------- game flow */

  function blurUI() {
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  }

  function startRun(opts) {
    fitField(true);
    freshState('playing', opts);
    const n = diffCfg().count + S.corr + (S.mods.includes('swarm') ? 4 : 0);
    for (let i = 0; i < n; i++) {
      const [x, y] = spawnPos(240);
      S.glitches.push(makeGlitch(i < 2 ? 'normal' : chooseType(), x, y, 0.9 + i * 0.07));
    }
    blurUI();
    GE.sfx.unlock();
    GE.sfx.start();
    GE.ui.showGame(false);
    GE.ui.banner(S.daily ? 'Daily challenge' : 'Phase 1 · Boot', S.daily ? `Today's modifiers: ${S.mods.map((m) => GE.MODIFIERS[m].name).join(', ')}` : 'Warm up. The storm starts at 30 seconds.', 'info', 2.6);
    GE.announce(`Run started on ${S.diff}. Survive three phases, then reach the exit portal.`);
  }

  function startTutorial() {
    fitField(true);
    freshState('tutorial');
    S.tut = { step: 0, moved: 0, wait: 0, flags: { shield: false, power: false, dashes: 0, dodges: 0 } };
    blurUI();
    GE.sfx.unlock();
    GE.ui.showGame(true);
    gotoStep(0);
  }

  function finishTutorial() {
    GE.data.tutorialDone = true;
    GE.saveData();
    startRun();
  }

  function toMenu() {
    freshState('menu');
    for (let i = 0; i < 16; i++) {
      const r = Math.random();
      const g = makeGlitch(r < 0.65 ? 'normal' : r < 0.85 ? 'orbiter' : 'dasher', rand(60, W - 60), rand(60, H - 60), 0);
      S.glitches.push(g);
    }
    GE.ui.showMenu();
  }

  function pause() {
    if (!isActive()) return;
    S.prevMode = S.mode;
    S.mode = 'paused';
    keys.clear();
    S.touch = null;
    GE.ui.showPause();
    GE.announce('Paused');
  }

  function resume() {
    if (S.mode !== 'paused') return;
    S.mode = S.prevMode;
    GE.ui.hidePause();
    blurUI();
  }

  const togglePause = () => (S.mode === 'paused' ? resume() : pause());

  function endRun(won) {
    const pal = GE.palette();
    S.mode = 'over';
    keys.clear();
    S.touch = null;
    GE.data.gamesPlayed++;

    const prevCorr = S.corr;
    let newCorr = prevCorr;
    if (!S.daily) {
      GE.data.corruption = won ? 0 : Math.min(CFG.MAX_CORRUPTION, GE.data.corruption + 1);
      newCorr = GE.data.corruption;
    }

    const entry = {
      score: Math.floor(S.score), difficulty: S.diff, won, mods: S.mods.slice(),
      speed: GE.settings.gameSpeed, date: new Date().toISOString(),
    };
    let isBest = false;
    if (S.daily) {
      const d = GE.data.daily;
      if (d.date !== S.dailyKey) { d.date = S.dailyKey; d.best = 0; d.played = 0; }
      d.played++;
      if (entry.score > d.best) { d.best = entry.score; isBest = entry.score > 0; }
    } else {
      const list = GE.data.highScores.concat(entry).sort((a, b) => b.score - a.score).slice(0, CFG.MAX_SCORES);
      GE.data.highScores = list;
      isBest = list[0] === entry && entry.score > 0;
    }
    GE.saveData();

    S.result = { won, prevCorr, newCorr, isBest, entry };
    S.timeline.push({ t: Math.min(S.t, CFG.WIN_TIME + S.escapeT), glitches: S.glitches.length, score: entry.score });
    const ach = GE.meta.endOfRun(S);
    ach.forEach((id) => S.newAch.push(id));

    if (won) {
      S.glitches.forEach((g) => burst(g.x, g.y, glitchColor(g, pal), 10, 260));
      S.glitches = [];
      S.hazards = [];
      S.powerup = null;
      burst(S.player.x, S.player.y, GE.skinColor(GE.meta.skin(), S.gridT), 60, 420, 1.2, 4);
      setExpr('happy', 99);
      GE.sfx.win();
    } else {
      burst(S.player.x, S.player.y, GE.skinColor(GE.meta.skin(), S.gridT), 70, 380, 1.1, 4);
      burst(S.player.x, S.player.y, '#ffffff', 30, 200, 0.8);
      shake(1.2);
      S.sliceT = 0.6;
      GE.sfx.lose();
    }
    if (ach.length) setTimeout(() => GE.sfx.achievement(), 700);
    GE.announce(won ? `Escaped! Final score ${entry.score}.` : `Glitched. Final score ${entry.score}.`);
    GE.ui.showOver(S);
  }

  /* ------------------------------------------------------------------ update */

  function updateAttract(dt) {
    const sm = speedMul();
    for (const g of S.glitches) updateGlitch(g, dt, sm);
  }

  function update(dt, raw) {
    S.gridT += dt;
    S.shake = Math.max(0, S.shake - raw * 2.5);
    S.flash = Math.max(0, S.flash - raw * 2.2);
    S.whiteFlash = Math.max(0, S.whiteFlash - raw * 1.8);
    S.sliceT = Math.max(0, S.sliceT - raw);
    updateParticles(raw);
    S.blinkT -= raw;
    if (S.blinkT <= 0) { S.blink = 0.16; S.blinkT = frand(2.5, 5); }
    S.blink = Math.max(0, S.blink - raw);
    if (S.mode === 'menu') { updateAttract(dt); return; }
    if (!isActive()) return;

    const playing = S.mode === 'playing';
    if (playing) S.t += dt;

    const prevCd = S.shieldCd;
    S.shieldT = Math.max(0, S.shieldT - dt);
    S.shieldCd = Math.max(0, S.shieldCd - dt);
    if (prevCd > 0 && S.shieldCd === 0) {
      S.readyPulse = 0.6;
      GE.sfx.shieldReady();
      if (playing) GE.announce('Shield ready');
    }
    S.readyPulse = Math.max(0, S.readyPulse - dt);
    S.dashCd = Math.max(0, S.dashCd - dt);
    S.dashIframe = Math.max(0, S.dashIframe - dt);
    S.bombPulse = Math.max(0, S.bombPulse - dt);
    for (const d in S.denied) S.denied[d] = Math.max(0, S.denied[d] - dt);
    S.invuln = Math.max(0, S.invuln - dt);
    S.expr.t = Math.max(0, S.expr.t - dt);
    for (const e in S.effects) S.effects[e] = Math.max(0, S.effects[e] - dt);
    if (S.comboT > 0) { S.comboT -= dt; if (S.comboT <= 0) S.combo = 0; }

    updatePlayer(dt);
    if (GE.settings.autoDash) autoDash();

    if (playing) {
      const ph = S.t < 30 ? 0 : S.t < 60 ? 1 : 2;
      if (ph !== S.phase) { S.phase = ph; onPhase(ph); }
      if (S.t >= CFG.WIN_TIME && !S.portal) openPortal();
      updateEvents(dt);

      S.spawnTimer -= dt;
      if (S.spawnTimer <= 0 && S.glitches.length < targetCount()) {
        const [x, y] = spawnPos(220);
        S.glitches.push(makeGlitch(chooseType(), x, y));
        S.spawnTimer = 0.35;
      }
      if (!S.mods.includes('offline')) {
        S.powerTimer -= dt;
        if (S.powerTimer <= 0) {
          S.powerTimer = CFG.POWERUP_EVERY;
          if (!S.powerup && rng() < CFG.POWERUP_CHANCE) spawnPowerup();
        }
      }
    }

    const sm = speedMul();
    for (const g of S.glitches) updateGlitch(g, dt, sm);
    if (S.newGlitches.length) { S.glitches.push(...S.newGlitches); S.newGlitches.length = 0; }

    updateHazards(dt);
    updateShards(dt);
    updateWaves(dt);

    if (S.powerup) {
      const pu = S.powerup;
      pu.t += dt;
      pu.life -= dt;
      if (pu.life <= 0) S.powerup = null;
      else if (dist(pu.x, pu.y, S.player.x, S.player.y) < 26 + CFG.PLAYER_R) collectPowerup();
    }

    handleCollisions();
    if (!isActive()) return; // the run just ended
    S.glitches = S.glitches.filter((g) => !g.dead);

    if (playing) {
      S.score += 10 * dt * mult() * S.modBonus;
      const sec = Math.floor(S.t);
      if (sec !== S.lastSec) {
        S.lastSec = sec;
        S.timeline.push({ t: sec, glitches: S.glitches.length, score: Math.floor(S.score) });
        const left = CFG.WIN_TIME - sec;
        if (left <= 10 && left > 0) GE.sfx.tick();
        if (left === 30 || left === 10) GE.announce(`${left} seconds until the exit portal opens`);
      }
      updateAssist();
      if (S.portal) {
        S.portal.t += dt;
        S.escapeT += dt;
        if (S.portal.t > 0.6 && dist(S.portal.x, S.portal.y, S.player.x, S.player.y) < 30 + CFG.PLAYER_R) {
          S.escapeBonus = pts(Math.max(0, Math.round(300 - S.escapeT * 25)));
          S.score += S.escapeBonus;
          endRun(true);
          return;
        }
      }
    } else {
      updateTutorial(dt);
    }

    GE.ui.updateHUD(S);
  }

  /* ------------------------------------------------------------------ render */

  function poly(pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.closePath();
  }

  function fillShape(color, st, blur) {
    if (!st.highContrast) { ctx.shadowColor = color; ctx.shadowBlur = blur || 16; }
    ctx.fillStyle = color;
    ctx.fill();
    ctx.shadowBlur = 0;
    if (st.highContrast) { ctx.lineWidth = 2.5; ctx.strokeStyle = '#ffffff'; ctx.stroke(); }
  }

  function drawBackground(pal, st) {
    ctx.fillStyle = st.highContrast ? '#000' : pal.bg;
    ctx.fillRect(-30, -30, W + 60, H + 60);
    if (!st.highContrast) {
      ctx.strokeStyle = S.phase === 2 && S.mode === 'playing' ? 'rgba(255,40,90,0.06)' : pal.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      const off = st.reducedMotion ? 0 : (S.gridT * (16 + S.phase * 10)) % 48;
      for (let x = 0; x <= W; x += 48) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); }
      for (let y = off - 48; y <= H; y += 48) { ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); }
      ctx.stroke();
    }
    const c = corrLevel();
    if (c > 0 && !st.reducedMotion && !st.highContrast) {
      for (let i = 0; i < c; i++) {
        if (Math.random() < 0.12) {
          ctx.fillStyle = `rgba(255,40,90,${frand(0.02, 0.07)})`;
          ctx.fillRect(0, frand(0, H), W, frand(1, 4));
        }
      }
    }
  }

  function drawFirewall(e, pal, st, time) {
    const w = e.wall, len = w.vertical ? H : W;
    const warn = e.stage === 'warn';
    const pos = warn ? (w.dir > 0 ? 6 : (w.vertical ? W : H) - 6) : w.pos;
    const line = (a, b, p) => {
      ctx.beginPath();
      if (w.vertical) { ctx.moveTo(p, a); ctx.lineTo(p, b); } else { ctx.moveTo(a, p); ctx.lineTo(b, p); }
      ctx.stroke();
    };
    ctx.save();
    // Safe lane: shows exactly where to be when the wall arrives.
    ctx.fillStyle = pal.safe;
    ctx.globalAlpha = warn ? 0.08 : 0.05;
    if (w.vertical) ctx.fillRect(0, w.gapStart, W, w.gap); else ctx.fillRect(w.gapStart, 0, w.gap, H);
    ctx.globalAlpha = 1;

    if (warn) {
      const blink = st.reducedMotion ? 1 : (Math.sin(time * 18) > 0 ? 1 : 0.45);
      ctx.globalAlpha = 0.85 * blink;
      ctx.strokeStyle = pal.danger;
      ctx.lineWidth = 5;
      ctx.setLineDash([14, 10]);
      line(0, w.gapStart, pos);
      line(w.gapStart + w.gap, len, pos);
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = pal.safe;
      ctx.lineWidth = 5;
      line(w.gapStart + 4, w.gapStart + w.gap - 4, pos);
      // Chevrons show which way the wall will travel.
      const mid = w.gapStart + w.gap / 2;
      ctx.strokeStyle = pal.danger;
      ctx.lineWidth = 3;
      for (let i = 1; i <= 3; i++) {
        const p = pos + w.dir * i * 34;
        ctx.globalAlpha = 0.25 * (4 - i);
        for (const across of [w.gapStart / 2, (w.gapStart + w.gap + len) / 2]) {
          ctx.beginPath();
          if (w.vertical) { ctx.moveTo(p - w.dir * 8, across - 10); ctx.lineTo(p, across); ctx.lineTo(p - w.dir * 8, across + 10); }
          else { ctx.moveTo(across - 10, p - w.dir * 8); ctx.lineTo(across, p); ctx.lineTo(across + 10, p - w.dir * 8); }
          ctx.stroke();
        }
      }
      void mid;
    } else {
      if (!st.highContrast) { ctx.shadowColor = pal.danger; ctx.shadowBlur = 24; }
      ctx.strokeStyle = pal.danger;
      ctx.lineWidth = 10;
      line(0, w.gapStart, pos);
      line(w.gapStart + w.gap, len, pos);
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      line(0, w.gapStart, pos);
      line(w.gapStart + w.gap, len, pos);
      ctx.fillStyle = pal.safe;
      for (const edge of [w.gapStart, w.gapStart + w.gap]) {
        if (w.vertical) ctx.fillRect(pos - 8, edge - 4, 16, 8); else ctx.fillRect(edge - 4, pos - 8, 8, 16);
      }
    }
    ctx.restore();
  }

  function drawRainWarning(e, pal, st, time) {
    ctx.save();
    ctx.strokeStyle = pal.danger;
    ctx.lineWidth = 3;
    const blink = st.reducedMotion ? 0.9 : (Math.sin(time * 16) > 0 ? 1 : 0.4);
    ctx.globalAlpha = blink;
    for (const x of e.marks) {
      for (let i = 0; i < 2; i++) {
        const y = 14 + i * 12;
        ctx.beginPath(); ctx.moveTo(x - 8, y); ctx.lineTo(x, y + 8); ctx.lineTo(x + 8, y); ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawTelegraph(g, pal, st, time) {
    const f = 1 - Math.max(0, g.stateT) / g.aimMax;
    const dx = g.tx - g.x, dy = g.ty - g.y, d = Math.hypot(dx, dy) || 1;
    const ex = g.x + (dx / d) * (d + 140), ey = g.y + (dy / d) * (d + 140);
    ctx.save();
    let a = 0.3 + 0.6 * f;
    if (!st.reducedMotion && Math.sin(time * 36) < 0) a *= 0.5;
    ctx.globalAlpha = a;
    ctx.strokeStyle = pal.warn;
    ctx.lineWidth = 2 + 4 * f;
    ctx.setLineDash([12, 10]);
    ctx.lineDashOffset = st.reducedMotion ? 0 : -time * 80;
    ctx.beginPath(); ctx.moveTo(g.x, g.y); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(g.tx, g.ty, 18 - 6 * f, 0, TAU); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(g.tx - 28, g.ty); ctx.lineTo(g.tx - 10, g.ty);
    ctx.moveTo(g.tx + 10, g.ty); ctx.lineTo(g.tx + 28, g.ty);
    ctx.moveTo(g.tx, g.ty - 28); ctx.lineTo(g.tx, g.ty - 10);
    ctx.moveTo(g.tx, g.ty + 10); ctx.lineTo(g.tx, g.ty + 28);
    ctx.stroke();
    ctx.restore();
  }

  function drawOrbitPath(g, pal) {
    ctx.save();
    ctx.globalAlpha = g.spawnT > 0 ? 0.1 : 0.2;
    ctx.strokeStyle = glitchColor(g, pal);
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 7]);
    ctx.beginPath(); ctx.arc(g.ax, g.ay, g.orbR, 0, TAU); ctx.stroke();
    ctx.restore();
  }

  function drawBoss(g, pal, st, time) {
    const col = glitchColor(g, pal), r = g.r;
    ctx.save();
    ctx.translate(g.x, g.y);
    if (g.charging) {
      const f = 1 - Math.max(0, g.fireT) / 0.8;
      ctx.strokeStyle = pal.warn;
      ctx.globalAlpha = 0.4 + 0.5 * f;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, r + 34 - 20 * f, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (!st.reducedMotion && !st.highContrast) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.35;
      for (const [c, o] of [['#ff0044', -4], ['#00e1ff', 4]]) {
        ctx.save(); ctx.translate(o, 0); ctx.rotate(g.angle);
        const hx = [];
        for (let i = 0; i < 6; i++) hx.push(Math.cos((i / 6) * TAU) * r, Math.sin((i / 6) * TAU) * r);
        poly(hx); ctx.fillStyle = c; ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.save();
    ctx.rotate(g.angle);
    const hx = [];
    for (let i = 0; i < 6; i++) hx.push(Math.cos((i / 6) * TAU) * r, Math.sin((i / 6) * TAU) * r);
    poly(hx);
    fillShape(col, st, 30);
    const inner = [];
    for (let i = 0; i < 6; i++) inner.push(Math.cos((i / 6) * TAU + 0.5) * r * 0.62, Math.sin((i / 6) * TAU + 0.5) * r * 0.62);
    poly(inner);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fill();
    ctx.restore();
    // Eye that tracks the player.
    const a = Math.atan2(S.player.y - g.y, S.player.x - g.x);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(0, 0, r * 0.3, 0, TAU); ctx.fill();
    ctx.fillStyle = '#05050b';
    ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.13, Math.sin(a) * r * 0.13, r * 0.14, 0, TAU); ctx.fill();
    // HP segments.
    const seg = TAU / g.maxHp;
    ctx.lineWidth = 4;
    for (let i = 0; i < g.maxHp; i++) {
      ctx.strokeStyle = i < g.hp ? col : 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.arc(0, 0, r + 12, -Math.PI / 2 + i * seg + 0.06, -Math.PI / 2 + (i + 1) * seg - 0.06);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawGlitch(g, pal, st, time) {
    const col = glitchColor(g, pal);
    if (g.type === 'orbiter') drawOrbitPath(g, pal);
    ctx.save();
    ctx.translate(g.x, g.y);

    if (g.spawnT > 0) {
      const f = 1 - g.spawnT / g.spawnMax;
      const flick = st.reducedMotion ? 0.6 : 0.35 + 0.45 * (Math.sin(time * 28 + g.seed) * 0.5 + 0.5);
      ctx.globalAlpha = flick * (0.4 + 0.6 * f);
      ctx.strokeStyle = col;
      ctx.lineWidth = g.type === 'boss' ? 4 : 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.arc(0, 0, g.r + 26 * (1 - f), 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(0, 0, Math.max(0.5, g.r * f * 0.6), 0, TAU); ctx.fill();
      if (g.type === 'boss') {
        ctx.globalAlpha = 1;
        ctx.font = '800 16px ui-monospace, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = pal.warn;
        ctx.fillText('KERNEL INCOMING', 0, -g.r - 40);
      }
      ctx.restore();
      return;
    }

    if (g.type === 'boss') { ctx.restore(); drawBoss(g, pal, st, time); return; }

    const r = g.r;
    switch (g.type) {
      case 'normal': {
        if (!st.reducedMotion && !st.highContrast) {
          const o = 2.5 + (g.glitchFlash > 0 ? 7 : 0);
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 0.45;
          ctx.fillStyle = '#ff0044'; ctx.beginPath(); ctx.arc(-o, 0, r, 0, TAU); ctx.fill();
          ctx.fillStyle = '#00e1ff'; ctx.beginPath(); ctx.arc(o, 0, r, 0, TAU); ctx.fill();
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
        }
        ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU);
        fillShape(col, st, 18);
        ctx.fillStyle = col;
        const s = Math.floor((st.reducedMotion ? 0 : time * 9) + g.seed);
        for (let i = 0; i < 3; i++) {
          const h = hash(s * 7 + i * 13 + g.seed), d = r + 3 + hash(s + i) * 6;
          ctx.fillRect(Math.cos(h * TAU) * d - 2, Math.sin(h * TAU) * d - 2, 4, 4);
        }
        break;
      }
      case 'homer':
        ctx.rotate(g.angle);
        poly([r + 5, 0, -r, r * 0.9, -r, -r * 0.9]);
        fillShape(col, st, 18);
        ctx.fillStyle = '#05050b';
        ctx.beginPath(); ctx.arc(r * 0.15, 0, 2.5, 0, TAU); ctx.fill();
        break;
      case 'orbiter':
        ctx.rotate(st.reducedMotion ? 0 : g.angle);
        poly([0, -r - 3, r, 0, 0, r + 3, -r, 0]);
        fillShape(col, st, 16);
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(-2.5, -2.5, 5, 5);
        break;
      case 'splitter': {
        const gap = 2 + (st.reducedMotion ? 0 : Math.sin(time * 6 + g.seed) * 1.2);
        ctx.beginPath(); ctx.arc(-gap, 0, r, Math.PI / 2, Math.PI * 1.5); ctx.closePath();
        fillShape(col, st, 16);
        ctx.beginPath(); ctx.arc(gap, 0, r, -Math.PI / 2, Math.PI / 2); ctx.closePath();
        fillShape(col, st, 16);
        break;
      }
      case 'mimic': {
        if (!st.highContrast) { ctx.shadowColor = col; ctx.shadowBlur = 16; }
        ctx.strokeStyle = st.highContrast ? '#ffffff' : col;
        ctx.lineWidth = 3.5;
        ctx.beginPath(); ctx.arc(0, 0, r - 1.5, 0, TAU); ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.fillStyle = col;
        const lk = S.player.look;
        ctx.beginPath(); ctx.arc(-lk.x * r * 0.4, -lk.y * r * 0.4, 3.5, 0, TAU); ctx.fill();
        break;
      }
      case 'dasher':
        ctx.rotate(g.angle);
        if (g.state === 'aim' && !st.reducedMotion && Math.sin(time * 40) < 0) ctx.globalAlpha = 0.55;
        poly([r + 9, 0, -r, r, -r * 0.1, 0, -r, -r]);
        fillShape(col, st, g.state === 'dash' ? 30 : 16);
        break;
      case 'spawner': {
        ctx.save();
        ctx.rotate((st.reducedMotion ? 0 : time * 0.7) + g.seed);
        const pulse = g.spawnTimer < 0.8 && S.mode === 'playing' && !st.reducedMotion ? 1 + 0.12 * Math.sin(time * 30) : 1;
        const s = r * 0.8 * pulse;
        ctx.beginPath(); ctx.rect(-s, -s, s * 2, s * 2);
        fillShape(col, st, 22);
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(-s * 0.45, -s * 0.45, s * 0.9, s * 0.9);
        ctx.restore();
        const seg = TAU / g.maxHp;
        ctx.lineWidth = 3;
        for (let i = 0; i < g.maxHp; i++) {
          ctx.strokeStyle = i < g.hp ? col : 'rgba(255,255,255,0.15)';
          ctx.beginPath();
          ctx.arc(0, 0, r + 9, -Math.PI / 2 + i * seg + 0.08, -Math.PI / 2 + (i + 1) * seg - 0.08);
          ctx.stroke();
        }
        break;
      }
    }
    ctx.restore();
  }

  function drawHazards(pal, st) {
    for (const h of S.hazards) {
      ctx.save();
      ctx.translate(h.x, h.y);
      if (h.kind === 'packet') {
        const a = Math.atan2(h.vy, h.vx);
        ctx.rotate(a);
        ctx.globalAlpha = 0.35;
        ctx.fillStyle = pal.danger;
        ctx.fillRect(-22, -1.5, 18, 3);
        ctx.globalAlpha = 1;
        poly([8, 0, 0, 5, -6, 0, 0, -5]);
        fillShape(pal.danger, st, 12);
      } else {
        ctx.beginPath(); ctx.arc(0, 0, h.r, 0, TAU);
        fillShape(pal.boss, st, 14);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(0, 0, 2, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawShards(st, time) {
    for (const s of S.shards) {
      if (s.life < 2 && Math.sin(time * 20) < 0) continue;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(st.reducedMotion ? 0 : s.spin);
      poly([0, -6, 4, 0, 0, 6, -4, 0]);
      fillShape('#9ff6ff', st, 10);
      ctx.restore();
    }
  }

  function drawPowerup(pu, pal, st) {
    const col = pal.power[pu.type];
    ctx.save();
    ctx.translate(pu.x, pu.y + (st.reducedMotion ? 0 : Math.sin(pu.t * 3) * 4));
    if (pu.life < 2 && Math.sin(pu.t * 20) < 0) ctx.globalAlpha = 0.45;

    ctx.save();
    ctx.rotate(st.reducedMotion ? 0 : pu.t * 0.8);
    const hx = [];
    for (let i = 0; i < 6; i++) hx.push(Math.cos((i / 6) * TAU) * 21, Math.sin((i / 6) * TAU) * 21);
    poly(hx);
    ctx.fillStyle = col;
    const base = ctx.globalAlpha;
    ctx.globalAlpha = base * 0.25;
    ctx.fill();
    ctx.globalAlpha = base;
    if (!st.highContrast) { ctx.shadowColor = col; ctx.shadowBlur = 22; }
    ctx.strokeStyle = st.highContrast ? '#fff' : col;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.restore();

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#ffffff';
    switch (pu.type) {
      case 'repair':
        ctx.fillRect(-3, -10, 6, 20);
        ctx.fillRect(-10, -3, 20, 6);
        break;
      case 'warp':
        poly([-8, -10, 8, -10, -8, 10, 8, 10]);
        ctx.fill();
        break;
      case 'purge':
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          ctx.moveTo(Math.cos(a) * 4, Math.sin(a) * 4);
          ctx.lineTo(Math.cos(a) * 11, Math.sin(a) * 11);
        }
        ctx.stroke();
        break;
      case 'mult':
        ctx.font = '800 14px ui-monospace, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('x2', 0, 1);
        break;
    }
    if (pu.max < 100) {
      ctx.globalAlpha = 0.7;
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 29, -Math.PI / 2, -Math.PI / 2 + TAU * (pu.life / pu.max));
      ctx.stroke();
    }
    ctx.restore();
  }

  function currentExpr() {
    if (S.mode === 'over' && S.result && S.result.won) return 'happy';
    if (S.expr.t > 0) return S.expr.name;
    if (S.shieldT > 0) return 'determined';
    if (S.hp === 1 && S.maxHp > 1) return 'worried';
    return 'neutral';
  }

  function drawPlayer(pal, st, time) {
    const p = S.player, skin = GE.meta.skin(), col = GE.skinColor(skin, time);

    for (const gh of S.ghosts) {
      GE.drawCharacter(ctx, { x: gh.x, y: gh.y, skin, time, silhouette: true, alpha: (gh.life / 0.25) * 0.3, lean: gh.lean });
    }

    if (p.trail.length > 1) {
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 1; i < p.trail.length; i++) {
        const a = p.trail[i - 1], b = p.trail[i], f = i / p.trail.length;
        ctx.globalAlpha = f * 0.25;
        ctx.strokeStyle = col;
        ctx.lineWidth = 2 + f * 8;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      ctx.restore();
    }

    let alpha = 1;
    if (S.invuln > 0 && S.mode !== 'over') alpha = st.reducedMotion ? 0.55 : (Math.floor(S.invuln * 12) % 2 ? 0.35 : 1);
    const blink = S.blink > 0 ? 1 - Math.abs(S.blink / 0.08 - 1) : 0;
    const haloColor = S.shieldT > 0 ? '#fff4c2' : S.shieldCd > 0 ? '#5a6378' : pal.shield;
    const squash = S.dashT > 0 ? 1.22 : st.reducedMotion ? 1 : 1 + Math.sin(time * 3) * 0.02;

    ctx.save();
    ctx.globalAlpha = alpha;
    GE.drawCharacter(ctx, {
      x: p.x, y: p.y, skin, time, lean: p.lean, squash, look: p.look,
      expr: currentExpr(), blink, halo: p.ant, haloColor,
      thrust: S.mode === 'over' ? 0 : p.thrust, highContrast: st.highContrast,
    });

    ctx.translate(p.x, p.y);
    if (S.shieldT > 0) {
      const f = S.shieldT / CFG.SHIELD_DURATION;
      const wob = st.reducedMotion ? 0 : Math.sin(time * 12) * 1.5;
      const parryOpen = CFG.SHIELD_DURATION - S.shieldT < CFG.PARRY_WINDOW && !S.parryUsed;
      if (!st.highContrast) { ctx.shadowColor = pal.shield; ctx.shadowBlur = 24; }
      ctx.fillStyle = parryOpen ? 'rgba(255,255,255,0.16)' : 'rgba(255,209,102,0.10)';
      ctx.beginPath(); ctx.arc(0, 0, 32 + wob, 0, TAU); ctx.fill();
      ctx.strokeStyle = parryOpen ? '#ffffff' : pal.shield;
      ctx.lineWidth = parryOpen ? 3.5 : 2.5;
      ctx.stroke();
      ctx.strokeStyle = pal.shield;
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(0, 0, 39, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, f)); ctx.stroke();
      ctx.shadowBlur = 0;
    }
    if (S.readyPulse > 0) {
      const f = 1 - S.readyPulse / 0.6;
      ctx.globalAlpha = (1 - f) * 0.9 * alpha;
      ctx.strokeStyle = pal.shield;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, 26 + f * 22, 0, TAU); ctx.stroke();
    }
    if (S.denied.shield > 0) {
      ctx.globalAlpha = S.denied.shield / 0.35;
      ctx.strokeStyle = pal.danger;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, 26, 0, TAU); ctx.stroke();
    }
    ctx.restore();
  }

  function drawWaves(pal) {
    for (const w of S.waves) {
      const f = w.r / w.max;
      ctx.save();
      ctx.globalAlpha = 1 - f;
      ctx.strokeStyle = w.bomb ? '#ffffff' : pal.power.purge;
      ctx.lineWidth = 2 + (w.bomb ? 16 : 10) * (1 - f);
      ctx.beginPath(); ctx.arc(w.x, w.y, w.r, 0, TAU); ctx.stroke();
      ctx.restore();
    }
  }

  function drawParticles() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of S.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.restore();
  }

  function drawTexts() {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of S.texts) {
      ctx.globalAlpha = Math.min(1, (t.life / t.max) * 1.6);
      ctx.font = `800 ${t.size}px ui-monospace, "SF Mono", Menlo, monospace`;
      ctx.fillStyle = '#000';
      ctx.fillText(t.text, t.x + 1.5, t.y + 1.5);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.restore();
  }

  function darknessLevel() {
    let f = 0, radius = 200;
    const e = S.event;
    if (e && e.type === 'blackout') {
      if (e.stage === 'warn') f = 0.3 * (e.t / CFG.EVENT_WARN);
      else f = Math.min(1, e.t / 0.6) * (e.t > e.dur - 0.6 ? Math.max(0, (e.dur - e.t) / 0.6) : 1);
    }
    if (S.mods.includes('dim') && S.mode === 'playing') { f = Math.max(f, 0.88); radius = f > 0.88 ? 200 : 270; }
    return { f, radius };
  }

  function drawDarkness(pal) {
    const { f, radius } = darknessLevel();
    if (f <= 0.01) return;
    const p = S.player;
    const g = ctx.createRadialGradient(p.x, p.y, radius * 0.55, p.x, p.y, radius);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(0,0,0,${0.95 * f})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // Fairness: threats outside the light stay faintly outlined.
    ctx.save();
    ctx.globalAlpha = 0.3 * f;
    ctx.lineWidth = 1.5;
    for (const gl of S.glitches) {
      if (gl.spawnT > 0 || dist(gl.x, gl.y, p.x, p.y) < radius * 0.6) continue;
      ctx.strokeStyle = glitchColor(gl, pal);
      ctx.beginPath(); ctx.arc(gl.x, gl.y, gl.r + 2, 0, TAU); ctx.stroke();
    }
    ctx.strokeStyle = pal.danger;
    for (const h of S.hazards) { ctx.beginPath(); ctx.arc(h.x, h.y, h.r + 2, 0, TAU); ctx.stroke(); }
    ctx.restore();
  }

  function drawPortal(pal, st, time) {
    const po = S.portal;
    if (!po) return;
    const grow = Math.min(1, po.t / 0.6);
    ctx.save();
    ctx.translate(po.x, po.y);
    ctx.scale(grow, grow);
    if (!st.highContrast) { ctx.shadowColor = pal.safe; ctx.shadowBlur = 30; }
    for (let i = 0; i < 4; i++) {
      ctx.globalAlpha = 0.9 - i * 0.18;
      ctx.strokeStyle = i % 2 ? '#ffffff' : pal.safe;
      ctx.lineWidth = 4 - i * 0.6;
      const r = 34 - i * 7;
      const a0 = (st.reducedMotion ? 0 : time * (i % 2 ? -2 : 2.5)) + i;
      ctx.beginPath(); ctx.arc(0, 0, r, a0, a0 + TAU * 0.75); ctx.stroke();
    }
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    ctx.fillStyle = pal.safe;
    ctx.font = '800 14px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('EXIT', 0, -48);
    ctx.restore();

    const p = S.player, d = dist(p.x, p.y, po.x, po.y);
    if (d > 110 && S.mode === 'playing') {
      const a = Math.atan2(po.y - p.y, po.x - p.x);
      const bob = st.reducedMotion ? 0 : Math.sin(time * 8) * 4;
      ctx.save();
      ctx.translate(p.x + Math.cos(a) * (58 + bob), p.y + Math.sin(a) * (58 + bob));
      ctx.rotate(a);
      poly([12, 0, -6, 9, -2, 0, -6, -9]);
      fillShape(pal.safe, st, 16);
      ctx.restore();
    }
  }

  let vignette = null;
  function postFX(pal, st) {
    const c = corrLevel();
    if (!st.reducedMotion && (S.sliceT > 0 || (c > 2 && Math.random() < c * 0.0015))) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const n = S.sliceT > 0 ? 4 : 1;
      for (let i = 0; i < n; i++) {
        const y = frand(0, canvas.height - 4);
        const h = Math.min(frand(3, 26) * k, canvas.height - y);
        const off = frand(-36, 36) * k;
        ctx.drawImage(canvas, 0, y, canvas.width, h, off, y, canvas.width, h);
      }
      ctx.setTransform(k, 0, 0, k, 0, 0);
    }
    if (S.effects.warp > 0) {
      ctx.fillStyle = 'rgba(70,120,255,0.08)';
      ctx.fillRect(0, 0, W, H);
    }
    if (!vignette) {
      vignette = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.95);
      vignette.addColorStop(0, 'rgba(0,0,0,0)');
      vignette.addColorStop(1, 'rgba(0,0,0,0.55)');
    }
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, W, H);

    if (S.mode === 'playing' && S.hp === 1) {
      const a = st.reducedMotion ? 0.35 : 0.25 + 0.2 * Math.sin(performance.now() / 180);
      ctx.strokeStyle = `rgba(255,40,90,${a})`;
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, W - 8, H - 8);
    }
    if (S.flash > 0) {
      if (st.reducedMotion) {
        ctx.strokeStyle = `rgba(255,40,80,${S.flash * 0.8})`;
        ctx.lineWidth = 12;
        ctx.strokeRect(6, 6, W - 12, H - 12);
      } else {
        ctx.fillStyle = `rgba(255,30,70,${S.flash * 0.22})`;
        ctx.fillRect(0, 0, W, H);
      }
    }
    if (S.whiteFlash > 0 && !st.reducedMotion) {
      ctx.fillStyle = `rgba(255,255,255,${S.whiteFlash * 0.35})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  function render(time) {
    const pal = GE.palette(), st = GE.settings;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.save();
    if (S.shake > 0 && !st.reducedMotion) ctx.translate(frand(-1, 1) * S.shake * 12, frand(-1, 1) * S.shake * 12);
    drawBackground(pal, st);
    const e = S.event;
    if (e && e.type === 'firewall') drawFirewall(e, pal, st, time);
    if (e && e.type === 'rain' && e.stage === 'warn') drawRainWarning(e, pal, st, time);
    if (S.powerup) drawPowerup(S.powerup, pal, st);
    drawShards(st, time);
    for (const g of S.glitches) if (g.type === 'dasher' && g.state === 'aim' && g.spawnT <= 0) drawTelegraph(g, pal, st, time);
    for (const g of S.glitches) drawGlitch(g, pal, st, time);
    drawHazards(pal, st);
    drawWaves(pal);
    drawParticles();
    const showPlayer = S.mode !== 'menu' && !(S.mode === 'over' && S.result && !S.result.won);
    if (showPlayer) drawPlayer(pal, st, time);
    if (S.mode !== 'menu') drawDarkness(pal);
    drawPortal(pal, st, time);
    drawTexts();
    ctx.restore();
    postFX(pal, st);
    drawJoystick();
  }

  /* ------------------------------------------------------------------- input */

  const KEYMAP = {
    ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  };
  GE.RESERVED_KEYS = Object.keys(KEYMAP).concat(['KeyP', 'KeyR', 'KeyM', 'Escape', 'Enter', 'Tab']);

  window.addEventListener('keydown', (e) => {
    if (GE.ui.modalOpen()) return;
    const target = e.target;
    const onControl = target && target.matches && target.matches('button, select, input[type=range], input[type=checkbox]');
    if (KEYMAP[e.code]) {
      if (isActive()) { keys.add(KEYMAP[e.code]); e.preventDefault(); if (e.isTrusted) GE.setTouchUI(false); }
      return;
    }
    const code = GE.normKey(e.code), K = GE.settings.keys;
    if (isActive() && (code === K.shield || code === K.dash || code === K.bomb)) {
      e.preventDefault();
      if (e.isTrusted) GE.setTouchUI(false);
      if (e.repeat) return;
      if (code === K.shield) activateShield();
      else if (code === K.dash) doDash();
      else detonateBomb();
      return;
    }
    switch (e.code) {
      case 'KeyP':
      case 'Escape':
        if (isActive() || S.mode === 'paused') { e.preventDefault(); togglePause(); }
        else if (S.mode === 'over' && e.code === 'Escape') toMenu();
        break;
      case 'KeyR':
        if (S.mode === 'playing' || S.mode === 'paused' || S.mode === 'over') startRun({ daily: S.daily });
        break;
      case 'KeyM':
        GE.ui.toggleMute();
        break;
      case 'Enter':
      case 'NumpadEnter':
        if (onControl) return;
        if (S.mode === 'menu') GE.ui.play();
        else if (S.mode === 'over') startRun({ daily: S.daily });
        else if (S.mode === 'tutorial' && TUT_STEPS[S.tut.step].final) finishTutorial();
        break;
    }
  });

  window.addEventListener('keyup', (e) => { if (KEYMAP[e.code]) keys.delete(KEYMAP[e.code]); });

  // Pause automatically when the player looks away, so a notification never costs them a run.
  window.addEventListener('blur', () => { keys.clear(); if (isActive()) pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && isActive()) pause(); });

  function toLogical(e) {
    const r = canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  }

  canvas.addEventListener('pointerdown', (e) => {
    const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
    if (isTouch) GE.setTouchUI(true);
    if (!isActive()) return;
    const q = toLogical(e);
    if (S.powerup && dist(q.x, q.y, S.powerup.x, S.powerup.y) < (isTouch ? 64 : 44)) { collectPowerup(); return; }
    if (isTouch && !S.touch) {
      // Only the first finger on the field steers; other fingers are free for the buttons.
      const mode = GE.settings.touchMove;
      const b = joyBase();
      if (mode === 'follow') S.touch = { id: e.pointerId, x: q.x, y: q.y };
      else if (mode === 'floating') {
        // Floating joystick: a thumb anywhere on the joystick's half of the screen
        // grabs it, and the stick appears under the thumb.
        if (!onJoySide(q.x)) return;
        const near = dist(q.x, q.y, b.x, b.y) <= JOY_R;
        S.touch = { id: e.pointerId, joy: true, x: q.x, y: q.y, ox: near ? b.x : q.x, oy: near ? b.y : q.y };
      } else {
        // Default joystick: it never leaves its corner, but it listens to a wide area around it,
        // so a thumb that lands a little outside the ring still steers.
        // On the ring, steering is measured from the stick's centre, like a real stick.
        // Just outside it, steering is measured from where the thumb landed, so Byte doesn't lurch.
        const d = dist(q.x, q.y, b.x, b.y);
        if (d > JOY_R * JOY_REACH || !onJoySide(q.x)) return;
        const onStick = d <= JOY_R;
        S.touch = { id: e.pointerId, joy: true, x: q.x, y: q.y, bx: b.x, by: b.y,
          ox: onStick ? b.x : q.x, oy: onStick ? b.y : q.y };
      }
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignored */ }
      e.preventDefault();
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!S.touch || e.pointerId !== S.touch.id) return;
    const q = toLogical(e);
    // The stick's base stays where the thumb first landed. Sliding past the edge just keeps
    // the knob pinned to the rim at full speed, so the joystick never wanders across the screen.
    S.touch.x = q.x; S.touch.y = q.y;
  });
  const endTouch = (e) => { if (S.touch && e.pointerId === S.touch.id) S.touch = null; };
  canvas.addEventListener('pointerup', endTouch);
  canvas.addEventListener('pointercancel', endTouch);

  function drawJoystick() {
    if (!GE.touchUI || !isActive()) return;
    let t = S.touch;
    if (GE.settings.touchMove !== 'follow') {
      // When nobody is steering, the stick rests in its corner so players know where it is.
      if (!t || !t.joy) { const b = joyBase(); t = { ox: b.x, oy: b.y, x: b.x, y: b.y, idle: true }; }
    } else return;
    const hc = GE.settings.highContrast;
    ctx.save();
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.lineWidth = 2.5;
    if (t.idle && !hc) ctx.globalAlpha = 0.6;
    ctx.strokeStyle = hc ? '#ffffff' : 'rgba(255,255,255,0.35)';
    ctx.fillStyle = hc ? 'rgba(0,0,0,0.6)' : 'rgba(255,255,255,0.05)';
    // The ring is drawn at the stick's resting spot when it has one, even if steering
    // is measured from where the thumb landed.
    const cx = t.bx !== undefined ? t.bx : t.ox, cy = t.by !== undefined ? t.by : t.oy;
    ctx.beginPath(); ctx.arc(cx, cy, JOY_R, 0, TAU); ctx.fill(); ctx.stroke();
    const dx = t.x - t.ox, dy = t.y - t.oy, d = Math.hypot(dx, dy), f = d > JOY_R ? JOY_R / d : 1;
    ctx.fillStyle = hc ? '#ffffff' : 'rgba(255,255,255,0.4)';
    ctx.beginPath(); ctx.arc(cx + dx * f, cy + dy * f, 30, 0, TAU); ctx.fill();
    ctx.restore();
  }

  /* -------------------------------------------------------------------- loop */

  let last = performance.now();
  function frame(now) {
    const raw = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    let dt = raw * (S.mode === 'menu' ? 1 : GE.settings.gameSpeed);
    if (S.slowmo > 0) { S.slowmo -= raw; dt *= 0.35; }
    try {
      update(dt, raw);
      render(now / 1000);
    } catch (err) {
      console.error(err);
    }
    requestAnimationFrame(frame);
  }

  GE.game = {
    refreshTutorialText, fitField,
    startRun, startTutorial, finishTutorial, toMenu,
    pause, resume, togglePause, activateShield, doDash, detonateBomb,
    begin() { requestAnimationFrame(frame); },
    // Test hook: where a power-up aimed at (x, y) would really land on this screen.
    powerupSpot: (x, y) => clearOfTouchControls(x, y),
    // Test hook: advance the simulation by a number of 60 fps frames.
    step(frames) {
      for (let i = 0; i < (frames || 1); i++) {
        let dt = 1 / 60;
        if (S.slowmo > 0) { S.slowmo -= dt; dt *= 0.35; }
        update(dt, 1 / 60);
      }
      render(performance.now() / 1000);
    },
    keys,
  };
})(window.GE);
