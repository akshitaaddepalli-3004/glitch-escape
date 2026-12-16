/* Glitch Escape: meta-progression, including achievements, unlockable skins, modifiers and the daily challenge. */
(function (GE) {
  'use strict';

  const M = {};

  M.has = (id) => !!GE.data.achievements[id];
  M.count = () => Object.keys(GE.data.achievements).length;

  /** Unlock an achievement. Returns true only the first time. */
  M.unlock = (id) => {
    if (M.has(id) || !GE.ACHIEVEMENTS[id]) return false;
    GE.data.achievements[id] = new Date().toISOString();
    GE.saveData();
    return true;
  };

  M.skinUnlocked = (skin) => {
    const u = skin.unlock;
    if (!u) return true;
    if (u.ach) return M.has(u.ach);
    if (u.count) return M.count() >= u.count;
    return false;
  };

  M.skin = () => GE.SKINS.find((s) => s.id === GE.data.skin && M.skinUnlocked(s)) || GE.SKINS[0];

  M.modBonus = (mods) => 1 + mods.reduce((sum, id) => sum + (GE.MODIFIERS[id] ? GE.MODIFIERS[id].bonus : 0), 0);

  M.todayKey = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  /** Today's challenge: the same seed and modifiers for every player. */
  M.daily = () => {
    const key = M.todayKey();
    const seed = GE.hashString('glitch-escape-' + key);
    const r = GE.makeRng(seed);
    const pool = Object.keys(GE.MODIFIERS).filter((id) => id !== 'glass');
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return { key, seed, mods: pool.slice(0, 1 + Math.floor(r() * 2)), difficulty: 'Medium' };
  };

  M.dailyBest = () => (GE.data.daily && GE.data.daily.date === M.todayKey() ? GE.data.daily.best : 0);

  /** Checks for achievements that are decided at the end of a run. Returns the ids that are newly unlocked. */
  M.endOfRun = (S) => {
    const won = S.result.won, st = S.stats, out = [];
    const check = (cond, id) => { if (cond && M.unlock(id)) out.push(id); };
    check(won, 'hello');
    check(won && st.hits === 0, 'flawless');
    check(won && S.diff === 'Hard', 'root');
    check(won && S.mods.length >= 2, 'overclocker');
    check(S.daily, 'daily');
    check(st.destroyed >= 40, 'gc');
    check(st.dashes >= 25, 'blink');
    check(S.result.entry.score >= 5000, 'highroller');
    return out;
  };

  GE.meta = M;
})(window.GE);
