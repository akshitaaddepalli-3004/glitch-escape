/* Glitch Escape: tiny Web Audio synth, so the game ships no sound files. */
(function (GE) {
  'use strict';

  let ac = null;
  let master = null;

  function ensure() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ac = new AC();
      master = ac.createGain();
      master.connect(ac.destination);
    }
    if (ac.state === 'suspended') ac.resume();
    master.gain.value = GE.settings.volume * 0.5;
    return ac;
  }

  function tone(freq, dur, opts) {
    const o = Object.assign({ type: 'square', vol: 0.3, to: null, delay: 0 }, opts);
    if (!ac || GE.settings.volume <= 0) return;
    const t = ac.currentTime + o.delay;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = o.type;
    osc.frequency.setValueAtTime(freq, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function noise(dur, vol, delay) {
    if (!ac || GE.settings.volume <= 0) return;
    const t = ac.currentTime + (delay || 0);
    const len = Math.floor(ac.sampleRate * dur);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ac.createBufferSource();
    src.buffer = buf;
    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1200;
    const g = ac.createGain();
    g.gain.value = vol;
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(t);
  }

  GE.sfx = {
    unlock: ensure,
    setVolume(v) { if (master) master.gain.value = v * 0.5; },
    start() { [392, 523, 659].forEach((f, i) => tone(f, 0.12, { type: 'triangle', vol: 0.15, delay: i * 0.07 })); },
    hit() { tone(220, 0.35, { type: 'sawtooth', to: 55, vol: 0.32 }); noise(0.2, 0.25); },
    shield() { tone(300, 0.25, { type: 'triangle', to: 900, vol: 0.22 }); },
    shieldReady() { tone(880, 0.08, { type: 'sine', vol: 0.12 }); tone(1320, 0.1, { type: 'sine', vol: 0.12, delay: 0.08 }); },
    denied() { tone(140, 0.12, { type: 'square', vol: 0.1 }); },
    power() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.12, { type: 'square', vol: 0.1, delay: i * 0.06 })); },
    near() { tone(1400, 0.06, { type: 'sine', vol: 0.1, to: 1900 }); },
    destroy() { noise(0.12, 0.16); tone(600, 0.1, { type: 'square', to: 150, vol: 0.08 }); },
    purge() { tone(120, 0.6, { type: 'sawtooth', to: 40, vol: 0.28 }); noise(0.5, 0.28); },
    step() { tone(990, 0.08, { type: 'sine', vol: 0.12 }); tone(1480, 0.12, { type: 'sine', vol: 0.12, delay: 0.07 }); },
    tick() { tone(1000, 0.03, { type: 'sine', vol: 0.07 }); },
    win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.25, { type: 'triangle', vol: 0.16, delay: i * 0.1 })); },
    dash() { tone(500, 0.12, { type: 'sawtooth', to: 1400, vol: 0.1 }); noise(0.08, 0.1); },
    parry() { tone(1568, 0.08, { type: 'square', vol: 0.12 }); tone(2093, 0.18, { type: 'triangle', vol: 0.16, delay: 0.06 }); },
    warning() { tone(660, 0.14, { type: 'square', vol: 0.1 }); tone(660, 0.14, { type: 'square', vol: 0.1, delay: 0.25 }); tone(880, 0.2, { type: 'square', vol: 0.1, delay: 0.5 }); },
    phase() { [262, 330, 392, 523].forEach((f, i) => tone(f, 0.18, { type: 'sawtooth', vol: 0.08, delay: i * 0.08 })); },
    boss() { tone(70, 1.2, { type: 'sawtooth', to: 140, vol: 0.3 }); tone(105, 1.2, { type: 'square', to: 210, vol: 0.12 }); },
    bossFire() { tone(300, 0.2, { type: 'square', to: 120, vol: 0.1 }); },
    shard() { tone(1760, 0.05, { type: 'sine', vol: 0.06 }); },
    bombReady() { [784, 988, 1175].forEach((f, i) => tone(f, 0.1, { type: 'triangle', vol: 0.12, delay: i * 0.05 })); },
    bomb() { tone(80, 0.9, { type: 'sawtooth', to: 30, vol: 0.35 }); noise(0.8, 0.35); },
    portal() { [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, { type: 'sine', vol: 0.12, delay: i * 0.06 })); },
    achievement() { [659, 880, 1319].forEach((f, i) => tone(f, 0.16, { type: 'triangle', vol: 0.14, delay: i * 0.09 })); },
    lose() { tone(440, 0.9, { type: 'sawtooth', to: 40, vol: 0.28 }); noise(0.6, 0.22, 0.1); },
  };
})(window.GE);
