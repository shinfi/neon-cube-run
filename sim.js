'use strict';
/* Simulation core (no DOM). Owner: ship mode.
   Loadable in Node: require('./sim.js') also loads levels.js. */
(function () {
  if (typeof require === 'function' && !(globalThis.NCR && globalThis.NCR.LEVELS)) require('./levels.js');
  const NCR = globalThis.NCR;
  const T = NCR.T;

  const S = NCR.S = 40;            // player size (px)
  const G = 2600;                  // cube gravity (px/s^2)
  const JUMP = 700;                // cube jump velocity (px/s)
  const DT = NCR.DT = 1 / 120;     // fixed physics step
  const LAND_TOL = 12;             // how far below a block top we still snap onto it
  const SHIP_ACC = 1500;           // ship thrust / sink acceleration (px/s^2)
  const SHIP_VMAX = 450;           // ship vertical speed clamp (px/s)
  const SHIP_CEIL = NCR.SHIP_CEIL = 360; // ship ceiling height (px above ground)
  const SHIP_TILT = 25 * Math.PI / 180;  // max ship tilt
  const SIDE_EPS = 0.5;            // ship: tolerance for "came from above/below"

  function zoneAt(level, x) {
    let z = level.zones[0];
    for (const zz of level.zones) if (x >= zz.x) z = zz;
    return z;
  }
  NCR.zoneAt = zoneAt;

  // forgiving inner spike hitboxes; player box (bl..br, bb..bt) in px
  function spikeHit(L, bl, br, bb, bt) {
    for (const s of L.spikes) {
      const sl = s.x + 13, sr = s.x + T - 13;
      const sb = s.down ? s.y - T * 0.55 : s.y, st = s.down ? s.y : s.y + T * 0.55;
      if (br > sl && bl < sr && bt > sb && bb < st) return true;
    }
    return false;
  }

  function createSim(level) {
    const sim = {
      level,
      x: 0, h: 0, vy: 0, rot: 0, mode: 'cube', holding: false,
      grounded: true, dead: false, won: false, time: 0,
      portalIdx: 0,
      // per-step events for effects: reset at start of every step()
      events: { jumped: false, landed: false, portal: null },
      reset() {
        this.x = 0; this.h = 0; this.vy = 0; this.rot = 0; this.mode = 'cube'; this.holding = false;
        this.grounded = true; this.dead = false; this.won = false; this.time = 0;
        this.portalIdx = 0;
        this.events = { jumped: false, landed: false, portal: null };
      },
      clone() {
        const c = createSim(this.level);
        for (const k of ['x', 'h', 'vy', 'rot', 'mode', 'grounded', 'dead', 'won', 'time', 'portalIdx', 'holding']) c[k] = this[k];
        return c;
      },
      progress() { return Math.min(1, this.x / this.level.finish); },
      step(hold) {
        const ev = this.events = { jumped: false, landed: false, portal: null };
        if (this.dead || this.won) return;
        const L = this.level;
        const speed = zoneAt(L, this.x).speed;
        const wasGrounded = this.grounded;
        this.time += DT;
        this.holding = !!hold;

        // portals: each triggers once, when the player's centre passes portal.x
        const P = L.portals || [];
        while (this.portalIdx < P.length && this.x + S / 2 >= P[this.portalIdx].x) {
          const p = P[this.portalIdx++];
          if (p.mode !== this.mode) {
            this.mode = p.mode;
            if (p.mode === 'ship') this.rot = 0;   // cube keeps vy so it falls naturally
            this.grounded = false;
            ev.portal = p;
          }
        }
        if (this.mode === 'ship') return this._stepShip(hold, speed, wasGrounded, ev);

        if (hold && this.grounded) { this.vy = JUMP; this.grounded = false; ev.jumped = true; }

        this.x += speed * DT;
        this.vy -= G * DT;
        this.h += this.vy * DT;
        this.grounded = false;

        const pl = this.x + 1, pr = this.x + S - 1;

        // blocks
        for (const b of L.blocks) {
          if (pr <= b.x || pl >= b.x + b.w) continue;
          const top = b.y + b.h;
          if (this.h + S <= b.y || this.h >= top) continue;      // no vertical overlap
          if (this.vy <= 0 && this.h >= top - LAND_TOL) {        // landing on top
            this.h = top; this.vy = 0; this.grounded = true;
          } else { this.dead = true; return; }                   // side / underside
        }

        // ground
        if (this.h <= 0) { this.h = 0; this.vy = 0; this.grounded = true; }

        // spikes (forgiving inner hitbox)
        const bl = this.x + 5, br = this.x + S - 5, bb = this.h + 3, bt = this.h + S - 5;
        if (spikeHit(L, bl, br, bb, bt)) { this.dead = true; return; }

        if (this.grounded && !wasGrounded) ev.landed = true;

        // rotation: half-turn per jump in the air, snap to 90° on the ground
        if (this.grounded) {
          const target = Math.round(this.rot / (Math.PI / 2)) * (Math.PI / 2);
          this.rot += (target - this.rot) * Math.min(1, DT * 25);
        } else {
          this.rot += (Math.PI / (2 * JUMP / G)) * DT;
        }

        if (this.x >= L.finish) this.won = true;
      },
      // ship: hold to thrust up, release to sink; no jumping
      _stepShip(hold, speed, wasGrounded, ev) {
        const L = this.level;
        const prevH = this.h;
        this.x += speed * DT;
        this.vy += (hold ? SHIP_ACC : -SHIP_ACC) * DT;
        if (this.vy > SHIP_VMAX) this.vy = SHIP_VMAX;
        if (this.vy < -SHIP_VMAX) this.vy = -SHIP_VMAX;
        this.h += this.vy * DT;
        this.grounded = false;

        const pl = this.x + 1, pr = this.x + S - 1;
        for (const b of L.blocks) {
          if (pr <= b.x || pl >= b.x + b.w) continue;
          const top = b.y + b.h;
          if (this.h + S <= b.y || this.h >= top) continue;
          if (prevH >= top - SIDE_EPS) {                   // came from above: ride on top
            this.h = top; if (this.vy < 0) this.vy = 0; this.grounded = true;
          } else if (prevH + S <= b.y + SIDE_EPS) {        // came from below: bump head
            this.h = b.y - S; if (this.vy > 0) this.vy = 0;
          } else { this.dead = true; return; }             // block side
        }

        // ground / ceiling clamps (safe)
        if (this.h <= 0) { this.h = 0; if (this.vy < 0) this.vy = 0; this.grounded = true; }
        if (this.h + S >= SHIP_CEIL) { this.h = SHIP_CEIL - S; if (this.vy > 0) this.vy = 0; }

        const bl = this.x + 5, br = this.x + S - 5, bb = this.h + 3, bt = this.h + S - 5;
        if (spikeHit(L, bl, br, bb, bt)) { this.dead = true; return; }

        if (this.grounded && !wasGrounded) ev.landed = true;

        // tilt follows vertical speed (nose up = negative canvas rotation)
        const target = -(this.vy / SHIP_VMAX) * SHIP_TILT;
        this.rot += (target - this.rot) * Math.min(1, DT * 15);

        if (this.x >= L.finish) this.won = true;
      },
    };
    return sim;
  }
  NCR.createSim = createSim;

  if (typeof module !== 'undefined') module.exports = NCR;
})();
