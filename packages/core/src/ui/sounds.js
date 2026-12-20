'use strict';
// Sounds: the timer's chime and the typing sounds. Made on the fly with the Web Audio API, so no sound files are needed;
// the Typewriter sound plays recordings from a vault folder instead. Moved out of src/plugin.js (phase 6).
// Which keys count, and when to stay silent, stays with the plugin's key handler: it calls playKey(kind, mode).

class Sounds {
  constructor(host) { this.host = host; this._ac = null; this._noise = null; this._pack = null; this._packFor = null; this._packLoading = null; }
  get settings() { return this.host.settings.get(); }
  // Close the audio engine (when the plugin unloads).
  dispose() { if (this._ac) { try { this._ac.close(); } catch { /* ignore */ } this._ac = null; } }
  chime() {
    const ac = this.audio();
    if (!ac) return;
    const now = ac.currentTime;
    [[880, 0], [1320, 0.18]].forEach(([f, at]) => {
      const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, now + at);
      g.gain.exponentialRampToValueAtTime(0.25, now + at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.9);
      o.connect(g); g.connect(ac.destination);
      o.start(now + at); o.stop(now + at + 0.95);
    });
  }
  audio() {
    if (this._ac && this._ac.state === 'closed') this._ac = null;   // a closed engine can play nothing: make a new one
    if (!this._ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this._ac = new AC();
      const len = Math.floor(this._ac.sampleRate * 0.08);
      const buf = this._ac.createBuffer(1, len, this._ac.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this._noise = buf;
    }
    if (this._ac.state === 'suspended') this._ac.resume();
    return this._ac;
  }
  // The Typewriter sound plays recordings from a vault folder. Files are sorted by name: "return"/"carriage" = Enter, "space" = space bar,
  // "back"/"delete" = Backspace, long typing sequences and bells are skipped, any other short clip is a key strike.
  async loadSoundPack(quiet) {
    const ad = this.host.raw, root = this.host.files.normalizePath(this.settings.soundFolder || 'Typewriter sounds');
    const pack = { key: [], space: [], back: [], enter: [] }, paths = [];
    const walk = async (dir, depth) => {
      let l; try { l = await ad.list(dir); } catch { return; }
      for (const p of l.files) if (/\.(mp3|wav|ogg|m4a|flac)$/i.test(p)) paths.push(p);
      if (depth < 2) for (const f of l.folders) await walk(f, depth + 1);
    };
    await walk(root, 0);
    const ac = this.audio();
    if (ac) for (const p of paths) {
      const base = p.split('/').pop().toLowerCase();
      const ret = /return|carriage|enter|newline/.test(base);
      if (!ret && /typing|fast|slow|sequence|multiple|loop|ambien|roll|paper|rapid|series|long|bell|ding/.test(base)) continue;
      let kind = ret ? 'enter' : /back|delete/.test(base) ? 'back' : /space/.test(base) ? 'space' : 'key';   // "backspace" is Backspace, not the space bar
      try {
        const buf = await ac.decodeAudioData(await ad.readBinary(p));
        if (kind === 'enter' ? buf.duration > 8 : buf.duration > 1.5) continue;
        pack[kind].push(buf);
      } catch (e) { console.warn('Writer’s Den: could not read sound', p, e); }
    }
    this._pack = pack; this._packFor = root;
    const n = pack.key.length + pack.space.length + pack.back.length + pack.enter.length;
    if (!quiet || !n) this.host.ui.notice(n ? 'Typewriter sounds: ' + pack.key.length + ' keys, ' + pack.space.length + ' space, ' + pack.enter.length + ' return, ' + pack.back.length + ' backspace' : 'No sounds found in "' + root + '". Put the sound files in that folder (the soft sound plays meanwhile).');
    return pack;
  }
  playPack(kind) {
    const pk = this._pack, ac = this.audio();
    if (!pk || !ac) return false;
    let list = pk[kind], rate = 1, gain = 1;
    if (!list || !list.length) { list = pk.key; if (kind === 'back') { rate = 1.12; gain = 0.7; } }
    if (!list.length) return false;
    const src = ac.createBufferSource(); src.buffer = list[Math.floor(Math.random() * list.length)];
    src.playbackRate.value = rate * (0.97 + Math.random() * 0.06);
    const g = ac.createGain(); g.gain.value = Math.max(0, Math.min(1, this.settings.keyVolume)) * gain;
    src.connect(g); g.connect(ac.destination); src.start();
    return true;
  }
  playKey(kind, mode) {
    const ac = this.audio();
    if (!ac) return;
    if (mode === 'typewriter') {
      if (this._packFor === this.host.files.normalizePath(this.settings.soundFolder || 'Typewriter sounds') && this._pack) { if (this.playPack(kind)) return; }
      else if (!this._packLoading) { this._packLoading = this.loadSoundPack(true).catch((e) => console.error(e)).finally(() => { this._packLoading = null; }); }
    }
    const now = ac.currentTime, vol = Math.max(0, Math.min(1, this.settings.keyVolume));
    const out = ac.createGain();
    out.gain.value = vol;
    out.connect(ac.destination);
    const jitter = 0.85 + Math.random() * 0.3;
    const burst = (freq, q, peak, dur, type) => {
      const src = ac.createBufferSource(); src.buffer = this._noise;
      const f = ac.createBiquadFilter(); f.type = type || 'bandpass'; f.frequency.value = freq * jitter; f.Q.value = q;
      const g = ac.createGain();
      g.gain.setValueAtTime(peak, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      src.connect(f); f.connect(g); g.connect(out);
      src.start(now); src.stop(now + dur + 0.02);
    };
    const thump = (freq, peak, dur) => {
      const o = ac.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(freq * jitter, now);
      o.frequency.exponentialRampToValueAtTime(freq * 0.5, now + dur);
      const g = ac.createGain();
      g.gain.setValueAtTime(peak, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      o.connect(g); g.connect(out);
      o.start(now); o.stop(now + dur + 0.02);
    };
    if (kind === 'key') { burst(900, 0.8, 0.5, 0.035, 'lowpass'); thump(140, 0.5, 0.05); }
    else if (kind === 'space') { burst(600, 0.7, 0.55, 0.05, 'lowpass'); thump(100, 0.7, 0.07); }
    else if (kind === 'back') burst(700, 0.8, 0.4, 0.03, 'lowpass');
    else if (kind === 'enter') { burst(800, 0.7, 0.6, 0.12, 'lowpass'); thump(80, 1, 0.12); }
  }
}

module.exports = { Sounds };
