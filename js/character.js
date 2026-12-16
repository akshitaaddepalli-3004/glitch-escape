/* Glitch Escape: "Byte", the player character, a little data ghost. Drawn procedurally so skins and expressions are cheap.
 *
 * The character also carries game status, so the player doesn't have to look away from it:
 *   - the halo is the shield-ready light (gold = ready, grey = recharging, bright = shield active)
 *   - the face shows state: determined while shielded, hurt after a hit, worried at 1 integrity
 *   - the eyes look where you are moving, and data wisps stream out behind you
 */
(function (GE) {
  'use strict';

  const TAU = Math.PI * 2;

  GE.skinColor = (skin, time) => (skin.body === 'rainbow' ? `hsl(${Math.floor((time * 90) % 360)},100%,70%)` : skin.body);

  function mix(hex, amt) {
    if (hex[0] !== '#') return hex;
    const n = parseInt(hex.slice(1), 16);
    const f = (c) => Math.max(0, Math.min(255, Math.round(amt > 0 ? c + (255 - c) * amt : c * (1 + amt))));
    return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
  }

  // Ghost outline: a dome on top and a wavy hem that ripples over time.
  function ghostPath(ctx, time, wave) {
    const R = 13, top = -3, hem = 12;
    ctx.beginPath();
    ctx.moveTo(-R, top);
    ctx.arc(0, top, R, Math.PI, 0);
    ctx.lineTo(R, hem);
    const bumps = 4, w = (2 * R) / bumps;
    for (let i = 0; i < bumps; i++) {
      const x0 = R - i * w, ph = time * 7 + i * 1.7;
      const dip = hem + 4 + Math.sin(ph) * 2.2 * wave;
      ctx.quadraticCurveTo(x0 - w / 2, dip + 3, x0 - w, hem + Math.cos(ph) * 1.2 * wave);
    }
    ctx.closePath();
  }

  function face(ctx, o) {
    const lx = (o.look ? o.look.x : 0) * 2.6;
    const ly = (o.look ? o.look.y : 0) * 1.8;
    const ink = '#0b1026';
    ctx.save();
    ctx.translate(lx, ly);
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    const L = -4.8, R = 4.8, Y = -2;

    // Blush.
    ctx.fillStyle = 'rgba(255,110,170,0.45)';
    ctx.beginPath(); ctx.ellipse(L - 2.5, Y + 5, 2.4, 1.4, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(R + 2.5, Y + 5, 2.4, 1.4, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = ink;
    ctx.strokeStyle = ink;

    switch (o.expr) {
      case 'happy':
        for (const x of [L, R]) { ctx.beginPath(); ctx.moveTo(x - 2.4, Y + 1); ctx.quadraticCurveTo(x, Y - 3, x + 2.4, Y + 1); ctx.stroke(); }
        ctx.beginPath(); ctx.arc(0, Y + 4.5, 2.4, 0.1 * Math.PI, 0.9 * Math.PI); ctx.stroke();
        break;
      case 'hurt':
        ctx.beginPath();
        ctx.moveTo(L - 2.2, Y - 2.2); ctx.lineTo(L + 1.6, Y); ctx.lineTo(L - 2.2, Y + 2.2);
        ctx.moveTo(R + 2.2, Y - 2.2); ctx.lineTo(R - 1.6, Y); ctx.lineTo(R + 2.2, Y + 2.2);
        ctx.stroke();
        ctx.beginPath(); ctx.ellipse(0, Y + 6, 1.8, 2.2, 0, 0, TAU); ctx.fill();
        break;
      case 'determined':
        for (const x of [L, R]) { ctx.beginPath(); ctx.ellipse(x, Y + 0.6, 2.4, 2, 0, 0, TAU); ctx.fill(); }
        ctx.beginPath();
        ctx.moveTo(L - 3, Y - 3.6); ctx.lineTo(L + 2.2, Y - 2.2);
        ctx.moveTo(R + 3, Y - 3.6); ctx.lineTo(R - 2.2, Y - 2.2);
        ctx.moveTo(-1.8, Y + 5.2); ctx.lineTo(1.8, Y + 5.2);
        ctx.stroke();
        break;
      case 'worried':
        for (const x of [L, R]) { ctx.beginPath(); ctx.ellipse(x, Y + 0.5, 2.1, 2.7, 0, 0, TAU); ctx.fill(); }
        ctx.beginPath();
        ctx.moveTo(L - 2.6, Y - 3); ctx.lineTo(L + 2, Y - 4.4);
        ctx.moveTo(R + 2.6, Y - 3); ctx.lineTo(R - 2, Y - 4.4);
        ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-2.2, Y + 6); ctx.quadraticCurveTo(0, Y + 4.4, 2.2, Y + 6); ctx.stroke();
        break;
      default: {
        const open = 1 - (o.blink || 0);
        for (const x of [L, R]) {
          ctx.beginPath();
          ctx.ellipse(x, Y, 2.4, Math.max(0.4, 3.3 * open), 0, 0, TAU);
          ctx.fill();
          if (open > 0.5) {
            ctx.fillStyle = '#ffffff';
            ctx.beginPath(); ctx.arc(x + 0.8, Y - 1.2, 0.9, 0, TAU); ctx.fill();
            ctx.fillStyle = ink;
          }
        }
        ctx.beginPath(); ctx.arc(0, Y + 4.2, 1.6, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
      }
    }
    ctx.restore();
  }

  /**
   * Draw Byte centred on (o.x, o.y).
   * Options: skin, time, scale, lean, squash, look {x,y}, expr, blink (0..1), halo {x,y} (spring offset),
   * haloColor, thrust (0..1, drives the trailing wisps), alpha, highContrast, silhouette (flat ghost for dash afterimages).
   */
  GE.drawCharacter = function (ctx, o) {
    const time = o.time || 0;
    const col = GE.skinColor(o.skin, time);
    const acc = o.skin.accent;
    const s = o.scale || 1;
    const sq = o.squash || 1;
    const look = o.look || { x: 0, y: 0 };
    const thrust = o.thrust || 0;

    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.scale(s, s);
    if (o.alpha != null) ctx.globalAlpha *= o.alpha;
    const baseAlpha = ctx.globalAlpha;

    if (o.silhouette) {
      ctx.rotate(o.lean || 0);
      ghostPath(ctx, time, 0);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.restore();
      return;
    }

    // Trailing data wisps, streaming away from the direction of travel.
    if (thrust > 0.05) {
      const bx = -look.x, by = -look.y;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 1; i <= 4; i++) {
        const d = 10 + i * 6 * (0.6 + thrust);
        const wob = Math.sin(time * 9 + i * 1.3) * 2.5;
        ctx.globalAlpha = baseAlpha * thrust * (0.5 - i * 0.1);
        ctx.fillStyle = i % 2 ? col : acc;
        ctx.beginPath();
        ctx.arc(bx * d - by * wob, by * d + bx * wob + 4, 4.2 - i * 0.7, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.rotate(o.lean || 0);
    ctx.scale(sq, 1 / sq);

    // Halo: the shield-ready light, tilting on a spring as you move.
    const hx = o.halo ? o.halo.x : 0, hy = o.halo ? o.halo.y : 0;
    const halo = o.haloColor || '#ffd166';
    ctx.save();
    ctx.translate(hx, -21 + hy);
    ctx.rotate(hx * 0.04);
    if (!o.highContrast) { ctx.shadowColor = halo; ctx.shadowBlur = 12; }
    ctx.strokeStyle = halo;
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.ellipse(0, 0, 9, 3, 0, 0, TAU); ctx.stroke();
    ctx.restore();

    // Body.
    const wave = 0.6 + thrust * 0.8;
    if (!o.highContrast) { ctx.shadowColor = col; ctx.shadowBlur = 18; }
    const body = ctx.createLinearGradient(0, -16, 0, 16);
    body.addColorStop(0, col[0] === '#' ? mix(col, 0.65) : '#ffffff');
    body.addColorStop(0.45, col);
    body.addColorStop(1, col[0] === '#' ? mix(col, -0.35) : col);
    ghostPath(ctx, time, wave);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = o.highContrast ? 2.5 : 1.4;
    ctx.strokeStyle = o.highContrast ? '#ffffff' : acc;
    ctx.stroke();

    // Glossy highlight.
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.ellipse(-6.5, -9.5, 3, 1.8, -0.6, 0, TAU); ctx.fill();

    // Binary freckles on the hem (1 0 1 0): a nod to being made of data.
    ctx.fillStyle = acc;
    ctx.globalAlpha = baseAlpha * 0.7;
    ctx.fillRect(-7.8, 6.8, 1.6, 3.4);
    ctx.beginPath(); ctx.arc(-2.6, 8.5, 1.3, 0, TAU); ctx.fill();
    ctx.fillRect(1.8, 6.8, 1.6, 3.4);
    ctx.beginPath(); ctx.arc(7, 8.5, 1.3, 0, TAU); ctx.fill();
    ctx.globalAlpha = baseAlpha;

    face(ctx, o);
    ctx.restore();
  };
})(window.GE);
