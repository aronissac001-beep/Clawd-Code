// W5.7 (EMBERCROWN-WORLD.md 6.6): the soundscape and the hold's score on a fake Web Audio graph.
// Oracle: no node leak after 100 bed changes (and 100 score changes); the Battery saver rule holds (music off,
// ambience at half rate). Plus the pure mix rows of 6.6.
import test from 'node:test';
import assert from 'node:assert/strict';
import { audio, SEASON_THEMES, STING_NAMES, composedTheme, audioMix } from '../../js/engine/audio.js';
import { Ambience, newScene, sceneOf, bedTargets, eventRates, musicLayers, seasonTheme, scoreTheme, dangerOf, AMBIENCE_KINDS, ambienceParams } from '../../js/engine/audio/ambience.js';
import { SCORE, SCORE_KEYS, SEASON_KEYS } from '../../js/engine/audio/themes.js';
import { scoreSeed } from '../../js/engine/audio/composer.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY, DAYS_PER_SEASON } from '../../js/game/core/time.js';

// ---- a fake AudioContext: counts live nodes (connected, not yet disconnected) and ends sources on the clock ----
class Param {
  constructor(v = 0) { this.value = v; }
  setValueAtTime(v) { this.value = v; return this; }
  setTargetAtTime(v) { this.value = v; return this; }
  linearRampToValueAtTime(v) { this.value = v; return this; }
  exponentialRampToValueAtTime(v) { this.value = v; return this; }
  cancelScheduledValues() { return this; }
}
class FakeCtx {
  constructor(sr = 8000) {
    this.sampleRate = sr; this.currentTime = 0; this.state = 'running';
    this.live = new Set(); this.made = 0; this.sources = new Set();
    this.destination = this.node('destination');
  }
  node(kind, params = {}) {
    const c = this, n = { kind, context: c, ...params };
    for (const k in params) if (params[k] instanceof Param) n[k] = params[k];
    n.connect = (d) => { c.live.add(n); return d; };
    n.disconnect = () => { c.live.delete(n); };
    this.made++;
    return n;
  }
  src(kind, params) {
    const n = this.node(kind, params), c = this;
    n.start = (t = 0) => { n.t0 = t; c.sources.add(n); };
    n.stop = (t) => { n.t1 = t === undefined ? c.currentTime : t; };
    n.onended = null;
    return n;
  }
  createGain() { return this.node('gain', { gain: new Param(1) }); }
  createBiquadFilter() { return this.node('filter', { frequency: new Param(350), Q: new Param(1), type: 'lowpass' }); }
  createStereoPanner() { return this.node('pan', { pan: new Param(0) }); }
  createDynamicsCompressor() { return this.node('comp', { threshold: new Param(-24), ratio: new Param(12) }); }
  createOscillator() { return this.src('osc', { frequency: new Param(440), detune: new Param(0), type: 'sine' }); }
  createBufferSource() { return this.src('buf', { playbackRate: new Param(1), buffer: null, loop: false }); }
  createBuffer(ch, len, sr) { const d = new Float32Array(len); return { length: len, sampleRate: sr, duration: len / sr, numberOfChannels: ch, getChannelData: () => d }; }
  resume() { this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  /** Move the clock and end every source whose stop time passed (its onended fires once). */
  advance(dt) {
    this.currentTime += dt;
    for (const n of this.sources) {
      // a buffer that is not looped ends by itself when it runs out
      const natural = n.kind === 'buf' && n.buffer && !n.loop ? n.t0 + n.buffer.duration / Math.max(0.01, n.playbackRate.value) : Infinity;
      const end = Math.min(n.t1 === undefined ? Infinity : n.t1, natural);
      if (end <= this.currentTime) { this.sources.delete(n); if (n.onended) n.onended(); }
    }
  }
}

function freshEngine() {
  const c = new FakeCtx();
  audio.ctx = c; audio.mode = 'silent'; audio.inst = null; audio.muted = false; audio.vol = { music: 0.6, sfx: 0.8 };
  audio.r = null; audio.cues.length = 0; audio.bustleN = 0; audio.lastSting = -99; audio.made = 0; audio.live = 0;
  audio.peak = 0; audio.dropped = 0; audio.vEnd.fill(0); audio.calm = false; audio.musicLevel = 'full'; audio.setHold(0, 0); audio.modeSeed = 0; audio.layers = { pulse: 0.5, tension: 0, night: 0, depth: 0 };
  audio.build(); audio.makeInstruments();
  return c;
}
/** Run the ambience for `secs` of audio time at 60 frames a second. */
function run(c, amb, secs, kind, season, scene) {
  const frames = Math.round(secs * 60);
  for (let f = 0; f < frames; f++) { c.advance(1 / 60); amb.tick(kind, season, scene); }
}
const sceneWith = (o) => Object.assign(newScene(), { ok: 1 }, o);

test('6.6 beds: wind, two rain beds, local beds with a panner each, all from the scene', () => {
  const calm = bedTargets(sceneWith({ wind: 0.1, surface: 1 })), gale = bedTargets(sceneWith({ wind: 0.9, surface: 1 }));
  assert.ok(gale.wind.g > calm.wind.g * 3 && gale.wind.f > calm.wind.f, 'wind gain and filter follow wind.speed');
  const drizzle = bedTargets(sceneWith({ surface: 1, rain: 0.6, storm: 0 })), storm = bedTargets(sceneWith({ surface: 1, rain: 1, storm: 1, wind: 0.9 }));
  assert.ok(drizzle.drizzle.g > 0 && drizzle.storm.g === 0, 'drizzle bed');
  assert.ok(storm.storm.g > 0 && storm.drizzle.g === 0, 'storm bed');
  const deep = bedTargets(sceneWith({ surface: 0, depth: 6, wind: 0.9, rain: 1, storm: 1 }));
  assert.equal(deep.wind.g + deep.storm.g, 0, 'no weather beds deep underground');
  const local = bedTargets(sceneWith({ water: 1, waterPan: -0.5, fire: 0.5, firePan: 0.4, forge: 1, forgePan: 0.1 }));
  assert.ok(local.water.g > 0 && local.fire.g > 0 && local.forge.g > 0);
  assert.deepEqual([local.water.pan, local.fire.pan, local.forge.pan], [-0.5, 0.4, 0.1]);
});

test('6.6 events: dawn chorus 05:00-08:00, Highsun crickets, owls, frogs near fen after rain, thunder, underground', () => {
  const at = (o) => eventRates(sceneWith({ surface: 1, ...o }));
  assert.ok(at({ hour: 6.5 }).bird > 3 * at({ hour: 12 }).bird, 'the chorus peaks at dawn');
  assert.ok(at({ hour: 0, night: 1, season: 1 }).cricket > 0 && at({ hour: 0, night: 1, season: 0 }).cricket === 0, 'crickets in Highsun nights only');
  assert.ok(at({ night: 1 }).owl > 0 && at({ night: 0 }).owl === 0, 'owls at night');
  assert.ok(at({ fen: 1, wet: 0.8 }).frog > 0 && at({ fen: 0, wet: 0.8 }).frog === 0 && at({ fen: 1, wet: 0 }).frog === 0, 'frogs: fen after rain');
  assert.ok(at({ storm: 1, rain: 1, wind: 0.9 }).thunder > 0 && at({}).thunder === 0, 'thunder in storms');
  const cav = eventRates(sceneWith({ surface: 0, kind: 'caverns', depth: 6 }));
  assert.ok(cav.drip > 0 && cav.bird === 0, 'cavern drips');
  assert.ok(eventRates(sceneWith({ surface: 0, kind: 'ember', depth: 12 })).crackle > 0, 'ember crackle');
  assert.ok(eventRates(sceneWith({ steam: 1 })).hiss > 0 && eventRates(sceneWith({ foul: 1 })).cough > 0, 'steam hiss, foul-air cough');
});

test('6.6 score: season themes, layers keyed to state, stingers named', () => {
  assert.deepEqual([0, 1, 2, 3].map(seasonTheme), SEASON_THEMES);
  assert.deepEqual([...SEASON_THEMES], [...SEASON_KEYS]);
  for (const k of SCORE_KEYS) {
    const th = composedTheme(k, scoreSeed(99, 1, k)), d = SCORE[k];
    assert.ok(th.hold && th.composed && th.lv.ten > 0 && th.lv.nite > 0, k);
    assert.ok(th.bpm >= d.tempo[0] && th.bpm <= d.tempo[1] && th.root >= d.roots[0] && th.root <= d.roots[1], `${k} tempo ${th.bpm} root ${th.root}`);
  }
  const L = musicLayers(sceneWith({ season: 2, tension: 0.8, night: 1, depth: 8, bustle: 1 }));
  assert.equal(L.mode, 'ashfall'); assert.equal(L.tension, 0.8); assert.equal(L.night, 1); assert.equal(L.depth, 0);
  assert.ok(musicLayers(sceneWith({ bustle: 1 })).pulse > musicLayers(sceneWith({ bustle: 0 })).pulse, 'pulse follows bustle');
  assert.deepEqual([...STING_NAMES].sort(), ['beast', 'birth', 'death', 'season', 'snow', 'storm']);
});

test('v0.8 SND: depth themes follow the viewed band; the war theme only for a sighted foe on the map', () => {
  assert.deepEqual(['surface', 'soil', 'stone', 'caverns', 'ember'].map((k) => scoreTheme(k, 3)), ['deepcold', 'deepcold', 'stone', 'caverns', 'ember']);
  const at = (o) => musicLayers(sceneWith(o));
  assert.equal(at({ kind: 'caverns', season: 1 }).mode, 'caverns');
  assert.equal(at({ kind: 'ember', season: 0 }).mode, 'ember');
  assert.equal(at({ kind: 'soil', season: 1 }).mode, 'highsun'); assert.equal(at({ kind: 'soil', season: 1 }).depth, 0.6);
  assert.equal(at({ kind: 'stone', war: 1, tension: 1 }).mode, 'war');
  // dangerOf: unseen arrivals never count; sighted and imminent raise tension; foes on the map bring war
  const st = (queue, raids = [], gb = null) => ({ st: { queue, gb: { on: gb } }, raids });
  assert.deepEqual(dangerOf(st([{ stage: 'queued' }, { stage: 'omen' }])), { tension: 0, war: 0, foes: 0, beast: 0 }, 'the arrivals queue stays secret');
  assert.equal(dangerOf(st([{ stage: 'sighted' }])).tension, 0.55);
  assert.equal(dangerOf(st([{ stage: 'imminent' }, { stage: 'queued' }])).tension, 0.85);
  const w = dangerOf(st([], [{ stage: 'active', members: [4, 5, 6] }]));
  assert.equal(w.war, 1); assert.equal(w.foes, 3); assert.equal(w.tension, 1);
  assert.equal(dangerOf(st([], [{ stage: 'active', members: [] }])).war, 0, 'the last foe gone: no war');
  assert.equal(dangerOf(st([], [{ stage: 'retreat', members: [9] }])).war, 1, 'fleeing foes are still on the map');
  assert.equal(dangerOf(st([], [], { raid: 1, key: 'x' })).war, 1, 'a great beast on the map');
});

test('v0.8 SND: settings map to the mix (old saves: Volume for both; Off, Quiet, saver, reduce motion)', () => {
  const old = audioMix({ sound: true, music: true, volume: 50 });
  assert.equal(old.music, 0.5); assert.equal(old.sfx, 0.5); assert.equal(old.level, 'full'); assert.equal(old.score, true);
  const two = audioMix({ volume: 50, musicVolume: 20, effectsVolume: 90 });
  assert.equal(two.music, 0.2); assert.equal(two.sfx, 0.9);
  assert.equal(audioMix({ musicVolume: -1, volume: 70 }).music, 0.7, '-1 follows Volume');
  const off = audioMix({ musicLevel: 'off' });
  assert.equal(off.score, false); assert.ok(off.ambience > 0, 'Music: Off keeps the ambience');
  assert.equal(audioMix({ musicLevel: 'quiet' }).level, 'quiet');
  assert.equal(audioMix({ batterySaver: true }).score, false);
  const mute = audioMix({ music: false, sound: false });
  assert.equal(mute.music + mute.ambience + mute.sfx, 0); assert.equal(mute.muted, true);
  assert.equal(audioMix({ reduceMotion: true }).calm, true);
  // the engine: Quiet scales the music bus, Off silences it
  const c = freshEngine();
  audio.applyMix(audioMix({ volume: 100, musicLevel: 'quiet' })); const q = audio.musicBus.gain.value;
  audio.applyMix(audioMix({ volume: 100 })); const f = audio.musicBus.gain.value;
  audio.applyMix(audioMix({ volume: 100, musicLevel: 'off' })); const o = audio.musicBus.gain.value;
  assert.ok(q > 0 && q < f * 0.5 && o === 0, `quiet ${q} full ${f} off ${o}`);
  audio.applyMix(audioMix({ volume: 80 })); c.advance(0);
});

test('v0.8 SND: composed decks: one pooled phrase per 8 bars, at most 24 voices, the war theme resolves over 4 bars', () => {
  const c = freshEngine();
  audio.setHold(1234, 2); audio.setLayers({ pulse: 1, tension: 1, night: 1, depth: 0 }); audio.setIntensity(1);
  for (const k of SCORE_KEYS) {
    audio.setMode(k); const d = audio.decks[audio.decks.length - 1], pool = d.pool;
    for (let f = 0; f < 60 * 20; f++) { c.advance(1 / 60); audio.update(); }
    assert.equal(d.pool, pool, `${k}: the deck keeps one phrase record`);
    assert.ok(d.pp >= 0 && pool.n > 0 && pool.n <= pool.cap, `${k}: phrase ${d.pp}, ${pool.n} events`);
    assert.equal(audio.stats().theme, k);
  }
  assert.ok(audio.peak <= 24 && audio.peak >= 6, `peak voices ${audio.peak} (dropped ${audio.dropped})`);
  // same key and seed: the deck stays; a new season: a new deck
  const n0 = audio.decks.length; audio.setMode('war'); assert.equal(audio.decks.length, n0, 'same theme and hold: no new deck');
  // leave the war theme: it resolves over 4 of its bars
  const war = audio.decks[audio.decks.length - 1], th = war.th, bar = (th.bar * 60) / th.bpm / th.spb;
  audio.setMode('thaw');
  assert.ok(war.resBar >= 0, 'the war deck resolves');
  const left = war.endT - c.currentTime;
  assert.ok(left >= 4 * bar && left <= 5 * bar + 0.6, `resolves over 4 bars from the next bar (${left.toFixed(2)} s, a bar ${bar.toFixed(2)} s)`);
  let sawRes = false;
  for (let f = 0; f < 60 * 12; f++) { c.advance(1 / 60); audio.update(); if (war.pp === -2) sawRes = true; }
  assert.ok(sawRes, 'the resolution phrase played');
  assert.ok(!audio.decks.includes(war), 'the war deck is released');
  console.log(`# composed: peak ${audio.peak} voices, ${audio.dropped} dropped, ${audio.made / 2} notes`);
  audio.setMode('silent'); c.advance(10); audio.pump(c.currentTime);
});

test('sceneOf reads a front forecast, raids, births, deaths and local sources (read-only)', () => {
  const tick = 3 * TICKS_PER_DAY + 10 * TICKS_PER_HOUR;
  const s = {
    tick, raids: [], st: { queue: [], gb: { on: null } }, col: [{ hp: { dead: false } }, { hp: { dead: true } }],
    colony: { family: { kids: [[5, 0, 1, 2, 0]] }, world: { weather: { v: 2, kind: 'clear', front: { k: 'storm', arrive: tick + 6 * TICKS_PER_HOUR, leave: tick + 12 * TICKS_PER_HOUR } }, fire: [[2 * 128 + 3, 50, 100]] } },
  };
  const before = JSON.stringify(s);
  const r = { view: { x0: 0, y0: 0, x1: 20 * 32, y1: 12 * 32 }, d3: false, viewZ: 0 };
  const sc = sceneOf(s, r);
  assert.equal(JSON.stringify(s), before, 'reads only');
  assert.equal(sc.front, 'storm'); assert.equal(sc.tension, 0, 'v0.8 SND: a storm is no foe: the tension layer stays');
  assert.equal(sc.kids, 1); assert.equal(sc.dead, 1); assert.ok(sc.fire > 0 && sc.firePan < 0, 'a flame on the left of the view');
  s.st.queue.push({ stage: 'queued' });
  assert.equal(sceneOf(s, r).tension, 0, 'the arrivals queue is never heard');
  s.raids.push({ stage: 'active', members: [7] });
  assert.equal(sceneOf(s, r).tension, 1, 'a raid here'); assert.equal(sceneOf(s, r).war, 1);
});

test('oracle: no node leak after 100 bed changes (ambience only)', () => {
  const c = freshEngine();
  const amb = new Ambience(audio); amb.setMusic(false); amb.setEnabled(true);
  const base = c.live.size;
  const calm = sceneWith({ surface: 1, hour: 12, wind: 0.1 });
  run(c, amb, 20, 'surface', 0, calm);
  const settle = () => { run(c, amb, 30, 'surface', 0, calm); return c.live.size; };
  const L1 = settle();
  const kinds = AMBIENCE_KINDS;
  const change = (k) => sceneWith({
    surface: kinds[k % 5] === 'surface' ? 1 : 0, depth: kinds[k % 5] === 'surface' ? 0 : 2 + (k % 5) * 2, kind: kinds[k % 5], season: k % 4,
    hour: (k * 5) % 24, night: k % 3 === 0 ? 1 : 0, wind: (k % 7) / 7, rain: k % 2, storm: k % 4 === 1 ? 1 : 0, fen: k % 3 === 1 ? 1 : 0, wet: (k % 5) / 5,
    water: k % 2 ? 0.8 : 0, waterPan: (k % 3) - 1, fire: k % 3 === 2 ? 1 : 0, forge: k % 4 === 0 ? 1 : 0, steam: k % 6 === 0 ? 1 : 0, foul: k % 5 === 0 ? 1 : 0,
  });
  let changes = 0;
  for (let k = 0; k < 100; k++) { const sc = change(k); run(c, amb, 2, sc.kind, sc.season, sc); changes++; if (k % 9 === 0) audio.cues.push({ k: 'lightning', pan: 0.3 }); }
  assert.equal(changes, 100);
  assert.ok(amb.st.events >= 15, `events played (${amb.st.events})`);
  assert.ok(amb.st.made >= 6 && amb.st.dropped > 0, `beds made ${amb.st.made}, released ${amb.st.dropped}`);
  const L2 = settle();
  assert.ok(L2 <= L1, `live nodes after 100 bed changes ${L2} <= ${L1} before`);
  console.log(`# leak: live ${L1} before, ${L2} after 100 bed changes; beds made ${amb.st.made}, released ${amb.st.dropped}, events ${amb.st.events}`);
  assert.ok(amb.old.length <= 1, 'faded band beds are released');
  amb.stop(); run(c, amb, 5, 'surface', 0, calm);
  assert.equal(c.live.size, base, `stop() releases every ambience node (${c.live.size} vs ${base})`);
});

test('oracle: no node leak after 100 score changes (season themes, layers, stingers)', () => {
  const c = freshEngine();
  const base = c.live.size;
  const amb = new Ambience(audio); amb.setEnabled(true);
  const fake = { state: null, view: null };
  audio.r = fake;
  for (let k = 0; k < 100; k++) {
    const sc = sceneWith({ surface: 1, season: k % 4, tension: (k % 3) / 2, night: k % 2, depth: k % 5 === 0 ? 8 : 0, bustle: (k % 4) / 3 });
    run(c, amb, 1.5, 'surface', sc.season, sc);
    if (k % 10 === 0) audio.sting(STING_NAMES[(k / 10) % STING_NAMES.length]);
    assert.ok(audio.decks.length <= 3, `decks ${audio.decks.length}`);
  }
  assert.ok(audio.made > 100, `notes were made (${audio.made})`);
  amb.setEnabled(false);   // music silent: decks fade over FADE
  run(c, amb, 12, 'surface', 0, null);
  assert.equal(audio.decks.length, 0, 'every deck released');
  assert.equal(audio.live, 0, "every note released");
  amb.stop(); run(c, amb, 3, 'surface', 0, null);
  const extra = c.live.size - base - (audio.stingBus ? 1 : 0) - (amb.out ? 1 : 0);   // the two persistent buses
  assert.equal(extra, 0, `no nodes left beyond the engine's buses (${extra})`);
  console.log(`# score: ${audio.made} note nodes made over 100 changes, ${audio.live} live after silence, ${extra} extra nodes`);
});

test('season themes crossfade over 2 bars; the depth layer drops the high voices', () => {
  const c = freshEngine();
  audio.setHold(7, 1); audio.setMode('thaw'); c.advance(0.1);
  audio.setMode('highsun');
  const [old, neu] = audio.decks.slice(-2), th = composedTheme('highsun', scoreSeed(7, 1, 'highsun')), two = (2 * th.bar * 60) / th.bpm / th.spb;
  assert.equal(neu.th.bpm, th.bpm);
  assert.ok(Math.abs(old.endT - c.currentTime - two - 0.05) < 1e-6, 'outgoing over 2 bars');
  audio.setLayers({ depth: 1, night: 0, tension: 0 });
  neu.applyLevel(c.currentTime, true);
  assert.equal(neu.voices[3].g.gain.value, 0, 'the pad top voice drops at depth');
  audio.setLayers({ depth: 0 }); neu.applyLevel(c.currentTime, true);
  assert.ok(neu.voices[3].g.gain.value > 0);
  audio.setMode('silent'); c.advance(10); audio.pump(c.currentTime);
});

test('oracle: the Battery saver rule (music off, ambience at half rate)', () => {
  const runFor = (saver) => {
    const c = freshEngine();
    const amb = new Ambience(audio); amb.setEnabled(true); amb.setSaver(saver);
    const sc = sceneWith({ surface: 1, season: 1, hour: 6.5, night: 0.3, wind: 0.6, steam: 1, foul: 1, fen: 1, wet: 0.8 });
    run(c, amb, 300, 'surface', 1, sc);
    return { ticks: amb.st.ticks, events: amb.st.events, mode: audio.mode, decks: audio.decks.length, made: audio.made };
  };
  const on = runFor(false), sv = runFor(true);
  assert.equal(on.mode, 'highsun'); assert.ok(on.made > 0, 'music plays without the saver');
  assert.equal(sv.mode, 'silent'); assert.equal(sv.decks, 0); assert.equal(sv.made, 0, 'no music note under Battery saver');
  const tr = sv.ticks / on.ticks, er = sv.events / on.events;
  assert.ok(tr > 0.45 && tr < 0.55, `tick rate ratio ${tr.toFixed(2)} (${sv.ticks}/${on.ticks})`);
  assert.ok(er > 0.35 && er < 0.65, `event ratio ${er.toFixed(2)} (${sv.events}/${on.events})`);
  const R0 = eventRates(sceneWith({ surface: 1, hour: 6.5, wind: 0.5 }), false), R1 = eventRates(sceneWith({ surface: 1, hour: 6.5, wind: 0.5 }), true);
  for (const k in R0) assert.equal(R1[k], R0[k] * 0.5, k);
  console.log(`# saver: ticks ${sv.ticks}/${on.ticks}, events ${sv.events}/${on.events}`);
});

test('legacy rows still hold (Z4 ambience params)', () => {
  for (const k of AMBIENCE_KINDS) assert.equal(ambienceParams(k, 0).kind, k);
  assert.ok(DAYS_PER_SEASON > 0);
});
