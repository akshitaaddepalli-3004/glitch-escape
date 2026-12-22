/* Glitch Escape: menus, HUD, settings, run report and accessibility plumbing. */
(function (GE) {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const CFG = GE.CFG;
  const screens = { menu: $('#screen-menu'), pause: $('#screen-pause'), over: $('#screen-over') };
  const hud = $('#hud');
  const hint = $('#tutorial-hint');
  const settingsEl = $('#settings');
  const touchControls = $('#touch-controls');
  // Menus work in any orientation. A run needs landscape: starting one upright waits behind a
  // "turn your device" screen and begins as soon as the device is turned.
  const portraitMQ = window.matchMedia('(orientation: portrait)');
  let startedUpright = false;
  const setInRun = (on) => document.body.classList.toggle('in-run', on);
  let settingsReturnFocus = null;
  let savedVolume = GE.settings.volume || 0.5;
  let pausedSettings = false;
  let binding = null; // action currently waiting for a new key

  /* ----------------------------------------------------------------- helpers */

  function showScreen(name) {
    for (const key in screens) screens[key].hidden = key !== name;
  }

  function focusPrimary(container) {
    const b = container.querySelector('.btn.primary') || container.querySelector('button');
    if (b) b.focus({ preventScroll: true });
  }

  const live = $('#sr-live');
  GE.announce = (msg) => {
    live.textContent = '';
    setTimeout(() => { live.textContent = msg; }, 40);
  };

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { t.hidden = true; }, 1600);
  }

  const fmtTime = (s) => `${Math.floor(s)}s`;
  const fmt = (n) => Number(n).toLocaleString();
  const skinHex = (skin) => (skin.body === 'rainbow' ? '#ffffff' : skin.body);
  const keyName = (action) => GE.keyLabel(GE.settings.keys[action]);
  const BUTTON_NAMES = { shield: 'Shield', dash: 'Dash', bomb: 'Bomb' };
  // "Press Space" on a keyboard, "Tap Shield" on a touch screen.
  const press = (action) => (GE.touchUI ? `Tap <b>${BUTTON_NAMES[action]}</b>` : `Press <kbd>${keyName(action)}</kbd>`);
  const modNames = (mods) => mods.map((m) => GE.MODIFIERS[m].name).join(' + ');

  /* --------------------------------------------------------------- settings */

  function applySettings() {
    const s = GE.settings, body = document.body.classList;
    body.toggle('reduced-motion', s.reducedMotion);
    body.toggle('crt-off', !s.crt);
    body.toggle('high-contrast', s.highContrast);
    body.toggle('touch', GE.touchUI);
    body.toggle('swap-sides', !!s.swapSides);
    body.toggle('big-buttons', !!s.bigButtons);
    body.toggle('ui-large', s.uiSize === 'large');
    body.toggle('ui-xl', s.uiSize === 'xl');
    const pal = GE.palette(), root = document.documentElement.style;
    root.setProperty('--c-player', skinHex(GE.meta.skin()));
    root.setProperty('--c-normal', pal.normal[0]);
    for (const key of ['homer', 'orbiter', 'dasher', 'splitter', 'spawner', 'mimic', 'boss', 'warn', 'shield', 'danger', 'safe']) {
      root.setProperty(`--c-${key}`, pal[key]);
    }
    for (const key in pal.power) root.setProperty(`--c-${key}`, pal.power[key]);
    GE.sfx.setVolume(s.volume);
    GE.saveSettings();
    renderKeys();
  }

  function renderKeys() {
    $('#kbd-shield').textContent = keyName('shield');
    $('#kbd-dash').textContent = keyName('dash');
    $('#kbd-bomb').textContent = keyName('bomb');
    $$('.bind').forEach((b) => {
      const a = b.dataset.action;
      b.textContent = binding === a ? 'Press a key…' : keyName(a);
      b.classList.toggle('listening', binding === a);
      b.setAttribute('aria-label', `${a} key: ${keyName(a)}. Press to change.`);
    });
    $('#controls').innerHTML = (GE.touchUI ? [
      ['Move', GE.settings.touchMove === 'follow' ? 'Touch where you want Byte to go'
        : `Joystick, ${GE.settings.swapSides ? 'right' : 'left'} side`],
      ['Shield · Dash · Bomb', `Buttons, bottom ${GE.settings.swapSides ? 'left' : 'right'}`],
      ['Power-up', 'Fly into it or tap it'],
      ['Pause', 'II button, top corner'],
    ] : [
      ['Move', '<kbd>WASD</kbd> <kbd>Arrows</kbd>'],
      ['Shield', `<kbd>${keyName('shield')}</kbd>`],
      ['Dash', `<kbd>${keyName('dash')}</kbd>`],
      ['Data bomb', `<kbd>${keyName('bomb')}</kbd>`],
      ['Power-up', 'Fly into it or click it'],
      ['Pause · Restart · Mute', '<kbd>P</kbd> <kbd>R</kbd> <kbd>M</kbd>'],
    ]).map(([a, b]) => `<li><span>${a}</span><span>${b}</span></li>`).join('');
  }

  function syncSettingsForm() {
    const s = GE.settings;
    $('#set-reduced').checked = s.reducedMotion;
    $('#set-crt').checked = s.crt;
    $('#set-contrast').checked = s.highContrast;
    $('#set-adaptive').checked = s.adaptive;
    $('#set-autodash').checked = s.autoDash;
    $('#set-blackout').checked = s.allowBlackout;
    $('#set-touchmove').value = s.touchMove;
    $('#set-swapsides').checked = !!s.swapSides;
    $('#set-bigbuttons').checked = !!s.bigButtons;
    $('#set-uisize').value = ['standard', 'large', 'xl'].includes(s.uiSize) ? s.uiSize : 'standard';
    $('#set-vibration').checked = !!s.vibration;
    $('#set-palette').value = s.palette;
    $('#set-speed').value = Math.round(s.gameSpeed * 100);
    $('#out-speed').textContent = Math.round(s.gameSpeed * 100) + '%';
    $('#set-volume').value = Math.round(s.volume * 100);
    $('#out-volume').textContent = Math.round(s.volume * 100) + '%';
    renderKeys();
  }

  function openSettings() {
    settingsReturnFocus = document.activeElement;
    pausedSettings = !screens.pause.hidden;
    syncSettingsForm();
    settingsEl.hidden = false;
    $('#set-reduced').focus();
  }

  function closeSettings() {
    binding = null;
    settingsEl.hidden = true;
    renderMenu();
    if (settingsReturnFocus && document.body.contains(settingsReturnFocus)) settingsReturnFocus.focus();
    else if (pausedSettings) focusPrimary(screens.pause);
  }

  function toggleMute() {
    const s = GE.settings;
    if (s.volume > 0) { savedVolume = s.volume; s.volume = 0; toast(GE.touchUI ? 'Sound off' : 'Sound off  ·  M to unmute'); GE.announce('Sound off'); }
    else { s.volume = savedVolume || 0.5; GE.sfx.unlock(); toast('Sound on'); GE.announce('Sound on'); }
    applySettings();
    syncSettingsForm();
  }

  // Remapping: the next key pressed is assigned. A key already in use swaps with the old one, so no action loses its key.
  function captureBind(e) {
    if (!binding) return false;
    e.preventDefault();
    e.stopPropagation();
    if (e.code === 'Escape') { binding = null; renderKeys(); $('#bind-help').textContent = 'Change cancelled.'; return true; }
    const code = GE.normKey(e.code);
    if (GE.RESERVED_KEYS.includes(code)) {
      $('#bind-help').textContent = `${GE.keyLabel(code)} is reserved. Try another key, or press Esc to cancel.`;
      GE.sfx.denied();
      return true;
    }
    const keys = GE.settings.keys, old = keys[binding];
    const other = Object.keys(keys).find((a) => a !== binding && keys[a] === code);
    if (other) keys[other] = old;
    keys[binding] = code;
    const msg = `${binding[0].toUpperCase() + binding.slice(1)} is now ${GE.keyLabel(code)}` + (other ? `. ${other[0].toUpperCase() + other.slice(1)} moved to ${GE.keyLabel(old)}.` : '.');
    $('#bind-help').textContent = msg;
    GE.announce(msg);
    const btn = document.querySelector(`.bind[data-action="${binding}"]`);
    binding = null;
    applySettings();
    if (btn) btn.focus();
    return true;
  }

  /* -------------------------------------------------------------------- menu */

  const ICONS = {
    normal: '<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="15" cy="16" r="8" fill="var(--c-normal)"/><rect x="25" y="8" width="3.5" height="3.5" fill="var(--c-normal)"/><rect x="4" y="21" width="3.5" height="3.5" fill="var(--c-normal)"/></svg>',
    homer: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M28 16 L7 27 L7 5Z" fill="var(--c-homer)"/><circle cx="13" cy="16" r="2.2" fill="#05050b"/></svg>',
    orbiter: '<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="12" fill="none" stroke="var(--c-orbiter)" stroke-width="1.4" stroke-dasharray="1.5 3"/><path d="M16 1 L22 7 L16 13 L10 7Z" fill="var(--c-orbiter)"/></svg>',
    dasher: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M29 16 L8 27 L14 16 L8 5Z" fill="var(--c-dasher)"/><path d="M1 16h6" stroke="var(--c-warn)" stroke-width="2.5" stroke-dasharray="2.5 2"/></svg>',
    splitter: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M14 6 A10 10 0 0 0 14 26Z" fill="var(--c-splitter)"/><path d="M18 6 A10 10 0 0 1 18 26Z" fill="var(--c-splitter)"/></svg>',
    spawner: '<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="10" y="10" width="12" height="12" fill="var(--c-spawner)" transform="rotate(20 16 16)"/><circle cx="16" cy="16" r="13" fill="none" stroke="var(--c-spawner)" stroke-width="2.2" stroke-dasharray="6.5 3.5"/></svg>',
    mimic: '<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="9" fill="none" stroke="var(--c-mimic)" stroke-width="3"/><circle cx="13" cy="14" r="2.6" fill="var(--c-mimic)"/></svg>',
    boss: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 2 L28 9 L28 23 L16 30 L4 23 L4 9Z" fill="var(--c-boss)"/><circle cx="16" cy="16" r="5" fill="#fff"/><circle cx="17" cy="16" r="2.4" fill="#05050b"/></svg>',
  };
  const EVENT_ICONS = {
    firewall: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 2v10M16 22v8" stroke="var(--c-danger)" stroke-width="4"/><path d="M16 12v10" stroke="var(--c-safe)" stroke-width="4" stroke-dasharray="2 2"/></svg>',
    blackout: '<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="2" y="2" width="28" height="28" rx="4" fill="#000" stroke="#555"/><circle cx="16" cy="16" r="7" fill="#1d2440"/></svg>',
    rain: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M8 4l-2 10M18 8l-2 10M26 2l-2 10M12 18l-2 10M23 18l-2 10" stroke="var(--c-danger)" stroke-width="3" stroke-linecap="round"/></svg>',
  };
  const PU_ICON = (key) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 L21 7 L21 17 L12 22 L3 17 L3 7Z" fill="none" stroke="var(--c-${key})" stroke-width="2.4"/></svg>`;

  function buildGuide() {
    $('#guide').innerHTML = Object.entries(GE.GLITCH_INFO).map(([key, g]) =>
      `<li>${ICONS[key]}<div><b>${g.name}</b><span>${g.desc}</span></div></li>`).join('');
    $('#guide-events').innerHTML = Object.entries(GE.EVENT_INFO).map(([key, e]) =>
      `<li>${EVENT_ICONS[key]}<div><b>${e.name}</b><span>${e.hint}</span></div></li>`).join('');
    $('#guide-power').innerHTML = Object.entries(GE.POWERUP_INFO).map(([key, p]) =>
      `<li title="${p.desc}">${PU_ICON(key)}<span><b>${p.name}</b></span></li>`).join('');
    $('#mods').innerHTML = Object.entries(GE.MODIFIERS).map(([id, m]) =>
      `<button class="mod" data-mod="${id}" aria-pressed="false" title="${m.desc}"><b>${m.name}</b><small>${m.desc} +${Math.round(m.bonus * 100)}%</small></button>`).join('');
  }

  // Purge corruption (only offered at max). Two-step confirm in place instead of a blocking dialog:
  // the first press arms the button, the second press purges; Cancel or a 5s timeout disarms it.
  let purgeArmed = false;
  function disarmPurge() {
    purgeArmed = false;
    clearTimeout(disarmPurge.timer);
    const b = $('#btn-purge');
    b.textContent = 'Purge corruption';
    b.classList.remove('armed');
    $('#btn-purge-cancel').hidden = true;
  }
  function purgeCorruption() {
    if (!purgeArmed) {
      purgeArmed = true;
      const b = $('#btn-purge');
      b.textContent = 'Confirm purge: set to 0';
      b.classList.add('armed');
      $('#btn-purge-cancel').hidden = false;
      GE.announce('Press again to reset corruption to 0, or Cancel.');
      disarmPurge.timer = setTimeout(disarmPurge, 5000);
      return;
    }
    disarmPurge();
    GE.data.corruption = 0;
    GE.saveData();
    renderMenu();
    toast('Corruption purged');
    GE.announce('Corruption purged. System stable.');
    $('#btn-play').focus();
  }

  function renderMenu() {
    const s = GE.settings, d = GE.data;
    $$('input[name=difficulty]').forEach((r) => { r.checked = r.value === s.difficulty; });
    const cfg = GE.DIFFICULTIES[s.difficulty];
    $('#diff-desc').textContent = `${cfg.desc} ${cfg.count} glitches at the start, at ${Math.round(cfg.speed * 100)}% speed.`;

    $$('.mod').forEach((b) => b.setAttribute('aria-pressed', String(s.mods.includes(b.dataset.mod))));
    const bonus = GE.meta.modBonus(s.mods);
    $('#mods-bonus').textContent = `x${bonus.toFixed(2)} score`;
    $('#mods-bonus').classList.toggle('on', bonus > 1);

    $('#corr-value').textContent = `${d.corruption} / ${CFG.MAX_CORRUPTION}`;
    $('#corr-bar').innerHTML = Array.from({ length: CFG.MAX_CORRUPTION }, (_, i) => `<i class="${i < d.corruption ? 'on' : ''}"></i>`).join('');
    const maxed = d.corruption >= CFG.MAX_CORRUPTION;
    $('#corr-desc').textContent = d.corruption === 0
      ? 'System stable. Each loss adds 1 glitch and 5% speed to your next run.'
      : maxed
        ? `System fully corrupted: +${d.corruption} glitches and ${d.corruption * 5}% speed. Escape once to reset it, or purge it now.`
        : `Past losses add ${d.corruption} glitch${d.corruption > 1 ? 'es' : ''} and ${d.corruption * 5}% speed. Escape once to reset it.`;
    $('#corr-purge').hidden = !maxed;
    if (!maxed) disarmPurge();

    $('#btn-play-label').textContent = d.tutorialDone ? 'Play' : 'Play (quick training first)';
    $('#btn-skip-training').hidden = d.tutorialDone;

    const daily = GE.meta.daily(), best = GE.meta.dailyBest();
    $('#daily-sub').textContent = `${modNames(daily.mods)}${best ? ` · best ${fmt(best)}` : ''}`;
    $('#daily-info').innerHTML = `Same seed and modifiers for everyone today (<b>${daily.key}</b>): <b>${modNames(daily.mods)}</b> on Medium. ` +
      (best ? `Your best today: <b>${fmt(best)}</b>.` : 'You have not played it yet.') +
      ' Daily runs do not change corruption.';

    const ol = $('#scores');
    if (!d.highScores.length) {
      ol.innerHTML = '<li class="empty">No runs yet. Your top five scores will show here.</li>';
    } else {
      ol.innerHTML = d.highScores.map((e, i) => {
        const speed = e.speed && e.speed < 1 ? ` · ${Math.round(e.speed * 100)}%` : '';
        const mods = e.mods && e.mods.length ? ` · ${e.mods.length} mod${e.mods.length > 1 ? 's' : ''}` : '';
        return `<li><span class="rank">${i + 1}</span><span class="pts">${fmt(e.score)}</span><span class="meta">${e.difficulty}${mods}${speed} · ${e.won ? 'escaped' : 'glitched'}</span></li>`;
      }).join('');
    }

    renderHangar();
    renderAwards();
    applySettings();
  }

  function renderHangar() {
    const cur = GE.meta.skin();
    $('#skins').innerHTML = GE.SKINS.map((sk) => {
      const ok = GE.meta.skinUnlocked(sk), sel = sk.id === cur.id;
      return `<button class="skin ${ok ? '' : 'locked'}" role="radio" aria-checked="${sel}" data-skin="${sk.id}" ${ok ? '' : 'aria-disabled="true"'}
        aria-label="${sk.name}${ok ? '' : ', locked: ' + sk.req}" tabindex="${sel ? 0 : -1}">
        <canvas width="72" height="72" data-skin="${sk.id}"></canvas>
        <b>${sk.name}</b><small>${ok ? (sel ? 'Selected' : 'Unlocked') : sk.req}</small></button>`;
    }).join('');
  }

  function renderAwards() {
    const ids = Object.keys(GE.ACHIEVEMENTS);
    $('#awards-count').textContent = `${GE.meta.count()}/${ids.length}`;
    $('#awards').innerHTML = ids.map((id) => {
      const a = GE.ACHIEVEMENTS[id], got = GE.meta.has(id);
      return `<li class="${got ? 'got' : ''}"><span class="ach-icon" aria-hidden="true">${got ? '★' : '☆'}</span><div><b>${a.name}</b><span>${a.desc}</span></div><span class="sr-only">${got ? 'Earned' : 'Not earned yet'}</span></li>`;
    }).join('');
  }

  function selectTab(id) {
    $$('[role=tab]').forEach((t) => {
      const on = t.id === id;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      $('#' + t.getAttribute('aria-controls')).hidden = !on;
    });
  }

  // Animated character previews (menu logo and hangar). The eyes follow the pointer.
  const pointer = { x: 0, y: 0 };
  let previewRaf = 0;
  function previewLoop(now) {
    if (screens.menu.hidden) { previewRaf = 0; return; }
    const t = now / 1000, st = GE.settings;
    const blink = (t % 4) < 0.14 ? 1 - Math.abs((t % 4) / 0.07 - 1) : 0;
    const draw = (c, skin, scale, expr) => {
      const g = c.getContext('2d'), r = c.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(r.width * dpr));
      if (c.width !== w) { c.width = w; c.height = w; }
      g.setTransform(c.width / 72, 0, 0, c.width / 72, 0, 0);
      g.clearRect(0, 0, 72, 72);
      let look = { x: 0, y: 0 };
      if (r.width) {
        const dx = pointer.x - (r.left + r.width / 2), dy = pointer.y - (r.top + r.height / 2), d = Math.hypot(dx, dy) || 1;
        const f = Math.min(1, d / 200);
        look = { x: (dx / d) * f, y: (dy / d) * f };
      }
      const bob = st.reducedMotion ? 0 : Math.sin(t * 2.2 + scale) * 2;
      GE.drawCharacter(g, {
        x: 36, y: 42 + bob, skin, time: t, scale, look, expr, blink,
        halo: { x: st.reducedMotion ? 0 : Math.sin(t * 2.2) * 2, y: 0 },
        haloColor: GE.palette().shield, thrust: 0.25, highContrast: st.highContrast,
      });
    };
    draw($('#menu-hero'), GE.meta.skin(), 1.7, 'neutral');
    $$('#skins canvas').forEach((c) => {
      const sk = GE.SKINS.find((s) => s.id === c.dataset.skin);
      const ok = GE.meta.skinUnlocked(sk);
      const g = c.getContext('2d');
      g.save();
      if (!ok) g.globalAlpha = 0.25;
      draw(c, sk, 1.35, ok ? (sk.id === GE.meta.skin().id ? 'happy' : 'neutral') : 'worried');
      g.restore();
    });
    previewRaf = requestAnimationFrame(previewLoop);
  }

  function showMenu() {
    setInRun(false);
    if (GE.ui_showUpdateIfReady) GE.ui_showUpdateIfReady();
    startedUpright = false;
    hud.hidden = true;
    hint.hidden = true;
    touchControls.hidden = true;
    $('#banner').hidden = true;
    renderMenu();
    showScreen('menu');
    focusPrimary(screens.menu);
    if (!previewRaf) previewRaf = requestAnimationFrame(previewLoop);
  }

  function play() {
    GE.sfx.unlock();
    if (!GE.data.tutorialDone) GE.game.startTutorial();
    else GE.game.startRun();
  }

  function skipTraining() {
    GE.data.tutorialDone = true;
    GE.saveData();
    GE.sfx.unlock();
    GE.game.startRun();
  }

  /* --------------------------------------------------------------------- HUD */

  const H = {
    hp: $('#hud-hp'), time: $('#hud-time'), timeLabel: $('#hud-time-label'), timebar: $('#hud-timebar'),
    timeBlock: $('#hud-time-block'), score: $('#hud-score'), mult: $('#hud-mult'), best: $('#hud-best'),
    bestLabel: $('#hud-best-label'), mods: $('#hud-mods'),
    boss: $('#hud-boss'), bossFill: $('#hud-boss-fill'),
    effects: $('#hud-effects'), combo: $('#hud-combo'),
    banner: $('#banner'), bannerTitle: $('#banner-title'), bannerText: $('#banner-text'), bannerBar: $('#banner-bar'),
  };
  const meters = ['shield', 'dash', 'bomb'].reduce((o, k) => {
    o[k] = { el: $(`#hud-${k}`), fill: $(`#hud-${k}-fill`), label: $(`#hud-${k}-label`) };
    return o;
  }, {});
  let cache = {};
  function put(key, fn, value) {
    if (cache[key] === value) return;
    cache[key] = value;
    fn(value);
  }

  // Event banners run on game time, so they freeze while paused and match the warning the game is drawing.
  let bannerState = null, lastGridT = 0;
  function banner(title, text, kind, dur) {
    bannerState = { left: dur, dur };
    H.bannerTitle.textContent = title;
    H.bannerText.textContent = text;
    H.banner.className = 'banner ' + (kind || 'info');
    H.banner.hidden = false;
    H.bannerBar.style.width = '100%';
  }

  function tickBanner(S) {
    const dt = Math.max(0, Math.min(0.1, S.gridT - lastGridT));
    lastGridT = S.gridT;
    if (!bannerState) return;
    bannerState.left -= dt;
    H.bannerBar.style.width = Math.max(0, (bannerState.left / bannerState.dur) * 100) + '%';
    if (bannerState.left <= 0) { bannerState = null; H.banner.hidden = true; }
  }

  function showGame(tutorial) {
    $('#update-bar').hidden = true; // never cover a run; it comes back at the next menu or pause
    cache = {};
    bannerState = null;
    H.banner.hidden = true;
    lastGridT = GE.state.gridT;
    showScreen(null);
    hud.hidden = false;
    hint.hidden = !tutorial;
    touchControls.hidden = !GE.touchUI;
    hud.classList.toggle('training', tutorial);
    setInRun(true);
    if (GE.touchUI && portraitMQ.matches) {
      startedUpright = true;
      $('#rotate-sub').textContent = 'Your run starts as soon as you turn it.';
      setTimeout(() => GE.game.pause(), 0);
    }
    const S = GE.state;
    const best = S.daily ? GE.meta.dailyBest() : (GE.data.highScores[0] ? GE.data.highScores[0].score : 0);
    H.best.textContent = fmt(best);
    H.bestLabel.textContent = S.daily ? 'Daily best' : 'Best';
    H.mods.innerHTML = (S.daily ? ['<li class="daily">Daily</li>'] : [])
      .concat(S.mods.map((m) => `<li title="${GE.MODIFIERS[m].desc}">${GE.MODIFIERS[m].name}</li>`)).join('');
    renderKeys();
  }

  const touchBtns = ['shield', 'dash', 'bomb'].reduce((o, k) => { o[k] = $('#touch-' + k); return o; }, {});
  function setMeter(key, state, fill, label) {
    const m = meters[key];
    const tb = touchBtns[key];
    if (tb && GE.touchUI) {
      // The on-screen button doubles as its own cooldown meter: the ring fills as it recharges.
      put(key + 'TS', (v) => { tb.className = 'touch-btn ' + (key === 'shield' ? 'big ' : '') + v; }, state);
      put(key + 'TF', (v) => { tb.style.setProperty('--p', v); }, Math.round(fill * 100));
      put(key + 'TL', (v) => { tb.querySelector('small').textContent = v; }, label === 'READY' ? '' : label.replace(' shards', ''));
    }
    put(key + 'S', (v) => { m.el.className = 'meter-block ' + v; }, state);
    put(key + 'F', (v) => { m.fill.style.width = v + '%'; }, Math.round(fill * 100));
    put(key + 'L', (v) => { m.label.textContent = v; }, label);
  }

  function updateHUD(S) {
    const training = S.mode === 'tutorial';
    tickBanner(S);
    put('hp', (v) => {
      H.hp.innerHTML = Array.from({ length: S.maxHp }, (_, i) => `<span class="pip ${i < v ? 'on' : ''}"></span>`).join('');
      H.hp.classList.toggle('critical', v === 1);
      H.hp.setAttribute('aria-label', `Integrity ${v} of ${S.maxHp}`);
    }, S.hp);

    const left = Math.max(0, CFG.WIN_TIME - S.t);
    let label, time;
    if (training) { label = 'Training'; time = '--'; }
    else if (S.portal) { label = 'Exit open · escape bonus'; time = '+' + Math.max(0, Math.round(300 - S.escapeT * 25)); }
    else { label = `Phase ${S.phase + 1} · ${GE.PHASES[S.phase].name}`; time = Math.ceil(left); }
    put('time', (v) => { H.time.textContent = v; }, time);
    put('timeLabel', (v) => { H.timeLabel.textContent = v; }, label);
    put('timebar', (v) => { H.timebar.style.width = v + '%'; }, training ? 0 : Math.min(100, Math.round((S.t / CFG.WIN_TIME) * 1000) / 10));
    put('urgent', (v) => H.timeBlock.classList.toggle('urgent', v), !training && !S.portal && left <= 10);
    put('exit', (v) => H.timeBlock.classList.toggle('exit', v), !!S.portal);

    const b = S.boss && S.boss.spawnT <= 0 ? S.boss : null;
    put('boss', (v) => { H.boss.hidden = !v; }, !!b);
    if (b) put('bossF', (v) => { H.bossFill.style.width = v + '%'; }, Math.round((b.hp / b.maxHp) * 100));

    put('score', (v) => { H.score.textContent = fmt(v); }, Math.floor(S.score));
    put('mult', (v) => { H.mult.hidden = v === 0; H.mult.textContent = `x2 · ${v}s`; }, Math.ceil(S.effects.mult));

    if (S.shieldT > 0) setMeter('shield', 'active', S.shieldT / CFG.SHIELD_DURATION, 'ACTIVE');
    else if (S.shieldCd > 0) setMeter('shield', 'charging' + (S.denied.shield > 0 ? ' denied' : ''), 1 - S.shieldCd / S.shieldCdMax, `${S.shieldCd.toFixed(1)}s`);
    else setMeter('shield', 'ready', 1, 'READY');

    if (S.dashCd > 0) setMeter('dash', 'charging' + (S.denied.dash > 0 ? ' denied' : ''), 1 - S.dashCd / S.dashCdMax, `${S.dashCd.toFixed(1)}s`);
    else setMeter('dash', 'ready' + (GE.settings.autoDash ? ' auto' : ''), 1, GE.settings.autoDash ? 'AUTO' : 'READY');

    const full = S.bombShards >= CFG.SHARDS_FOR_BOMB;
    setMeter('bomb', (full ? 'ready' : 'charging') + (S.denied.bomb > 0 ? ' denied' : ''), S.bombShards / CFG.SHARDS_FOR_BOMB,
      full ? 'READY' : `${S.bombShards} / ${CFG.SHARDS_FOR_BOMB} shards`);

    const fx = [];
    if (S.effects.warp > 0) fx.push(['warp', 'Time Warp', S.effects.warp / CFG.WARP_TIME]);
    if (S.effects.mult > 0) fx.push(['mult', 'Score x2', S.effects.mult / CFG.MULT_TIME]);
    put('fx', () => {
      H.effects.innerHTML = fx.map(([key, name, f]) =>
        `<li class="fx" style="--c:var(--c-${key})"><span>${name}</span><i style="width:${Math.round(f * 100)}%"></i></li>`).join('');
    }, fx.map((f) => f[0] + Math.round(f[2] * 50)).join('|'));

    put('combo', (v) => { H.combo.hidden = !v; H.combo.textContent = v ? `COMBO x${v}` : ''; }, S.comboT > 0 && S.combo > 1 ? S.combo : 0);
  }

  // Achievement toasts queue up, so two unlocks at once are both readable.
  const achQueue = [];
  let achBusy = false;
  function achievement(id) {
    achQueue.push(id);
    GE.announce(`Achievement unlocked: ${GE.ACHIEVEMENTS[id].name}.`);
    if (!achBusy) nextAch();
  }
  function nextAch() {
    const el = $('#ach-toast'), id = achQueue.shift();
    if (!id) { achBusy = false; el.hidden = true; return; }
    achBusy = true;
    $('#ach-name').textContent = GE.ACHIEVEMENTS[id].name;
    el.hidden = false;
    setTimeout(nextAch, 2600);
  }

  /* ---------------------------------------------------------------- tutorial */

  function tutorialStep(i, total, html, final) {
    $('#tut-step').textContent = final ? 'Training complete' : `Training ${i + 1} of ${total - 1}`;
    $('#tut-dots').innerHTML = Array.from({ length: total - 1 }, (_, j) => `<i class="${j < i || final ? 'done' : j === i ? 'now' : ''}"></i>`).join('');
    $('#tut-text').innerHTML = html;
    $('#btn-tut-start').hidden = !final;
    $('#btn-tut-skip').hidden = !!final;
    if (final) $('#btn-tut-start').focus({ preventScroll: true });
  }

  /* -------------------------------------------------------------------- pause */

  function showPause() {
    showScreen('pause');
    touchControls.hidden = true;
    focusPrimary(screens.pause);
  }

  function hidePause() {
    showScreen(null);
    touchControls.hidden = !GE.touchUI;
  }

  /* --------------------------------------------------------------- run report */

  const TIP_BY_TYPE = {
    dasher: 'Dashers caused most of your hits. When the orange line appears, move <b>sideways</b> out of it, or dash through it.',
    homer: 'Seekers wore you down. They turn slowly, so circle them in wide arcs and stay out of corners.',
    normal: 'Static glitches move at random and can blink short distances. Leave them a little extra room.',
    orbiter: 'Orbiters stick to their dotted path. Read the circle and cross it right after one passes.',
    splitter: 'Splitters break into two fast pieces when you shield them. Back off right after you hit one.',
    spawner: 'A Nest hit you. Shield into Nests early, before they fill the screen.',
    mimic: 'Mimics mirror your position. If you move toward the center, they move toward the center too. Stay near the edges.',
    boss: 'The Kernel rammed you. It is slow, so keep your distance and only go in with a shield.',
    firewall: 'The Firewall caught you. During the warning, line up with the <b>green gap</b>, or dash through the wall just as it reaches you.',
    packet: 'Packet Rain hit you. Packets fall almost straight down, so keep moving sideways.',
    kernelshot: 'Kernel shots hit you. The orange ring that shrinks around the Kernel means a volley is coming. Move into the gaps between shots.',
  };

  function buildTips(S) {
    const st = S.stats, tips = [];
    if (S.result.won && st.hits === 0) tips.push('Perfect run. Try a harder difficulty, or turn on a modifier for a bigger score bonus.');
    const worst = Object.entries(st.hitsBy).sort((a, b) => b[1] - a[1])[0];
    if (worst && worst[1] > 0 && TIP_BY_TYPE[worst[0]]) tips.push(TIP_BY_TYPE[worst[0]]);
    if (st.dashes === 0) tips.push(`You never dashed. ${press('dash')} to burst forward. You can't be hurt mid-dash.`);
    if (st.shields === 0) tips.push(`You never used your shield. ${press('shield')} to destroy anything you touch for 2.5 seconds.`);
    else if (st.parries === 0) tips.push('Shield <b>just before</b> something hits you to land a Perfect Parry. It recharges your shield almost instantly.');
    if (st.bombs === 0 && st.shards >= CFG.SHARDS_FOR_BOMB) tips.push(`Your data bomb was charged, but you never used it. ${press('bomb')} to clear the screen.`);
    if (!S.result.won && S.phase === 2 && !S.bossDefeated) tips.push('The Kernel splits off Splitters when you shield it. Save a Purge or a data bomb for it, because these deal 2 damage.');
    if (st.powerupsSpawned > 0 && st.powerups === 0) tips.push('Every power-up expired. The ring around each one shows how long it has left.');
    if (tips.length === 0) tips.push('Solid run. Close-call combos and Perfect Parries are the fastest way to climb the leaderboard.');
    return tips.slice(0, 3);
  }

  function statRows(S) {
    const st = S.stats, r = S.result, a = S.assist;
    let adaptive = 'Off';
    if (GE.settings.adaptive) {
      const parts = [];
      if (a.eased) parts.push(`Eased ${a.eased}x`);
      if (a.raised) parts.push(`Raised ${a.raised}x`);
      adaptive = parts.length ? parts.join(' · ') : 'No changes';
    }
    const kernel = S.bossDefeated ? 'Destroyed' : S.phase === 2 ? (r.won ? 'Survived' : 'Not defeated') : 'Not reached';
    return [
      ['Reached', r.won ? `Exit · ${fmtTime(CFG.WIN_TIME + S.escapeT)}` : `Phase ${S.phase + 1} · ${fmtTime(S.t)}`],
      ['Kernel', kernel],
      ['Hits taken', st.hits],
      ['Glitches destroyed', st.destroyed],
      ['Close calls', st.nearMisses + (st.bestCombo > 1 ? ` (best x${st.bestCombo})` : '')],
      ['Perfect parries', `${st.parries} of ${st.shields} shields`],
      ['Dashes', st.dashes],
      ['Shards · bombs', `${st.shards} · ${st.bombs}`],
      ['Power-ups', `${st.powerups} of ${st.powerupsSpawned}`],
      ['Modifiers', S.mods.length ? `${modNames(S.mods)} (x${S.modBonus.toFixed(2)})` : 'None'],
      S.daily ? ['Daily challenge', S.dailyKey] : ['Corruption', `${r.prevCorr} → ${r.newCorr}`],
      ['Adaptive difficulty', adaptive],
    ];
  }

  function countUp(el, to) {
    if (GE.settings.reducedMotion) { el.textContent = fmt(to); return; }
    const start = performance.now(), dur = 900;
    (function step(now) {
      const f = Math.min(1, (now - start) / dur), e = 1 - Math.pow(1 - f, 3);
      el.textContent = fmt(Math.round(to * e));
      if (f < 1) requestAnimationFrame(step);
    })(start);
  }

  function drawTimeline(S) {
    const c = $('#timeline');
    const rect = c.getBoundingClientRect();
    if (!rect.width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.round(rect.width * dpr);
    c.height = Math.round(rect.height * dpr);
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = rect.width, h = rect.height, pal = GE.palette(), col = skinHex(GE.meta.skin());
    const pad = { l: 10, r: 10, t: 14, b: 20 };
    const endT = S.result.won ? CFG.WIN_TIME + S.escapeT : S.t;
    const T = Math.max(CFG.WIN_TIME, Math.ceil(endT)), pts = S.timeline;
    const maxG = Math.max(5, ...pts.map((p) => p.glitches));
    const X = (t) => pad.l + (t / T) * (w - pad.l - pad.r);
    const Y = (v) => h - pad.b - (v / maxG) * (h - pad.t - pad.b);

    // Phase bands.
    const bands = [[0, 30, 'BOOT'], [30, 60, 'STORM'], [60, 90, 'KERNEL PANIC'], [90, T, 'EXIT']];
    g.font = '700 9px ui-monospace, Menlo, monospace';
    bands.forEach(([a, b, name], i) => {
      if (b <= a) return;
      g.fillStyle = i % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(255,255,255,0.01)';
      if (i === 3) g.fillStyle = 'rgba(124,255,107,0.08)';
      g.fillRect(X(a), pad.t, X(b) - X(a), h - pad.t - pad.b);
      g.fillStyle = 'rgba(200,215,240,0.4)';
      g.textAlign = 'left';
      if (X(b) - X(a) > 30) g.fillText(name, X(a) + 4, pad.t + 10);
    });

    g.font = '10px ui-monospace, Menlo, monospace';
    for (let t = 0; t <= T; t += 15) {
      g.fillStyle = 'rgba(200,215,240,0.55)';
      g.textAlign = t === 0 ? 'left' : t + 15 > T ? 'right' : 'center';
      g.fillText(t + 's', X(t), h - 6);
    }

    for (const e of S.log.events) {
      const x = X(e.t + CFG.EVENT_WARN);
      g.fillStyle = 'rgba(255,159,28,0.18)';
      g.fillRect(x, pad.t, X(e.t + CFG.EVENT_WARN + 6) - x, h - pad.t - pad.b);
      g.fillStyle = pal.warn;
      g.fillRect(x - 3, h - pad.b - 3, 6, 6);
    }

    if (pts.length > 1) {
      const grad = g.createLinearGradient(0, pad.t, 0, h - pad.b);
      grad.addColorStop(0, col + '66');
      grad.addColorStop(1, col + '05');
      g.beginPath();
      g.moveTo(X(pts[0].t), Y(0));
      pts.forEach((p) => g.lineTo(X(p.t), Y(p.glitches)));
      g.lineTo(X(pts[pts.length - 1].t), Y(0));
      g.closePath();
      g.fillStyle = grad;
      g.fill();
      g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(X(p.t), Y(p.glitches)) : g.moveTo(X(p.t), Y(p.glitches))));
      g.strokeStyle = col;
      g.lineWidth = 1.5;
      g.stroke();
    }

    g.strokeStyle = S.result.won ? '#7cff6b' : '#ff3864';
    g.setLineDash([3, 3]);
    g.beginPath(); g.moveTo(X(endT), pad.t); g.lineTo(X(endT), h - pad.b); g.stroke();
    g.setLineDash([]);

    for (const e of S.log.hits) {
      const x = X(e.t);
      g.fillStyle = '#ff3864';
      g.beginPath(); g.moveTo(x - 5, pad.t - 8); g.lineTo(x + 5, pad.t - 8); g.lineTo(x, pad.t); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(255,56,100,0.35)';
      g.beginPath(); g.moveTo(x, pad.t); g.lineTo(x, h - pad.b); g.stroke();
    }
    for (const e of S.log.powers) {
      g.fillStyle = pal.power[e.type];
      g.beginPath(); g.arc(X(e.t), h - pad.b, 4, 0, Math.PI * 2); g.fill();
    }

    const hits = S.log.hits.length, pu = S.log.powers.length, ev = S.log.events.map((e) => GE.EVENT_INFO[e.type].name).join(', ');
    c.setAttribute('aria-label', `Run timeline: up to ${maxG} glitches on screen, ${hits} hit${hits === 1 ? '' : 's'} taken, ${pu} power-up${pu === 1 ? '' : 's'} collected${ev ? ', storm events: ' + ev : ''}. The run ended at ${fmtTime(endT)}.`);
  }

  let lastReport = '';
  function buildReport(S, tips) {
    const r = S.result, st = S.stats;
    const by = Object.entries(st.hitsBy).filter(([, n]) => n).map(([t, n]) => `${t} ${n}`).join(', ') || 'none';
    const curve = S.timeline.filter((p) => p.t % 10 === 0).map((p) => `${p.t}s:${p.glitches}`).join('  ');
    const rows = statRows(S).map(([k, v]) => `${(k + ':').padEnd(22)}${String(v).replace(/<[^>]+>/g, '')}`);
    return [
      '========================================',
      'GLITCH ESCAPE: RUN REPORT',
      '========================================',
      `Date/time:            ${new Date().toLocaleString()}`,
      `Result:               ${r.won ? 'ESCAPED' : 'GLITCHED'}${S.daily ? ' (daily challenge ' + S.dailyKey + ')' : ''}`,
      `Difficulty:           ${S.diff}`,
      `Game speed:           ${Math.round(GE.settings.gameSpeed * 100)}%`,
      `Final score:          ${r.entry.score}${r.isBest ? '  (new best)' : ''}`,
      '',
      'PERFORMANCE',
      '-----------',
      ...rows,
      `Hits by source:       ${by}`,
      `Storm events:         ${S.log.events.map((e) => `${GE.EVENT_INFO[e.type].name} @${Math.round(e.t)}s`).join(', ') || 'none'}`,
      `Achievements:         ${S.newAch.map((id) => GE.ACHIEVEMENTS[id].name).join(', ') || 'none'}`,
      '',
      'GLITCHES ON SCREEN OVER TIME',
      '----------------------------',
      curve,
      '',
      'COACHING TIPS',
      '-------------',
      ...tips.map((t) => '- ' + t.replace(/<[^>]+>/g, '')),
      '',
      `Games played: ${GE.data.gamesPlayed}`,
    ].join('\n');
  }

  function showOver(S) {
    const r = S.result, st = S.stats;
    setInRun(false);
    if (GE.ui_showUpdateIfReady) GE.ui_showUpdateIfReady();
    startedUpright = false;
    hud.hidden = true;
    hint.hidden = true;
    touchControls.hidden = true;
    H.banner.hidden = true;
    bannerState = null;
    const speed = GE.settings.gameSpeed < 1 ? ` · ${Math.round(GE.settings.gameSpeed * 100)}% speed` : '';
    $('#over-eyebrow').textContent = `${S.daily ? 'Daily challenge ' + S.dailyKey : 'Run report'} · ${S.diff}${speed}`;
    $('#over-title').textContent = r.won ? 'Escaped' : 'Glitched';
    screens.over.classList.toggle('won', r.won);
    screens.over.classList.toggle('lost', !r.won);
    let sub;
    if (r.won) {
      sub = st.hits === 0 ? 'Flawless escape. You did not take a single hit.' : 'Byte made it through the exit portal.';
      if (S.escapeBonus) sub += ` Escape bonus +${fmt(S.escapeBonus)}.`;
      if (!S.daily) sub += ' Corruption is reset to 0.';
    } else {
      sub = `The glitches overwhelmed Byte in phase ${S.phase + 1} (${GE.PHASES[S.phase].name}) after ${fmtTime(S.t)}.`;
      if (!S.daily) sub += ' Corruption went up by 1.';
    }
    $('#over-sub').textContent = sub;
    $('#over-best').hidden = !r.isBest;
    $('#over-best').textContent = S.daily ? 'New daily best' : 'New high score';
    const ach = $('#over-ach');
    ach.hidden = !S.newAch.length;
    ach.innerHTML = S.newAch.map((id) => `<li><span aria-hidden="true">★</span> ${GE.ACHIEVEMENTS[id].name}</li>`).join('');
    $('#over-stats').innerHTML = statRows(S).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
    const tips = buildTips(S);
    $('#over-tips').innerHTML = tips.map((t) => `<li>${t}</li>`).join('');
    lastReport = buildReport(S, tips);

    showScreen('over');
    countUp($('#over-score'), r.entry.score);
    requestAnimationFrame(() => drawTimeline(S));
    focusPrimary(screens.over);
  }

  function downloadReport() {
    const blob = new Blob([lastReport], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `glitch-escape-run-${GE.data.gamesPlayed}.txt`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
    toast('Run report downloaded');
  }

  /* ------------------------------------------------------------------ events */

  function bind() {
    const again = () => GE.game.startRun({ daily: GE.state.daily });
    $('#btn-play').addEventListener('click', play);
    $('#btn-skip-training').addEventListener('click', skipTraining);
    $('#btn-daily').addEventListener('click', () => { GE.sfx.unlock(); GE.game.startRun({ daily: true }); });
    $('#btn-tutorial').addEventListener('click', () => GE.game.startTutorial());
    $('#btn-settings').addEventListener('click', openSettings);
    $('#btn-purge').addEventListener('click', purgeCorruption);
    $('#btn-purge-cancel').addEventListener('click', () => { disarmPurge(); $('#btn-purge').focus(); });
    $$('input[name=difficulty]').forEach((r) => r.addEventListener('change', () => {
      GE.settings.difficulty = r.value;
      GE.saveSettings();
      renderMenu();
    }));
    $('#mods').addEventListener('click', (e) => {
      const b = e.target.closest('.mod');
      if (!b) return;
      const id = b.dataset.mod, mods = GE.settings.mods;
      const i = mods.indexOf(id);
      if (i >= 0) mods.splice(i, 1); else mods.push(id);
      GE.saveSettings();
      renderMenu();
      GE.announce(`${GE.MODIFIERS[id].name} ${i >= 0 ? 'off' : 'on'}. Score multiplier ${GE.meta.modBonus(mods).toFixed(2)}.`);
    });

    // Tabs follow the WAI-ARIA tabs pattern: arrow keys move between tabs.
    const tabs = $$('[role=tab]');
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => selectTab(t.id));
      t.addEventListener('keydown', (e) => {
        let j = null;
        if (e.key === 'ArrowRight') j = (i + 1) % tabs.length;
        if (e.key === 'ArrowLeft') j = (i - 1 + tabs.length) % tabs.length;
        if (e.key === 'Home') j = 0;
        if (e.key === 'End') j = tabs.length - 1;
        if (j == null) return;
        e.preventDefault();
        selectTab(tabs[j].id);
        tabs[j].focus();
      });
    });

    $('#skins').addEventListener('click', (e) => {
      const b = e.target.closest('.skin');
      if (!b) return;
      const sk = GE.SKINS.find((s) => s.id === b.dataset.skin);
      if (!GE.meta.skinUnlocked(sk)) { toast(`Locked: ${sk.req}`); GE.sfx.denied(); return; }
      GE.data.skin = sk.id;
      GE.saveData();
      GE.sfx.power();
      renderMenu();
      const nb = document.querySelector(`.skin[data-skin="${sk.id}"]`);
      if (nb) nb.focus();
      GE.announce(`${sk.name} selected.`);
    });
    $('#skins').addEventListener('keydown', (e) => {
      if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
      e.preventDefault();
      const items = $$('.skin'), i = items.indexOf(document.activeElement);
      const j = (i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items.forEach((b, n) => { b.tabIndex = n === j ? 0 : -1; });
      items[j].focus();
    });
    window.addEventListener('pointermove', (e) => { pointer.x = e.clientX; pointer.y = e.clientY; });

    $('#btn-tut-skip').addEventListener('click', () => GE.game.finishTutorial());
    $('#btn-tut-start').addEventListener('click', () => GE.game.finishTutorial());

    $('#btn-resume').addEventListener('click', () => GE.game.resume());
    $('#btn-restart').addEventListener('click', again);
    $('#btn-pause-settings').addEventListener('click', openSettings);
    $('#btn-quit').addEventListener('click', () => GE.game.toMenu());
    $('#btn-hud-pause').addEventListener('click', () => GE.game.togglePause());

    $('#btn-again').addEventListener('click', again);
    $('#btn-menu').addEventListener('click', () => GE.game.toMenu());
    $('#btn-download').addEventListener('click', downloadReport);

    const touch = (id, fn) => $(id).addEventListener('pointerdown', (e) => { e.preventDefault(); fn(); });
    touch('#touch-shield', () => GE.game.activateShield());
    touch('#touch-dash', () => GE.game.doDash());
    touch('#touch-bomb', () => GE.game.detonateBomb());

    $('#btn-settings-close').addEventListener('click', closeSettings);
    settingsEl.addEventListener('click', (e) => { if (e.target === settingsEl) closeSettings(); });
    const bindCheck = (id, key) => $(id).addEventListener('change', (e) => { GE.settings[key] = e.target.checked; applySettings(); });
    bindCheck('#set-reduced', 'reducedMotion');
    bindCheck('#set-crt', 'crt');
    bindCheck('#set-contrast', 'highContrast');
    bindCheck('#set-adaptive', 'adaptive');
    bindCheck('#set-autodash', 'autoDash');
    bindCheck('#set-blackout', 'allowBlackout');
    bindCheck('#set-swapsides', 'swapSides');
    bindCheck('#set-bigbuttons', 'bigButtons');
    bindCheck('#set-vibration', 'vibration');
    $('#set-touchmove').addEventListener('change', (e) => { GE.settings.touchMove = e.target.value; applySettings(); });
    $('#set-uisize').addEventListener('change', (e) => { GE.settings.uiSize = e.target.value; applySettings(); });
    $('#set-vibration').closest('.setting').hidden = !GE.canVibrate;

    // Full screen hides the browser bars on Android and iPad (iPhone Safari does not allow it;
    // adding the game to the home screen does the same job there).
    const fsBtn = $('#btn-fullscreen');
    const root = document.documentElement;
    const fsSupported = !!(root.requestFullscreen || root.webkitRequestFullscreen);
    const isFs = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
    const syncFs = () => {
      fsBtn.hidden = !fsSupported || !GE.touchUI || document.body.classList.contains('installed');
      fsBtn.setAttribute('aria-pressed', String(isFs()));
      fsBtn.querySelector('span').textContent = isFs() ? 'Exit full screen' : 'Full screen';
    };
    fsBtn.addEventListener('click', async () => {
      try {
        if (isFs()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
        else {
          await (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
          if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
        }
      } catch (err) { toast('Full screen is not available here.'); }
      syncFs();
    });
    // ----- Install as an app -----
    // Chrome, Edge and Android offer a real install prompt. iPhone, iPad and Safari on Mac don't,
    // so there the button opens short instructions instead. Once installed, both buttons hide.
    const installBtn = $('#btn-install'), installHelp = $('#install-help');
    const ua = navigator.userAgent;
    const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isMacSafari = !isIOS && /Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg|Firefox/.test(ua);
    const installed = () => window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone === true;
    let installEvent = null;
    const syncInstall = () => {
      const done = installed();
      document.body.classList.toggle('installed', done);
      installBtn.hidden = done || !(installEvent || isIOS || isMacSafari);
      if (done) fsBtn.hidden = true;
    };
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; syncInstall(); });
    window.addEventListener('appinstalled', () => { installEvent = null; syncInstall(); toast('Installed. Look for Glitch Escape with your other apps.'); });
    installBtn.addEventListener('click', async () => {
      if (installEvent) {
        installEvent.prompt();
        try { await installEvent.userChoice; } catch (err) { /* ignored */ }
        installEvent = null;
        syncInstall();
        return;
      }
      const steps = isIOS
        ? ['Open this page in <b>Safari</b>.', 'Tap the <b>Share</b> button (the square with an arrow pointing up).', 'Tap <b>Add to Home Screen</b>, then <b>Add</b>.']
        : ['In the menu bar, choose <b>File</b>.', 'Choose <b>Add to Dock</b>, then <b>Add</b>.'];
      $('#install-steps').innerHTML = steps.map((s) => `<li>${s}</li>`).join('');
      installHelp.hidden = false;
      $('#btn-install-close').focus({ preventScroll: true });
    });
    const closeInstallHelp = () => { installHelp.hidden = true; installBtn.focus({ preventScroll: true }); };
    $('#btn-install-close').addEventListener('click', closeInstallHelp);
    installHelp.addEventListener('click', (e) => { if (e.target === installHelp) closeInstallHelp(); });
    installHelp.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeInstallHelp(); } });
    syncInstall();

    // Save the game for offline play. Only works on a real site (https or localhost).
    // When a new version is pushed, players who have the game open (or installed) get a small
    // "update available" bar with a one-tap update. It never interrupts a run: if one is going,
    // the bar waits for the menu or the run report, since updating reloads the game.
    const updateBar = $('#update-bar');
    let updateReady = false;
    const canShowUpdate = () => ['menu', 'over'].includes(GE.state.mode);
    const showUpdate = () => { if (updateReady && canShowUpdate()) updateBar.hidden = false; };
    GE.ui_showUpdateIfReady = showUpdate;
    $('#btn-update').addEventListener('click', () => { updateBar.hidden = true; location.reload(); });
    $('#btn-update-later').addEventListener('click', () => { updateReady = false; updateBar.hidden = true; });

    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      const hadController = !!navigator.serviceWorker.controller; // false on the very first visit
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js').then((reg) => {
          reg.addEventListener('updatefound', () => {
            const sw = reg.installing;
            if (!sw || !hadController) return; // first install, nothing to update from
            sw.addEventListener('statechange', () => {
              if (sw.state === 'activated') { updateReady = true; showUpdate(); }
            });
          });
          // Check for a new version now and then, and whenever the game comes back to the front.
          const check = () => { reg.update().catch(() => {}); };
          setInterval(check, 5 * 60 * 1000);
          document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
        }).catch(() => {});
      });
    }

    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);
    syncFs();

    // During a run, turning a touch device upright shows the "turn your device" screen and pauses,
    // so a quick turn never costs a run. A run that was started upright begins once it is turned.
    const onTurn = () => {
      const mode = GE.state.mode;
      if (portraitMQ.matches && GE.touchUI && (mode === 'playing' || mode === 'tutorial')) {
        $('#rotate-sub').textContent = 'Your run is paused. Turn it back to keep playing.';
        GE.game.pause();
      } else if (!portraitMQ.matches && startedUpright) {
        startedUpright = false;
        // The run was set up while upright; size the field to the sideways screen before it begins.
        if (mode === 'paused' && GE.state.t < 0.05) setTimeout(() => { GE.game.fitField(true); GE.game.resume(); }, 120);
        else if (mode === 'paused') GE.game.resume();
      }
    };
    if (portraitMQ.addEventListener) portraitMQ.addEventListener('change', onTurn); else if (portraitMQ.addListener) portraitMQ.addListener(onTurn);

    GE.onTouchUIChange.push(() => {
      applySettings();
      syncFs();
      const inGame = !hud.hidden && GE.state.mode !== 'over';
      touchControls.hidden = !(GE.touchUI && inGame);
      GE.game.refreshTutorialText();
    });
    $('#set-palette').addEventListener('change', (e) => { GE.settings.palette = e.target.value; applySettings(); });
    $('#set-speed').addEventListener('input', (e) => {
      GE.settings.gameSpeed = Number(e.target.value) / 100;
      $('#out-speed').textContent = e.target.value + '%';
      applySettings();
    });
    $('#set-volume').addEventListener('input', (e) => {
      GE.settings.volume = Number(e.target.value) / 100;
      $('#out-volume').textContent = e.target.value + '%';
      GE.sfx.unlock();
      applySettings();
    });
    $('#set-volume').addEventListener('change', () => GE.sfx.near());
    $$('.bind').forEach((b) => b.addEventListener('click', () => {
      binding = b.dataset.action;
      $('#bind-help').textContent = `Press a key for ${binding}, or Esc to cancel.`;
      renderKeys();
    }));
    $('#btn-reset-keys').addEventListener('click', () => {
      GE.settings.keys = GE.defaultKeys();
      binding = null;
      applySettings();
      $('#bind-help').textContent = 'Keys reset to Space, Shift and E.';
    });
    $('#btn-reset').addEventListener('click', () => {
      if (!window.confirm('Reset all scores, corruption, achievements, unlocked colors and tutorial progress? You cannot undo this.')) return;
      GE.data = GE.defaultData();
      GE.saveData();
      renderMenu();
      toast('Progress reset');
    });

    // Modal keyboard handling: key capture first, then Esc closes and Tab stays inside the dialog.
    settingsEl.addEventListener('keydown', (e) => {
      if (captureBind(e)) return;
      if (e.key === 'Escape') { e.preventDefault(); closeSettings(); return; }
      if (e.key !== 'Tab') return;
      const items = [...settingsEl.querySelectorAll('button, input, select')].filter((n) => !n.disabled && n.offsetParent);
      const first = items[0], lastItem = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); lastItem.focus(); }
      else if (!e.shiftKey && document.activeElement === lastItem) { e.preventDefault(); first.focus(); }
    });
  }

  GE.ui = {
    showMenu, showGame, showPause, hidePause, showOver, updateHUD, tutorialStep, banner, achievement,
    toggleMute, play, modalOpen: () => !settingsEl.hidden || !$('#install-help').hidden,
  };

  buildGuide();
  bind();
  applySettings();
  GE.game.fitField(true);
  GE.game.toMenu();
  GE.game.begin();
})(window.GE);
