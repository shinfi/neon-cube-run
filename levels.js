'use strict';
/* Level data. Owner: levels.
   All helper arguments are in TILES; y = height above ground (tiles).
     spike(x, n=1, y=0)       upward spike(s), base at height y
     spikeDown(x, n=1, y)     hanging spike(s), base (ceiling underside) at height y, pointing down
     block(x, w, h, y=0)      solid block, bottom at height y
     zone(x, speed, hue, name) speed in px/s, hue 0-360, banner name
     portal(x, mode)          'ship' | 'cube', triggers when player passes x
     finish(x)                finish line
   Resulting level object (pixels): { name, blocks, spikes, portals, zones, finish } */
(function () {
  const NCR = globalThis.NCR = globalThis.NCR || {};
  const T = NCR.T = 40;

  function buildLevel(name, fn) {
    const L = { name, blocks: [], spikes: [], portals: [], zones: [], finish: 0 };
    const api = {
      spike: (x, n = 1, y = 0) => { for (let i = 0; i < n; i++) L.spikes.push({ x: (x + i) * T, y: y * T, down: false }); },
      spikeDown: (x, n = 1, y) => { for (let i = 0; i < n; i++) L.spikes.push({ x: (x + i) * T, y: y * T, down: true }); },
      block: (x, w, h, y = 0) => L.blocks.push({ x: x * T, y: y * T, w: w * T, h: h * T }),
      zone: (x, speed, hue, zname) => L.zones.push({ x: x * T, speed, hue, name: zname }),
      portal: (x, mode) => L.portals.push({ x: x * T, mode }),
      finish: x => { L.finish = x * T; },
    };
    fn(api);
    L.zones.sort((a, b) => a.x - b.x);
    L.portals.sort((a, b) => a.x - b.x);
    return L;
  }
  NCR.buildLevel = buildLevel;

  /* Ship corridor helper (levels 3-4). segs is a list of:
       [len, center, gap]        tunnel segment: open band of `gap` tiles centred at `center`
                                 (measured to spike tips), spiked block floor/ceiling around it
       ['open', len]             empty air
       ['float', len, y, h]      open air with one floating block (bottom y, height h)
     Returns the x after the last segment. */
  function corridor(api, x, segs) {
    const { spike, spikeDown, block } = api;
    for (const sg of segs) {
      if (sg[0] === 'open') { x += sg[1]; continue; }
      if (sg[0] === 'float') { block(x + 1, sg[1] - 2, sg[3], sg[2]); x += sg[1]; continue; }
      const [len, c, gap] = sg;
      const lo = c - gap / 2, hi = c + gap / 2;
      if (lo >= 1) { if (lo > 1) block(x, len, lo - 1); spike(x, len, lo - 1); }
      else if (lo > 0) block(x, len, lo);
      if (hi <= 8) { block(x, len, 8 - hi, hi + 1); spikeDown(x, len, hi + 1); }
      else if (hi < 9) block(x, len, 9 - hi, hi);
      x += len;
    }
    return x;
  }

  NCR.LEVELS = [
    buildLevel('Neon Steps', ({ spike, block, zone, finish }) => {
      // 1 · Warm-up: single spikes, lots of room
      zone(0, 340, 255, 'Warm-up');
      spike(14); spike(24); spike(33); spike(42); spike(50, 2); spike(60);

      // 2 · Doubles and first blocks
      zone(68, 360, 285, 'Step Up');
      spike(72, 2); block(80, 3, 1); spike(90, 2);
      block(98, 2, 1); block(100, 3, 2); spike(110, 2);

      // 3 · Triples and stairs over spike pits
      zone(118, 380, 320, 'Pits');
      spike(120, 3);
      block(130, 3, 1); spike(133, 2); block(135, 3, 2); spike(138, 2); block(140, 3, 1);
      spike(151, 3);

      // 4 · Speed up, tighter spacing
      zone(158, 420, 15, 'Faster');
      spike(162); spike(170); spike(178, 2); spike(186, 2); spike(194, 3);
      block(203, 7, 1); spike(207, 1, 1);
      spike(217, 3);

      // 5 · Final gauntlet
      zone(224, 480, 120, 'Gauntlet');
      spike(229, 2); spike(238, 3);
      block(247, 7, 1); block(254, 7, 2); block(261, 7, 3); spike(268, 4);
      spike(280); spike(289, 3); spike(298, 2);

      finish(310);
    }),

    buildLevel('Pulse', ({ spike, block, zone, finish }) => {
      // 1 · Heartbeat: steady single/double beat, first spike on a block top
      zone(0, 360, 185, 'Heartbeat');
      spike(14); spike(22); spike(30, 2); spike(40); spike(48, 2);
      block(58, 10, 1); spike(63, 1, 1);
      spike(75, 2);

      // 2 · Floaters: platforms hovering over spike beds, a floating staircase
      zone(82, 380, 205, 'Floaters');
      spike(86, 6); block(86, 6, 0.5, 1);
      spike(98, 2);
      spike(105, 14); block(105, 4, 0.5, 1); block(110, 4, 0.5, 2); block(115, 4, 0.5, 3);
      spike(125);
      block(131, 6, 1); block(137, 5, 2); spike(142, 2);
      spike(150, 3);
      block(158, 9, 1); spike(162, 1, 1);

      // 3 · Syncopate: off-beat rhythm, hop between spiked gaps
      zone(172, 400, 165, 'Syncopate');
      spike(176); spike(182); spike(188, 2); spike(196); spike(202); spike(208, 2);
      block(216, 4, 1); spike(220, 2); block(222, 4, 1); spike(226, 2); block(228, 4, 1);
      spike(239, 3);
      spike(248, 11); block(248, 3, 0.5, 1); block(254, 3, 0.5, 1.5);
      spike(266, 2);

      // 4 · Rush: faster, spiked block tops and a three-step climb
      zone(272, 430, 45, 'Rush');
      spike(276, 2); spike(284, 3);
      block(293, 10, 1); spike(297, 1, 1);
      spike(310); spike(316, 2); spike(323, 3);
      block(330, 6, 1); block(336, 6, 2); block(342, 6, 3); spike(348, 3);
      spike(358, 2); spike(365, 2);

      // 5 · Flatline: fastest stretch, everything at once
      zone(370, 450, 330, 'Flatline');
      spike(374, 3);
      block(383, 6, 1); spike(389, 2); block(391, 6, 2); spike(397, 3);
      spike(409); spike(415, 2); spike(422, 3);
      block(431, 12, 1); spike(436, 1, 1);
      spike(452, 3); spike(462, 2);

      finish(474);
    }),

    buildLevel('Skyway', (api) => {
      const { spike, block, zone, portal, finish } = api;
      // 1 · Runway: cube warm-up
      zone(0, 380, 200, 'Runway');
      spike(14); spike(22, 2); block(31, 4, 1); spike(35, 2);
      spike(45, 3);
      block(54, 8, 1); spike(58, 1, 1);
      spike(69, 8); block(69, 4, 0.5, 1); block(74, 3, 0.5, 1.5);
      spike(85, 2);
      block(93, 4, 1); block(97, 4, 2); spike(101, 2);
      spike(110, 3); spike(118, 2);

      // 2 · Updraft: first ship corridor, wide gaps (3+ tiles)
      portal(126, 'ship');
      zone(126, 380, 230, 'Updraft');
      let x = corridor(api, 126, [
        ['open', 8],
        [8, 2.5, 4], [8, 3.5, 4], [8, 4.5, 4], [8, 4, 3.5], [8, 3, 3.5], [8, 3, 3], [8, 4, 3],
        ['float', 10, 3.5, 1.5],
      ]);

      // 3 · Cloudline: narrower ship corridor (down to 2.5 tiles)
      zone(x, 400, 260, 'Cloudline');
      x = corridor(api, x, [
        [8, 5, 3], [8, 6, 3], [8, 5.5, 2.75], [8, 4.5, 2.75], [8, 4, 2.5], [8, 4.5, 2.5],
        [8, 3.5, 2.5], [8, 3, 2.75], [8, 2, 3], [8, 1.5, 3.5],
        ['open', 2],
      ]);
      portal(x, 'cube');

      // 4 · Touchdown: back on the ground
      const c = x + 10;
      zone(x, 410, 300, 'Touchdown');
      spike(c); spike(c + 8, 2);
      block(c + 17, 9, 1); spike(c + 21, 1, 1);
      spike(c + 32, 3);
      spike(c + 41, 9); block(c + 41, 3, 0.5, 1); block(c + 46, 4, 0.5, 2);
      spike(c + 58, 2);

      // 5 · Last Light: finale
      const d = c + 66;
      zone(d, 430, 20, 'Last Light');
      spike(d + 4, 3);
      block(d + 12, 6, 1); block(d + 18, 6, 2); block(d + 24, 6, 3); spike(d + 30, 3);
      spike(d + 39, 2); spike(d + 47, 3);
      block(d + 56, 10, 1); spike(d + 60, 1, 1);
      spike(d + 72, 3);
      spike(d + 81, 8); block(d + 81, 8, 0.5, 1); spike(d + 85, 1, 1.5);
      spike(d + 96, 2); spike(d + 104, 3);
      finish(d + 116);
    }),

    buildLevel('Overdrive', (api) => {
      const { spike, block, zone, portal, finish } = api;
      // 1 · Ignition: fast from the start
      zone(0, 440, 140, 'Ignition');
      spike(16, 2); spike(25, 3);
      block(35, 10, 1); spike(40, 1, 1);
      spike(52, 3); spike(62, 2);
      spike(71, 10); block(71, 4, 0.5, 1); block(77, 4, 0.5, 2);
      spike(91, 3);

      // 2 · Afterburner: first ship, short segments, gaps 3 -> 2.75
      portal(100, 'ship');
      zone(100, 470, 175, 'Afterburner');
      let x = corridor(api, 100, [
        ['open', 8],
        [6, 2, 3.5], [6, 3, 3], [6, 4, 3], [6, 5, 3], [6, 4, 3], [6, 3, 2.75], [6, 2.5, 2.75],
        [6, 3.5, 2.75], [6, 4.5, 2.75], [6, 3.5, 3], [6, 2, 3],
        ['open', 2],
      ]);
      portal(x, 'cube');

      // 3 · Redline: tight cube section
      const c = x + 10;
      zone(x, 480, 300, 'Redline');
      spike(c, 3); spike(c + 10, 3);
      block(c + 20, 5, 1); spike(c + 25, 2); block(c + 27, 5, 2); spike(c + 32, 3);
      spike(c + 42, 2);
      block(c + 51, 12, 1); spike(c + 56, 1, 1);
      spike(c + 70, 3);
      spike(c + 80, 12); block(c + 80, 4, 0.5, 1); block(c + 86, 6, 0.5, 2);
      spike(c + 100, 2);

      // 4 · Overdrive: second ship, top speed, gaps down to 2.5
      const s2 = c + 108;
      portal(s2, 'ship');
      zone(s2, 520, 350, 'Overdrive');
      x = corridor(api, s2, [
        ['open', 8],
        [6, 2, 3], [6, 3, 2.75], [6, 4, 2.75], [6, 5, 2.75], [6, 6, 2.75], [6, 5.5, 2.5],
        [6, 5, 2.5], [6, 4.5, 2.5], [6, 4, 2.5], [6, 3.5, 2.5], [6, 3, 2.5],
        ['float', 10, 2.5, 3],
        [6, 2.5, 2.75], [6, 1.5, 3],
        ['open', 2],
      ]);
      portal(x, 'cube');

      // 5 · Meltdown: final cube sprint at top speed
      const d = x + 10;
      zone(x, 520, 40, 'Meltdown');
      spike(d, 3); spike(d + 11, 2); spike(d + 20, 3);
      block(d + 29, 7, 1); block(d + 36, 7, 2); block(d + 43, 7, 3); spike(d + 50, 4);
      spike(d + 62, 3);
      block(d + 72, 20, 1); spike(d + 78, 1, 1); spike(d + 87, 1, 1);
      spike(d + 102, 3); spike(d + 113, 3);
      spike(d + 123, 12); block(d + 123, 5, 0.5, 1); block(d + 130, 5, 0.5, 2);
      spike(d + 143, 2); spike(d + 152, 3);
      finish(d + 164);
    }),
  ];

  if (typeof module !== 'undefined') module.exports = NCR;
})();
