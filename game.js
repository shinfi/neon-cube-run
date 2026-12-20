'use strict';
/* Browser layer: loop, input, HUD, level select, world rendering. Owner: effects.
   Depends on (load order): levels.js, sim.js, sprites.js, effects.js */
(function () {
  const NCR = globalThis.NCR;
  const { T, S, DT, LEVELS, createSim, zoneAt } = NCR;
  const FX = NCR.Effects;

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const GROUND_Y = 380;      // canvas y of ground surface
  const PLAYER_SX = 220;     // player's fixed screen x
  const DEATH_DELAY = 0.75;  // seconds between death and auto-restart (hitstop + shatter animation)

  const ui = {
    attempt: document.getElementById('attempt'),
    fill: document.getElementById('progress-fill'),
    ptext: document.getElementById('progress-text'),
    best: document.getElementById('best'),
    restart: document.getElementById('restart'),
    level: document.getElementById('level'),
    overlay: document.getElementById('overlay'),
    title: document.getElementById('overlay-title'),
    sub: document.getElementById('overlay-sub'),
  };

  let levelIdx = Math.min(LEVELS.length - 1, Number(localStorage.getItem('ncr-level') || 0));
  let level = LEVELS[levelIdx];
  let sim = createSim(level);
  let state = 'ready';       // ready | playing | dead | won
  let attempts = 1;
  let best = 0;
  let holding = false;
  let deadTimer = 0;
  let hue = level.zones[0].hue;
  let lastZone = null, zoneBanner = 0;

  const bestKey = i => `ncr-best-${i}`;
  function loadBest() { best = Number(localStorage.getItem(bestKey(levelIdx)) || 0); }

  // ---- level select ----
  LEVELS.forEach((L, i) => {
    const o = document.createElement('option');
    o.value = i; o.textContent = `${i + 1}. ${L.name}`;
    ui.level.appendChild(o);
  });
  ui.level.value = levelIdx;
  ui.level.addEventListener('change', () => { selectLevel(Number(ui.level.value)); ui.level.blur(); });

  function selectLevel(i) {
    levelIdx = i; level = LEVELS[i]; ui.level.value = i;
    localStorage.setItem('ncr-level', String(i));
    sim = createSim(level);
    attempts = 1; state = 'ready'; lastZone = null; zoneBanner = 0;
    hue = level.zones[0].hue;
    loadBest(); FX.reset(); updateHud();
    showOverlay(level.name, 'Press <kbd>Space</kbd> or click to start. Hold to keep jumping, hold to fly in ship mode.');
  }

  function showOverlay(title, sub) {
    ui.title.textContent = title; ui.sub.innerHTML = sub;
    ui.overlay.classList.remove('hidden');
  }
  function hideOverlay() { ui.overlay.classList.add('hidden'); }

  function updateHud() {
    const p = Math.floor(sim.progress() * 100);
    ui.attempt.textContent = `Attempt ${attempts}`;
    ui.fill.style.width = p + '%';
    ui.ptext.textContent = p + '%';
    ui.best.textContent = `Best ${best}%`;
  }

  function startRun(newAttempt) {
    if (newAttempt) attempts++;
    sim.reset();
    FX.reset();
    state = 'playing'; lastZone = null;
    hideOverlay(); updateHud();
  }

  function restart() {
    if (state === 'ready') { startRun(false); return; }
    startRun(true);
  }

  function die() {
    state = 'dead'; deadTimer = DEATH_DELAY;
    FX.onDeath(sim); SFX.play('death');
    saveBest();
  }

  function saveBest() {
    const p = Math.floor(sim.progress() * 100);
    if (p > best) { best = p; localStorage.setItem(bestKey(levelIdx), String(best)); }
    updateHud();
  }

  function win() {
    state = 'won'; saveBest();
    FX.onWin(sim);
    showOverlay('Level Complete!', `Finished on attempt <b>${attempts}</b>. Press <kbd>Space</kbd> or <kbd>Restart</kbd> to play again.`);
  }

  // ---- input ----
  function press() {
    if (state === 'ready') { startRun(false); holding = true; return; }
    if (state === 'won') { startRun(true); holding = false; return; }
    holding = true;
  }
  function release() { holding = false; }

  window.addEventListener('keydown', e => {
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      e.preventDefault(); if (!e.repeat) press();
    } else if (e.code === 'KeyR') { restart(); }
  });
  window.addEventListener('keyup', e => {
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') release();
  });
  canvas.addEventListener('mousedown', e => { e.preventDefault(); press(); });
  window.addEventListener('mouseup', release);
  canvas.addEventListener('touchstart', e => { e.preventDefault(); press(); }, { passive: false });
  window.addEventListener('touchend', release);
  window.addEventListener('blur', release);
  ui.restart.addEventListener('mousedown', e => e.stopPropagation());
  ui.restart.addEventListener('click', e => { e.stopPropagation(); ui.restart.blur(); restart(); });

  // ---- loop ----
  let acc = 0, last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    acc += dt * FX.timeScale();   // 0 during death hitstop
    while (acc >= DT) { tick(); acc -= DT; }
    update(dt);
    render();
    requestAnimationFrame(frame);
  }

  function tick() {
    if (state !== 'playing') return;
    sim.step(holding);
    const ev = sim.events;
    if (ev.jumped) { FX.onJump(sim); SFX.play('jump'); }
    if (ev.landed) FX.onLand(sim);
    if (ev.portal) FX.onPortal(sim, ev.portal);
    if (sim.dead) die();
    else if (sim.won) win();
  }

  function update(dt) {
    if (state === 'dead') {
      deadTimer -= dt;
      if (deadTimer <= 0) startRun(true);
    }
    if (state === 'playing') {
      updateHud();
      const z = zoneAt(level, sim.x);
      if (z !== lastZone) { lastZone = z; zoneBanner = sim.x > 0 ? 1.6 : 0; }
    }
    FX.update(dt, sim, state, holding);   // effects apply hitstop internally
    zoneBanner = Math.max(0, zoneBanner - dt);
    // ease background hue toward current zone's hue
    const target = zoneAt(level, sim.x).hue;
    const d = ((target - hue + 540) % 360) - 180;
    hue = (hue + d * Math.min(1, dt * 2) + 360) % 360;
  }

  // ---- render ----
  function render() {
    const cam = sim.x - PLAYER_SX;
    ctx.save();
    const shk = FX.shake();
    ctx.translate(shk.x, shk.y);

    // sky
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, `hsl(${hue},60%,16%)`);
    g.addColorStop(1, `hsl(${(hue + 40) % 360},70%,6%)`);
    ctx.fillStyle = g; ctx.fillRect(-20, -20, W + 40, H + 40);

    // parallax grid
    ctx.strokeStyle = `hsla(${hue},80%,70%,0.08)`; ctx.lineWidth = 1;
    const gs = 80, off = -((cam * 0.3) % gs);
    ctx.beginPath();
    for (let x = off; x < W; x += gs) { ctx.moveTo(x, 0); ctx.lineTo(x, GROUND_Y); }
    for (let y = GROUND_Y % gs; y < GROUND_Y; y += gs) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke();

    // distant shapes
    ctx.fillStyle = `hsla(${hue},70%,50%,0.07)`;
    for (let i = 0; i < 8; i++) {
      const bx = ((i * 260 - cam * 0.15) % (W + 260) + W + 260) % (W + 260) - 130;
      const bh = 80 + (i * 53) % 140;
      ctx.fillRect(bx, GROUND_Y - bh, 90, bh);
    }

    // ground
    ctx.fillStyle = `hsl(${hue},55%,9%)`;
    ctx.fillRect(-20, GROUND_Y, W + 40, H - GROUND_Y + 20);
    ctx.strokeStyle = `hsla(${hue},80%,60%,0.15)`;
    ctx.beginPath();
    for (let x = -(cam % T); x < W; x += T) { ctx.moveTo(x, GROUND_Y); ctx.lineTo(x, H); }
    ctx.stroke();
    ctx.shadowColor = `hsl(${hue},100%,70%)`; ctx.shadowBlur = 14;
    ctx.strokeStyle = `hsl(${hue},100%,80%)`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, GROUND_Y); ctx.lineTo(W, GROUND_Y); ctx.stroke();
    ctx.shadowBlur = 0;

    NCR.drawShipBounds(ctx, sim, cam, GROUND_Y, W);

    // blocks
    for (const b of level.blocks) {
      const sx = b.x - cam;
      if (sx > W || sx + b.w < 0) continue;
      const sy = GROUND_Y - b.y - b.h;
      ctx.fillStyle = `hsl(${hue},45%,12%)`;
      ctx.fillRect(sx, sy, b.w, b.h);
      ctx.strokeStyle = `hsla(${hue},90%,70%,0.25)`; ctx.lineWidth = 1;
      for (let tx = 0; tx < b.w; tx += T) for (let ty = 0; ty < b.h; ty += T) ctx.strokeRect(sx + tx + 4, sy + ty + 4, T - 8, T - 8);
      ctx.shadowColor = `hsl(${hue},100%,70%)`; ctx.shadowBlur = 10;
      ctx.strokeStyle = `hsl(${hue},100%,82%)`; ctx.lineWidth = 2.5;
      ctx.strokeRect(sx + 1, sy + 1, b.w - 2, b.h - 2);
      ctx.shadowBlur = 0;
    }

    // spikes
    for (const s of level.spikes) {
      const sx = s.x - cam;
      if (sx > W || sx + T < 0) continue;
      NCR.drawSpike(ctx, s, sx, GROUND_Y);
    }

    // portals
    for (const p of level.portals) {
      const sx = p.x - cam;
      if (sx > W + 60 || sx < -60) continue;
      NCR.drawPortal(ctx, p, sx, GROUND_Y, hue);
    }

    // finish line
    const fx = level.finish + S - cam;
    if (fx < W + 40) {
      for (let y = 0; y < GROUND_Y; y += 20) {
        ctx.fillStyle = (y / 20) % 2 ? '#ffffff' : '#111';
        ctx.fillRect(fx, y, 10, 20);
        ctx.fillStyle = (y / 20) % 2 ? '#111' : '#ffffff';
        ctx.fillRect(fx + 10, y, 10, 20);
      }
      ctx.shadowColor = '#fff'; ctx.shadowBlur = 30;
      ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fillRect(fx, 0, 20, GROUND_Y);
      ctx.shadowBlur = 0;
    }

    FX.drawBehind(ctx, cam, GROUND_Y);

    // player
    if (state !== 'dead') {
      const px = sim.x - cam, py = GROUND_Y - sim.h - S;
      const sc = FX.playerScale();
      ctx.save();
      // squash/stretch around the player's bottom-centre
      ctx.translate(px + S / 2, py + S); ctx.scale(sc.sx, sc.sy); ctx.translate(-(px + S / 2), -(py + S));
      NCR.drawPlayer(ctx, sim, px, py);
      ctx.restore();
    }

    FX.drawFront(ctx, cam, GROUND_Y);
    ctx.restore();

    // zone banner
    if (zoneBanner > 0 && lastZone) {
      ctx.globalAlpha = Math.min(1, zoneBanner);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 28px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.shadowColor = `hsl(${hue},100%,70%)`; ctx.shadowBlur = 16;
      const idx = level.zones.indexOf(lastZone) + 1;
      ctx.fillText(`${idx} · ${lastZone.name}`, W / 2, 70);
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
  }

  // debug / test hook
  window.__game = {
    get sim() { return sim; }, get level() { return level; }, get state() { return state; },
    get attempts() { return attempts; }, restart, selectLevel,
  };
  loadBest();
  updateHud();
  showOverlay(level.name, 'Press <kbd>Space</kbd> or click to start. Hold to keep jumping, hold to fly in ship mode.');
  requestAnimationFrame(frame);
})();
