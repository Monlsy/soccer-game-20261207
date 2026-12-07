// Every sound is synthesised with WebAudio — no audio files, no network.
// A short kick thump, a referee whistle, a goal horn, a crowd swell made from
// filtered noise, and a soft click for the menus. The context is created on the
// first user gesture (browsers block audio before one); M toggles mute.

export function createAudio() {
  let ctx = null;
  let master = null;
  let noiseBuffer = null;
  let muted = false;
  // The crowd ambience loop, started once the context exists.
  let ambience = null;

  function ensure() {
    if (ctx !== null) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.9;
      master.connect(ctx.destination);
      // One second of white noise, reused by the crowd and the whistle.
      noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    } catch {
      ctx = null;
      return false;
    }
    return true;
  }

  function unlock() {
    if (!ensure()) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    startAmbience();
  }

  function startAmbience() {
    if (ambience !== null || ctx === null) return;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 500;
    filter.Q.value = 0.6;
    const gain = ctx.createGain();
    gain.gain.value = 0.015;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start();
    ambience = { source, gain };
  }

  /** The crowd gets louder for a moment (a near miss, a save, a goal). */
  function swell(level, seconds) {
    if (!ensure() || ambience === null) return;
    const now = ctx.currentTime;
    ambience.gain.gain.cancelScheduledValues(now);
    ambience.gain.gain.setValueAtTime(ambience.gain.gain.value, now);
    ambience.gain.gain.linearRampToValueAtTime(level, now + 0.15);
    ambience.gain.gain.linearRampToValueAtTime(0.015, now + seconds);
  }

  function tone(freq, start, dur, type, vol, slideTo) {
    if (!ensure()) return;
    const now = ctx.currentTime + start;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + dur + 0.05);
  }

  function noiseBurst(start, dur, filterFreq, vol) {
    if (!ensure()) return;
    const now = ctx.currentTime + start;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(now);
    source.stop(now + dur + 0.05);
  }

  return {
    unlock,
    isMuted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      if (master !== null) master.gain.value = muted ? 0 : 0.9;
      return muted;
    },
    /** A boot hitting the ball: low thump, harder for a shot. */
    kick(hard) {
      tone(hard ? 150 : 110, 0, 0.12, 'sine', hard ? 0.55 : 0.35, 55);
      noiseBurst(0, 0.06, 900, hard ? 0.25 : 0.12);
    },
    /** A soft menu click. */
    click() {
      tone(880, 0, 0.06, 'triangle', 0.18);
    },
    /** The ball rattling the woodwork. */
    post() {
      tone(320, 0, 0.18, 'square', 0.16, 180);
    },
    /** The referee's whistle: one blast, or three short blasts for full time. */
    whistle(blasts) {
      for (let i = 0; i < blasts; i += 1) {
        const at = i * 0.35;
        tone(2350, at, 0.28, 'square', 0.1);
        tone(2480, at, 0.28, 'square', 0.07);
        noiseBurst(at, 0.28, 4000, 0.05);
      }
    },
    /** The goal horn: a rising brass-like chord, then the crowd roars. */
    horn() {
      tone(196, 0, 0.9, 'sawtooth', 0.22, 220);
      tone(294, 0, 0.9, 'sawtooth', 0.18, 330);
      tone(392, 0.05, 0.85, 'sawtooth', 0.14, 440);
      swell(0.22, 3.2);
    },
    /** A near miss or a big save: the crowd gasps. */
    gasp() {
      swell(0.12, 1.2);
    },
  };
}
