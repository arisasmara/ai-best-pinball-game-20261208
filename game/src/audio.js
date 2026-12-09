// Komodo Nights — sound.
// One job: every sound the game makes, synthesized live with WebAudio.
// No audio files, no network. All sounds are short oscillator/noise bursts
// through one master gain so the mix stays quiet and the game stays fast.

export function createAudio() {
  const audio = {
    ctx: null,
    master: null,
    muted: false,
    unlocked: false,
  };

  // Browsers only let audio start after a user gesture; call this from the
  // first key/mouse event. Safe to call repeatedly and in headless Chrome
  // (where the context may stay suspended — sounds then simply do nothing).
  audio.unlock = function unlock() {
    if (audio.unlocked) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      audio.ctx = new Ctx();
      audio.master = audio.ctx.createGain();
      audio.master.gain.value = 0.22;
      audio.master.connect(audio.ctx.destination);
      audio.unlocked = true;
      if (audio.ctx.state === 'suspended') audio.ctx.resume();
    } catch (err) {
      // No audio available (headless, blocked): the game plays silently.
      audio.ctx = null;
    }
  };

  audio.toggleMute = function toggleMute() {
    audio.muted = !audio.muted;
    if (audio.master) audio.master.gain.value = audio.muted ? 0 : 0.22;
    return audio.muted;
  };

  // One short tone: frequency sweep from f0 to f1 over `dur` seconds.
  function tone(f0, f1, dur, type, vol, when = 0) {
    if (!audio.ctx || audio.muted) return;
    try {
      const t = audio.ctx.currentTime + when;
      const osc = audio.ctx.createOscillator();
      const g = audio.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(g);
      g.connect(audio.master);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    } catch (err) { /* ignore: audio is cosmetic */ }
  }

  // A burst of filtered noise (thuds, clicks).
  function noise(dur, vol, freq, when = 0) {
    if (!audio.ctx || audio.muted) return;
    try {
      const t = audio.ctx.currentTime + when;
      const len = Math.max(1, Math.floor(audio.ctx.sampleRate * dur));
      const buf = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = audio.ctx.createBufferSource();
      src.buffer = buf;
      const filter = audio.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = freq;
      const g = audio.ctx.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(filter);
      filter.connect(g);
      g.connect(audio.master);
      src.start(t);
    } catch (err) { /* ignore */ }
  }

  audio.flipper = function flipper() { tone(320, 180, 0.07, 'square', 0.25); noise(0.05, 0.2, 1200); };
  audio.bumper = function bumper() { tone(180, 90, 0.12, 'sine', 0.5); tone(880, 1320, 0.09, 'triangle', 0.22); };
  audio.sling = function sling() { tone(520, 240, 0.08, 'sawtooth', 0.2); };
  audio.target = function target() { tone(660, 660, 0.08, 'triangle', 0.3); tone(990, 990, 0.1, 'triangle', 0.25, 0.07); };
  audio.rollover = function rollover() { tone(520, 780, 0.1, 'sine', 0.28); };
  audio.ramp = function ramp() {
    tone(440, 440, 0.09, 'triangle', 0.28);
    tone(554, 554, 0.09, 'triangle', 0.28, 0.08);
    tone(659, 659, 0.09, 'triangle', 0.28, 0.16);
    tone(880, 880, 0.14, 'triangle', 0.3, 0.24);
  };
  audio.spinner = function spinner() { tone(700, 1400, 0.08, 'sine', 0.2); };
  audio.launch = function launch() { noise(0.18, 0.3, 900); tone(200, 600, 0.16, 'sine', 0.2); };
  audio.drain = function drain() { tone(392, 392, 0.12, 'triangle', 0.28); tone(311, 311, 0.12, 'triangle', 0.28, 0.12); tone(233, 180, 0.22, 'triangle', 0.28, 0.24); };
  audio.gameOver = function gameOver() {
    tone(523, 523, 0.14, 'triangle', 0.28);
    tone(659, 659, 0.14, 'triangle', 0.28, 0.14);
    tone(784, 784, 0.2, 'triangle', 0.28, 0.28);
    tone(1047, 1047, 0.3, 'triangle', 0.3, 0.42);
  };
  audio.bank = function bank() {
    tone(523, 523, 0.1, 'triangle', 0.3);
    tone(659, 659, 0.1, 'triangle', 0.3, 0.09);
    tone(784, 784, 0.1, 'triangle', 0.3, 0.18);
    tone(1047, 1047, 0.18, 'triangle', 0.32, 0.27);
  };

  return audio;
}
