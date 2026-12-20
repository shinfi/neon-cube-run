/* Sound effects via Web Audio.
   Audio data comes from sounds-data.js (base64 copies of sounds/*.mp3) so it
   decodes even when index.html is opened straight from disk.
   The AudioContext is resumed on the first key/click/touch (browser autoplay rule).
   SFX.play('jump') / SFX.play('death'). */
(function () {
  // Gain per sound (death sits a few dB above the jump).
  const GAIN = { jump: 1.6, death: 0.4 };
  // Optional trim: start offset and length in seconds, with a short fade-out.
  // e.g. TRIM = { jump: { start: 0.2, length: 0.45 } }
  const TRIM = {};

  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = AC ? new AC() : null;
  const buffers = {};

  function b64ToArrayBuffer(b64) {
    const bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  if (ctx && window.SFX_DATA) {
    for (const k in window.SFX_DATA) {
      ctx.decodeAudioData(b64ToArrayBuffer(window.SFX_DATA[k]))
        .then(buf => { buffers[k] = buf; })
        .catch(err => console.warn('SFX decode failed:', k, err));
    }
  }

  function unlock() { if (ctx && ctx.state !== 'running') ctx.resume(); }
  ['keydown', 'mousedown', 'touchstart', 'pointerdown'].forEach(ev =>
    window.addEventListener(ev, unlock, { capture: true }));

  window.SFX = {
    play(name) {
      if (!ctx || !buffers[name]) return;
      unlock();
      const src = ctx.createBufferSource();
      src.buffer = buffers[name];
      const g = ctx.createGain();
      const vol = GAIN[name] ?? 1, t = TRIM[name], now = ctx.currentTime;
      g.gain.value = vol;
      src.connect(g).connect(ctx.destination);
      if (t) {
        const fade = Math.min(0.15, t.length / 3);
        g.gain.setValueAtTime(vol, now + t.length - fade);
        g.gain.linearRampToValueAtTime(0, now + t.length);
        src.start(now, t.start, t.length);
      } else {
        src.start(now);
      }
    }
  };
})();
