'use strict';
/* Drawing for sim-owned things (player, spikes, portals). Owner: ship mode.
   Coordinates passed in are canvas pixels. groundY = canvas y of ground surface. */
(function () {
  const NCR = globalThis.NCR;
  const T = NCR.T, S = NCR.S;

  function drawCube(ctx, size) {
    const h = size / 2;
    ctx.shadowColor = '#4af2ff'; ctx.shadowBlur = 18 * size / S;
    ctx.fillStyle = '#ffd84a'; ctx.fillRect(-h, -h, size, size);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#2a1a00'; ctx.lineWidth = 3 * size / S;
    ctx.strokeRect(-h + 1.5 * size / S, -h + 1.5 * size / S, size - 3 * size / S, size - 3 * size / S);
    ctx.fillStyle = '#4af2ff'; ctx.fillRect(-size / 4, -size / 4, size / 2, size / 2);
    ctx.strokeRect(-size / 4, -size / 4, size / 2, size / 2);
  }

  function drawShip(ctx, sim) {
    const t = performance.now() / 1000;
    // exhaust flame while thrusting (drawn first so it sits behind the hull)
    if (sim.holding) {
      const len = 16 + Math.random() * 10 + Math.sin(t * 40) * 3;
      const g = ctx.createLinearGradient(-20, 0, -20 - len, 0);
      g.addColorStop(0, 'rgba(255,240,160,0.95)');
      g.addColorStop(0.4, 'rgba(255,140,40,0.85)');
      g.addColorStop(1, 'rgba(255,60,120,0)');
      ctx.beginPath();
      ctx.moveTo(-18, 2); ctx.lineTo(-20 - len, 7 + (Math.random() - 0.5) * 4); ctx.lineTo(-18, 13);
      ctx.closePath(); ctx.fillStyle = g; ctx.fill();
    }
    // small rider cube sitting in the cabin
    ctx.save(); ctx.translate(-3, -6); drawCube(ctx, 18); ctx.restore();
    // hull: swept wedge with a notched tail
    ctx.beginPath();
    ctx.moveTo(-21, 0); ctx.lineTo(-12, 2); ctx.lineTo(10, 1); ctx.lineTo(23, 7);
    ctx.lineTo(14, 15); ctx.lineTo(-14, 15); ctx.lineTo(-21, 18); ctx.lineTo(-17, 8);
    ctx.closePath();
    const hg = ctx.createLinearGradient(0, 0, 0, 18);
    hg.addColorStop(0, '#ff5fb1'); hg.addColorStop(1, '#7a1b6a');
    ctx.shadowColor = '#ff5fb1'; ctx.shadowBlur = 16;
    ctx.fillStyle = hg; ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#1a0614'; ctx.lineWidth = 2; ctx.stroke();
    // cockpit window
    ctx.beginPath();
    ctx.moveTo(8, 2); ctx.quadraticCurveTo(17, 3, 19, 7); ctx.lineTo(9, 7); ctx.closePath();
    ctx.fillStyle = 'rgba(74,242,255,0.85)'; ctx.fill();
    ctx.strokeStyle = '#1a0614'; ctx.lineWidth = 1.5; ctx.stroke();
    // accent stripe
    ctx.strokeStyle = '#ffd84a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-12, 10); ctx.lineTo(10, 10); ctx.stroke();
  }

  // px, py = top-left of the player's 40x40 box on screen
  NCR.drawPlayer = function (ctx, sim, px, py) {
    ctx.save();
    ctx.translate(px + S / 2, py + S / 2);
    ctx.rotate(sim.rot);
    if (sim.mode === 'ship') drawShip(ctx, sim);
    else drawCube(ctx, S);
    ctx.restore();
  };

  // sx = screen x of the spike's tile; spike = {x, y, down}
  NCR.drawSpike = function (ctx, spike, sx, groundY) {
    const base = groundY - spike.y;
    const dir = spike.down ? 1 : -1;           // down spikes hang from base, tip below
    ctx.beginPath();
    ctx.moveTo(sx + 2, base); ctx.lineTo(sx + T / 2, base + dir * T * 0.9); ctx.lineTo(sx + T - 2, base); ctx.closePath();
    ctx.fillStyle = '#0b0914'; ctx.fill();
    ctx.shadowColor = '#ff4f8b'; ctx.shadowBlur = 12;
    ctx.strokeStyle = '#ff7aa8'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.shadowBlur = 0;
  };

  // portal = {x, mode}; sx = screen x
  NCR.drawPortal = function (ctx, portal, sx, groundY, hue) {
    const t = performance.now() / 1000;
    const pulse = 0.5 + 0.5 * Math.sin(t * 4 + portal.x * 0.01);
    const ship = portal.mode === 'ship';
    const c1 = ship ? '#ff9a2e' : '#3ff2ff', c2 = ship ? '#ff3fb4' : '#5dff8a';
    const cy = groundY - 60, rx = 13 + pulse * 1.5, ry = 62 + pulse * 2;
    ctx.save();
    // soft inner glow
    const g = ctx.createRadialGradient(sx, cy, 2, sx, cy, ry);
    g.addColorStop(0, ship ? 'rgba(255,120,80,0.28)' : 'rgba(80,255,200,0.28)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(sx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    // outer ring
    ctx.shadowColor = c2; ctx.shadowBlur = 14 + pulse * 10;
    ctx.lineWidth = 6; ctx.strokeStyle = c2;
    ctx.beginPath(); ctx.ellipse(sx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
    // inner bright ring
    ctx.shadowColor = c1; ctx.shadowBlur = 8;
    ctx.lineWidth = 2.5; ctx.strokeStyle = c1;
    ctx.beginPath(); ctx.ellipse(sx, cy, rx - 4, ry - 5, 0, 0, Math.PI * 2); ctx.stroke();
    // little chevrons hinting the mode (up-arrow for ship, square for cube)
    ctx.shadowBlur = 0; ctx.fillStyle = c1; ctx.globalAlpha = 0.6 + 0.4 * pulse;
    if (ship) {
      ctx.beginPath(); ctx.moveTo(sx - 5, cy + 4); ctx.lineTo(sx, cy - 6); ctx.lineTo(sx + 5, cy + 4); ctx.closePath(); ctx.fill();
    } else ctx.fillRect(sx - 4, cy - 4, 8, 8);
    ctx.restore();
  };

  // optional: ceiling guide while in ship mode
  NCR.drawShipBounds = function (ctx, sim, cam, groundY, W) {
    if (sim.mode !== 'ship') return;
    const y = groundY - NCR.SHIP_CEIL;
    const a = 0.35 + 0.15 * Math.sin(performance.now() / 300);
    ctx.save();
    const g = ctx.createLinearGradient(0, y - 14, 0, y);
    g.addColorStop(0, 'rgba(255,95,177,0)'); g.addColorStop(1, `rgba(255,95,177,${a * 0.5})`);
    ctx.fillStyle = g; ctx.fillRect(0, y - 14, W, 14);
    ctx.shadowColor = '#ff5fb1'; ctx.shadowBlur = 10;
    ctx.strokeStyle = `rgba(255,140,200,${a + 0.2})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    ctx.restore();
  };
})();
