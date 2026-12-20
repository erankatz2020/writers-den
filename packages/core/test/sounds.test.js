'use strict';
// The chime and the typing sounds, with a fake Web Audio engine: we count what gets built and started.
const test = require('node:test');
const assert = require('node:assert/strict');
const { Sounds } = require('../src/ui/sounds');
const { fakeHost } = require('./fake-host');

if (typeof window === 'undefined') global.window = globalThis;
function fakeAudio(log) {
  const node = (kind) => {
    const n = { kind, connect() { return n; }, start() { log.push('start:' + kind); }, stop() {}, frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, Q: { value: 0 }, playbackRate: { value: 1 } };
    return n;
  };
  return class FakeAC {
    constructor() { this.sampleRate = 8000; this.currentTime = 0; this.state = 'running'; this.destination = {}; log.push('new'); }
    createBuffer(ch, len) { return { duration: len / 8000, getChannelData: () => new Float32Array(len) }; }
    createOscillator() { return node('osc'); }
    createGain() { return node('gain'); }
    createBiquadFilter() { return node('filter'); }
    createBufferSource() { return node('src'); }
    async decodeAudioData(data) { return { duration: data.dur || 0.2, data }; }
    close() { log.push('close'); }
  };
}
function make(settings) {
  const log = [];
  window.AudioContext = fakeAudio(log);
  const host = fakeHost({});
  host.state.settings = Object.assign({ keySound: 'soft', keyVolume: 0.5, soundFolder: 'Typewriter sounds' }, settings);
  host.settings = { get: () => host.state.settings, save: async () => {} };
  return { host, log, s: new Sounds(host) };
}

test('the chime is two notes, and the audio engine is made once and closed on dispose', () => {
  const { log, s } = make();
  s.chime(); s.chime();
  assert.equal(log.filter((x) => x === 'new').length, 1);
  assert.equal(log.filter((x) => x === 'start:osc').length, 4);
  s.dispose();
  assert.ok(log.includes('close'));
});

test('a soft key sound makes a short click, and each kind of key sounds a little different', () => {
  const { log, s } = make();
  s.playKey('key', 'soft');
  assert.deepEqual(log.filter((x) => /^start/.test(x)), ['start:src', 'start:osc']);
  log.length = 0; s.playKey('back', 'soft');
  assert.deepEqual(log.filter((x) => /^start/.test(x)), ['start:src'], 'backspace is only a tick');
  log.length = 0; s.playKey('enter', 'soft');
  assert.deepEqual(log.filter((x) => /^start/.test(x)), ['start:src', 'start:osc']);
});

test('no audio support means silence, not an error', () => {
  const { s } = make();
  window.AudioContext = undefined; window.webkitAudioContext = undefined;
  assert.doesNotThrow(() => { s.chime(); s.playKey('key', 'soft'); });
  assert.equal(s.audio(), null);
});

test('the Typewriter sound reads a vault folder: each file goes where its name says, long and bell sounds are skipped', async () => {
  const { host, s } = make({ keySound: 'typewriter' });
  const buf = (dur) => Object.assign(new ArrayBuffer(1), { dur });
  host.state.raw.set('Typewriter sounds/key1.wav', buf(0.2));
  host.state.raw.set('Typewriter sounds/key2.wav', buf(0.3));
  host.state.raw.set('Typewriter sounds/space.wav', buf(0.4));
  host.state.raw.set('Typewriter sounds/return.wav', buf(2));
  host.state.raw.set('Typewriter sounds/backspace.mp3', buf(0.2));
  host.state.raw.set('Typewriter sounds/bell.wav', buf(1));
  host.state.raw.set('Typewriter sounds/fast typing.wav', buf(1));
  host.state.raw.set('Typewriter sounds/long.wav', buf(5));
  host.state.raw.set('Typewriter sounds/notes.txt', 'x');
  const pack = await s.loadSoundPack(false);
  assert.deepEqual([pack.key.length, pack.space.length, pack.enter.length, pack.back.length], [2, 1, 1, 1]);
  assert.ok(host.calls.some((c) => /Typewriter sounds: 2 keys, 1 space, 1 return, 1 backspace/.test(c)), host.calls.join('|'));
});

test('with the pack loaded a key plays a recording; a kind with none falls back to a key recording, and Typewriter mode loads the pack on first use', async () => {
  const { host, log, s } = make({ keySound: 'typewriter' });
  host.state.raw.set('Typewriter sounds/key1.wav', Object.assign(new ArrayBuffer(1), { dur: 0.2 }));
  s.playKey('key', 'typewriter');   // first use: plays the synthesized click and starts loading the pack
  await s._packLoading;
  assert.equal(s._pack.key.length, 1);
  log.length = 0;
  s.playKey('key', 'typewriter');
  assert.deepEqual(log.filter((x) => /^start/.test(x)), ['start:src'], 'a recording, not the synthesized click');
  log.length = 0;
  s.playKey('enter', 'typewriter');
  assert.deepEqual(log.filter((x) => /^start/.test(x)), ['start:src'], 'no return recording: a key recording stands in');
});

test('an audio engine that was closed is replaced, so sound keeps working', () => {
  const { log, s } = make();
  const first = s.audio();
  first.state = 'closed';
  const second = s.audio();
  assert.notEqual(second, first);
  assert.equal(log.filter((x) => x === 'new').length, 2);
  s.playKey('key', 'soft');
  assert.ok(log.includes('start:src'));
});
