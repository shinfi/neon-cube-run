'use strict';
/* Visual effects. Owner: effects. Pure visuals: never touches the sim.
   All positions passed in are WORLD x (px) and height-above-ground h (px) unless noted;
   game.js gives a cam (world x at screen x=0) and groundY for drawing.

   Extra API used by game.js:
     timeScale()   0 during death hitstop, 1 otherwise (scale physics accumulation)
     shake()       {x, y} screen-shake offset in px to translate the world by
     playerScale() {sx, sy} squash/stretch, applied around the player's bottom-centre
   update() takes the REAL frame dt; it applies hitstop to its own particles internally. */
(function () {
  const NCR = globalThis.NCR;
  const S = NCR.S || 40;

  const MAX = 600;                 // hard particle cap (ring buffer: oldest overwritten)
  const HITSTOP = 0.07;            // seconds the world freezes on death
  const YELLOW = '#ffd84a', CYAN = '#4af2ff', DARK = '#2a1a00';
  const PORTAL_COL = { ship: '#ff9a3c', cube: '#4af2ff' };
  const CONFETTI = ['#ffd84a', '#4af2ff', '#ff5fa2', '#7dff6a', '#b48cff', '#ffffff'];

  // particle kinds
  const K_SQUARE = 0, K_SPARK = 1, K_SHARD = 2, K_CONFETTI = 3, K_DOT = 4;

  // ---- particle pool (fixed array, circular write index => oldest dropped first) ----
  const pool = new Array(MAX);
  for (let i = 0; i < MAX; i++) {
    pool[i] = { life: 0, max: 1, x: 0, h: 0, vx: 0, vh: 0, g: 0, drag: 0, size: 4, rot: 0, vrot: 0,
      color: '#fff', color2: null, kind: K_DOT, front: false, add: false, bounce: 0, fade: 1, grow: 0 };
  }
  let head = 0, alive = 0;
  function spawn() {
    const p = pool[head];
    head = (head + 1) % MAX;
    p.g = 0; p.drag = 0; p.rot = 0; p.vrot = 0; p.color2 = null; p.bounce = 0; p.fade = 1; p.grow = 0;
    p.front = false; p.add = false;
    return p;
  }
  const rand = (a, b) => a + Math.random() * (b - a);

  const rings = [];                // {x, h, r, vr, life, max, color, w}
  function ring(x, h, color, vr, life, w, r0) {
    if (rings.length > 24) rings.shift();
    rings.push({ x, h, r: r0 || 4, vr, life, max: life, color, w });
  }

  // ---- state ----
  let hitstop = 0, flash = 0, flashMax = 1, shakeAmp = 0, shakeT = 0;
  let squash = 0, squashT = 9;     // squash amplitude (+ = squashed flat, - = stretched tall)
  let trailAcc = 0, landCool = 0;
  let deathSim = null, shatterPending = false;
  let showerT = 0, lastCam = 0, lastGroundY = 380;
  let time = 0;
  const shakeOut = { x: 0, y: 0 }, scaleOut = { sx: 1, sy: 1 };

  // ambience: screen-space motes with parallax factor p
  const motes = [];
  for (let i = 0; i < 46; i++) {
    motes.push({ x: Math.random() * 1200, y: Math.random() * 360 + 10, p: rand(0.08, 0.45),
      s: rand(1, 2.6), ph: Math.random() * 6.28, vy: rand(-6, -2) });
  }

  function addShake(a) { shakeAmp = Math.max(shakeAmp, a); }

  // ---- emitters ----
  function burstFeet(sim, n, spread, up, col) {
    const cx = sim.x + S / 2;
    for (let i = 0; i < n; i++) {
      const p = spawn();
      p.kind = K_DOT; p.x = cx + rand(-S / 2, S / 2); p.h = sim.h + 1;
      const side = p.x < cx ? -1 : 1;
      p.vx = side * rand(30, spread) - 40; p.vh = rand(up * 0.3, up);
      p.g = 500; p.drag = 3; p.size = rand(2.5, 5); p.color = col; p.add = true;
      p.life = p.max = rand(0.25, 0.45); p.grow = -4;
    }
  }

  function sparkBurst(x, h, n, col, speed, life, front) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = rand(speed * 0.35, speed);
      const p = spawn();
      p.kind = K_SPARK; p.x = x; p.h = h; p.vx = Math.cos(a) * v; p.vh = Math.sin(a) * v;
      p.g = 300; p.drag = 2.5; p.size = rand(1.5, 2.5); p.color = col; p.add = true; p.front = front !== false;
      p.life = p.max = rand(life * 0.5, life);
    }
  }

  function shatter(sim) {
    const cx = sim.x + S / 2, ch = sim.h + S / 2;
    const N = 4, cs = S / N, c = Math.cos(-sim.rot), s = Math.sin(-sim.rot);
    for (let gx = 0; gx < N; gx++) for (let gy = 0; gy < N; gy++) {
      // cell centre relative to cube centre, rotated by the cube's rotation (h axis points up)
      const lx = (gx + 0.5) * cs - S / 2, ly = (gy + 0.5) * cs - S / 2;
      const ox = lx * c - ly * s, oh = lx * s + ly * c;
      const core = gx >= 1 && gx <= 2 && gy >= 1 && gy <= 2;
      const p = spawn();
      p.kind = K_SHARD; p.front = true;
      p.x = cx + ox; p.h = ch + oh;
      const d = Math.hypot(ox, oh) || 1;
      const v = rand(160, 380);
      p.vx = (ox / d) * v + rand(-40, 70); p.vh = (oh / d) * v + rand(140, 320);
      p.g = 1500; p.drag = 0.6; p.bounce = 0.35;
      p.rot = sim.rot; p.vrot = rand(-14, 14);
      p.size = cs * rand(0.8, 1.05);
      p.color = core ? CYAN : YELLOW; p.color2 = DARK;
      p.life = p.max = rand(0.55, 0.7); p.fade = 0.3;
    }
    // a few small triangular-ish chips for variety
    for (let i = 0; i < 4; i++) {
      const p = spawn();
      p.kind = K_SHARD; p.front = true; p.x = cx; p.h = ch;
      const a = Math.random() * Math.PI * 2, v = rand(200, 420);
      p.vx = Math.cos(a) * v; p.vh = Math.abs(Math.sin(a)) * v + 100;
      p.g = 1500; p.drag = 0.6; p.bounce = 0.35; p.vrot = rand(-20, 20);
      p.size = rand(4, 6); p.color = i % 2 ? CYAN : YELLOW; p.color2 = null;
      p.life = p.max = rand(0.45, 0.65); p.fade = 0.3;
    }
    sparkBurst(cx, ch, 26, '#ffe9a8', 520, 0.45);
    sparkBurst(cx, ch, 12, '#ff7aa8', 380, 0.4);
    ring(cx, ch, '#ffffff', 620, 0.45, 5, 10);
    ring(cx, ch, '#ff7aa8', 380, 0.55, 3, 6);
    flash = flashMax = 0.22;
    addShake(11);
  }

  function emitTrail(sim, dt, hold) {
    const ship = sim.mode === 'ship';
    trailAcc += dt;
    if (ship) {
      const rate = hold ? 0.008 : 0.022;
      const r = sim.rot || 0;
      const cx = sim.x + S / 2, ch = sim.h + S / 2;
      const rx = cx - Math.cos(r) * S * 0.48, rh = ch + Math.sin(r) * S * 0.48;
      while (trailAcc >= rate) {
        trailAcc -= rate;
        const p = spawn();
        p.kind = hold ? K_SPARK : K_DOT; p.x = rx + rand(-2, 2); p.h = rh + rand(-4, 4);
        const back = hold ? rand(260, 420) : rand(120, 220);
        p.vx = -Math.cos(r) * back; p.vh = Math.sin(r) * back + rand(-40, 40) - (hold ? 60 : 0);
        p.g = hold ? -60 : 120; p.drag = 3; p.add = true;
        p.size = hold ? rand(2, 3.2) : rand(2, 3.5);
        p.color = Math.random() < 0.55 ? '#ffb347' : (Math.random() < 0.5 ? '#ff6a3c' : '#fff1b0');
        p.life = p.max = rand(0.22, 0.42); p.grow = -3;
      }
    } else {
      const rate = 0.028;
      while (trailAcc >= rate) {
        trailAcc -= rate;
        const p = spawn();
        p.kind = K_SQUARE; p.x = sim.x + S / 2; p.h = sim.h + S / 2;
        p.vx = 0; p.vh = 0; p.size = S * 0.62; p.rot = sim.rot;
        p.color = YELLOW; p.add = true; p.life = p.max = 0.26; p.grow = -50; p.fade = 0.22;
      }
    }
  }

  function emitShower(dt) {
    if (showerT <= 0) return;
    showerT -= dt;
    const n = Math.random() < dt * 60 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const p = spawn();
      p.kind = K_CONFETTI; p.front = true;
      p.x = lastCam + rand(0, 960); p.h = lastGroundY + 20;
      p.vx = rand(-30, 30); p.vh = rand(-60, -20); p.g = 140; p.drag = 1.2;
      p.rot = Math.random() * 6.28; p.vrot = rand(-8, 8);
      p.size = rand(5, 8); p.color = CONFETTI[(Math.random() * CONFETTI.length) | 0];
      p.life = p.max = rand(2.2, 3.2); p.fade = 0.2;
    }
  }

  // ---- public API ----
  const FX = NCR.Effects = {
    reset() {
      for (let i = 0; i < MAX; i++) pool[i].life = 0;
      rings.length = 0;
      hitstop = 0; flash = 0; shakeAmp = 0; squash = 0; squashT = 9;
      trailAcc = 0; landCool = 0; deathSim = null; shatterPending = false; showerT = 0;
    },
    onJump(sim) {
      if (sim.mode === 'ship') return;
      burstFeet(sim, 7, 110, 130, '#bff8ff');
      squash = -0.22; squashT = 0;
    },
    onLand(sim) {
      if (landCool > 0) return;
      landCool = 0.12;
      if (sim.mode === 'ship') { burstFeet(sim, 5, 90, 70, '#ffc58a'); return; }
      burstFeet(sim, 10, 150, 90, '#e9fbff');
      squash = 0.26; squashT = 0;
    },
    onPortal(sim, portal) {
      const col = PORTAL_COL[portal && portal.mode] || CYAN;
      const x = portal && portal.x != null ? portal.x : sim.x + S / 2;
      const h = sim.h + S / 2;
      ring(x, h, col, 520, 0.5, 4, 8);
      ring(x, h, '#ffffff', 300, 0.35, 2, 4);
      sparkBurst(x, h, 34, col, 460, 0.55);
      flash = flashMax = 0.08;
      addShake(3);
    },
    onDeath(sim) {
      deathSim = sim; shatterPending = true;
      hitstop = HITSTOP;
      addShake(4);
    },
    onWin(sim) {
      const cx = sim.x + S / 2, ch = sim.h + S / 2;
      for (let i = 0; i < 90; i++) {
        const p = spawn();
        p.kind = K_CONFETTI; p.front = true; p.x = cx; p.h = ch;
        const a = rand(0.15, Math.PI - 0.15), v = rand(250, 650);
        p.vx = Math.cos(a) * v; p.vh = Math.sin(a) * v;
        p.g = 600; p.drag = 1.6; p.rot = Math.random() * 6.28; p.vrot = rand(-12, 12);
        p.size = rand(5, 9); p.color = CONFETTI[i % CONFETTI.length];
        p.life = p.max = rand(1.4, 2.2); p.fade = 0.3;
      }
      ring(cx, ch, '#ffffff', 700, 0.6, 4, 10);
      flash = flashMax = 0.15;
      showerT = 2;
    },

    timeScale() { return hitstop > 0 ? 0 : 1; },
    shake() { return shakeOut; },
    playerScale() { return scaleOut; },

    update(rawDt, sim, state, holding) {
      // hitstop runs on real time; everything else on scaled time
      if (hitstop > 0) {
        hitstop -= rawDt;
        if (hitstop <= 0 && shatterPending) { shatterPending = false; shatter(deathSim || sim); }
      }
      const dt = rawDt * (hitstop > 0 ? 0 : 1);
      time += rawDt;
      landCool -= dt;

      if (state === 'playing') {
        const hold = sim.holding !== undefined ? !!sim.holding : !!holding;
        emitTrail(sim, dt, hold);
      } else trailAcc = 0;
      emitShower(dt);

      // particles
      alive = 0;
      for (let i = 0; i < MAX; i++) {
        const p = pool[i];
        if (p.life <= 0) continue;
        p.life -= dt;
        if (p.life <= 0) continue;
        alive++;
        if (p.drag) { const k = Math.max(0, 1 - p.drag * dt); p.vx *= k; p.vh *= k; }
        p.vh -= p.g * dt;
        p.x += p.vx * dt; p.h += p.vh * dt;
        p.rot += p.vrot * dt;
        if (p.grow) p.size = Math.max(0.5, p.size + p.grow * dt);
        if (p.bounce && p.h < 2 && p.vh < 0) {
          p.h = 2; p.vh = -p.vh * p.bounce; p.vx *= 0.7; p.vrot *= 0.6;
        }
      }
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i];
        r.life -= dt; r.r += r.vr * dt; r.vr *= Math.max(0, 1 - 3 * dt);
        if (r.life <= 0) { rings[i] = rings[rings.length - 1]; rings.pop(); }
      }

      // flash / shake / squash
      flash = Math.max(0, flash - dt);
      shakeAmp = Math.max(0, shakeAmp - rawDt * 38);
      shakeT += rawDt;
      if (shakeAmp > 0.05) {
        shakeOut.x = (Math.random() * 2 - 1) * shakeAmp;
        shakeOut.y = (Math.random() * 2 - 1) * shakeAmp;
      } else { shakeOut.x = 0; shakeOut.y = 0; }

      squashT += dt;
      const s = sim.mode === 'ship' ? 0 : squash * Math.exp(-squashT * 11) * Math.cos(squashT * 26);
      scaleOut.sy = 1 - s; scaleOut.sx = 1 + s * 0.7;

      for (const m of motes) { m.y += m.vy * dt; if (m.y < 0) m.y += 370; }
    },

    drawBehind(ctx, cam, groundY) {
      lastCam = cam; lastGroundY = groundY;
      const W = ctx.canvas.width;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      // ambient motes
      ctx.fillStyle = '#cfe9ff';
      for (const m of motes) {
        const span = W + 40;
        const sx = (((m.x - cam * m.p) % span) + span) % span - 20;
        const tw = 0.5 + 0.5 * Math.sin(time * 1.7 + m.ph);
        ctx.globalAlpha = 0.07 + 0.16 * tw * m.p * 2;
        ctx.fillRect(sx, m.y, m.s, m.s);
      }
      drawLayer(ctx, cam, groundY, false);
      ctx.restore();
    },

    drawFront(ctx, cam, groundY) {
      const W = ctx.canvas.width, H = ctx.canvas.height;
      // frozen, white-hot player during hitstop
      if (hitstop > 0 && deathSim && NCR.drawPlayer) {
        const px = deathSim.x - cam, py = groundY - deathSim.h - S;
        NCR.drawPlayer(ctx, deathSim, px, py);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.75;
        ctx.translate(px + S / 2, py + S / 2); ctx.rotate(deathSim.rot || 0);
        ctx.fillStyle = '#ffffff'; ctx.fillRect(-S / 2 - 2, -S / 2 - 2, S + 4, S + 4);
        ctx.restore();
      }
      ctx.save();
      // shockwave rings
      ctx.globalCompositeOperation = 'lighter';
      for (const r of rings) {
        const t = r.life / r.max;
        ctx.globalAlpha = t;
        ctx.strokeStyle = r.color; ctx.lineWidth = r.w * (0.4 + t);
        ctx.beginPath(); ctx.arc(r.x - cam, groundY - r.h, r.r, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
      drawLayer(ctx, cam, groundY, true);
      // screen flash (white-pink)
      if (flash > 0) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.42 * (flash / flashMax);
        ctx.fillStyle = '#ffd6ec';
        ctx.fillRect(-40, -40, W + 80, H + 80);
      }
      ctx.restore();
    },

    // for tests / debugging
    get count() { return alive; },
  };

  function drawLayer(ctx, cam, groundY, front) {
    const W = ctx.canvas.width;
    for (let i = 0; i < MAX; i++) {
      const p = pool[i];
      if (p.life <= 0 || p.front !== front) continue;
      const sx = p.x - cam, sy = groundY - p.h;
      if (sx < -60 || sx > W + 60) continue;
      const t = p.life / p.max;
      const a = t < p.fade ? t / p.fade : 1;
      ctx.globalCompositeOperation = p.add ? 'lighter' : 'source-over';
      switch (p.kind) {
        case K_DOT:
          ctx.globalAlpha = a; ctx.fillStyle = p.color;
          ctx.fillRect(sx - p.size / 2, sy - p.size / 2, p.size, p.size);
          break;
        case K_SQUARE: {
          ctx.globalAlpha = a * 0.38; ctx.fillStyle = p.color;
          const z = p.size;
          ctx.save(); ctx.translate(sx, sy); ctx.rotate(p.rot);
          ctx.fillRect(-z / 2, -z / 2, z, z);
          ctx.restore();
          break;
        }
        case K_SPARK: {
          ctx.globalAlpha = a; ctx.strokeStyle = p.color; ctx.lineWidth = p.size;
          const k = 0.03;
          ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx - p.vx * k, sy + p.vh * k); ctx.stroke();
          break;
        }
        case K_SHARD:
        case K_CONFETTI: {
          ctx.globalAlpha = a;
          const z = p.size;
          ctx.save(); ctx.translate(sx, sy); ctx.rotate(p.rot);
          if (p.kind === K_CONFETTI) {
            ctx.scale(1, Math.abs(Math.cos(p.rot * 1.7)) * 0.8 + 0.2);
            ctx.fillStyle = p.color; ctx.fillRect(-z / 2, -z * 0.3, z, z * 0.6);
          } else {
            ctx.fillStyle = p.color; ctx.fillRect(-z / 2, -z / 2, z, z);
            if (p.color2) { ctx.strokeStyle = p.color2; ctx.lineWidth = 1.5; ctx.strokeRect(-z / 2 + 0.75, -z / 2 + 0.75, z - 1.5, z - 1.5); }
          }
          ctx.restore();
          break;
        }
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
})();
