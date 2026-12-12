// v0.8 SND (docs/FEATURES-v08.md F9): the hold's composer (js/engine/audio/composer.js) and its theme tables
// (js/engine/audio/themes.js). Oracle: the same hold, season and theme always give the same phrase; every pitched note is
// in the theme's mode and inside its range; never more than 24 voices at once; a phrase is written in under 1 ms.
// Where the runtime has an OfflineAudioContext (a browser), every theme renders non-silent and unclipped.
import test from 'node:test';
import assert from 'node:assert/strict';
import { phrase, resolution, makePool, scoreSeed, scoreParams, inMode, voicesAt, mulberry32, PHRASE_BARS } from '../../js/engine/audio/composer.js';
import { SCORE, SCORE_KEYS, SEASON_KEYS, DEPTH_KEYS, MODES, RHYTHMS, INSTRUMENTS } from '../../js/engine/audio/themes.js';

const HOLDS = [1, 0xdeadbeef, 424242];
const sig = (out) => { const a = []; for (let i = 0; i < out.n; i++) { const e = out.ev[i]; a.push(`${e.time}:${e.pitch}:${e.dur}:${e.vel.toFixed(4)}:${e.voice}:${e.inst}`); } return `${out.chords.join('')}|${a.join(',')}`; };

test('themes: the plan rows (season modes, depth and war themes, grammars, recipes)', () => {
  assert.deepEqual(SEASON_KEYS.map((k) => SCORE[k].mode), ['dorian', 'ionian', 'aeolian', 'phrygian'], 'Thaw dorian, Highsun ionian, Ashfall aeolian, Deepcold phrygian');
  assert.deepEqual(Object.values(DEPTH_KEYS).filter(Boolean), ['stone', 'caverns', 'ember']);
  assert.ok(SCORE.war.war && !SCORE.thaw.war);
  assert.ok(SCORE.caverns.pad.power && SCORE.caverns.perc.some((p) => p.i === 'drip'), 'caverns: open fifths, drips as percussion');
  assert.ok(SCORE.ember.v.bass === 'drone' && SCORE.ember.perc.some((p) => p.i === 'anvil'), 'ember: a low drone, metallic hits');
  assert.ok(SCORE.stone.reg[1] < SCORE.thaw.reg[1] && SCORE.stone.tempo[1] < SCORE.thaw.tempo[0], 'stone: lower register, slower pulse');
  for (const k of SCORE_KEYS) {
    const th = SCORE[k];
    assert.ok(MODES[th.mode] && RHYTHMS[th.rhythm], k);
    for (const cell of RHYTHMS[th.rhythm]) assert.equal(cell.reduce((a, b) => a + b, 0), th.bar, `${k}: a ${th.rhythm} cell fills a bar`);
    for (const row of th.prog) assert.equal(row.length, 4, k);
    for (const P of th.perc) for (const c of [...P.cells, ...(P.fill ? [P.fill] : [])]) assert.equal(c.length, th.bar, `${k} ${P.i}`);
    assert.ok(th.tempo[0] <= th.tempo[1] && th.roots[0] <= th.roots[1] && th.reg[1] - th.reg[0] >= 12 && th.bassReg[1] - th.bassReg[0] >= 12, k);
  }
  for (const k in INSTRUMENTS) assert.ok(INSTRUMENTS[k].parts.length && INSTRUMENTS[k].secs > 0, k);
});

test('determinism: the same hold, season and theme give the same phrase; others differ', () => {
  const a = makePool(), b = makePool();
  for (const k of SCORE_KEYS) for (const h of HOLDS) {
    const sd = scoreSeed(h, 2, k);
    assert.equal(sd, scoreSeed(h, 2, k));
    for (const bar of [0, 8, 37]) assert.equal(sig(phrase(sd, k, bar, a)), sig(phrase(sd, SCORE[k], bar, b)), `${k} hold ${h} bar ${bar}`);
    assert.equal(sig(phrase(sd, k, 3, a)), sig(phrase(sd, k, 0, b)), 'bars of one phrase share it');
    assert.deepEqual(scoreParams(sd, k), scoreParams(sd, k));
    assert.equal(sig(phrase(sd, k, 0)), sig(phrase(sd, k, 0, a)), 'a fresh pool and a reused one agree');
  }
  // different holds or seasons get different tunes
  const distinct = new Set(HOLDS.flatMap((h) => [0, 1, 2, 3].map((se) => sig(phrase(scoreSeed(h, se, 'stone'), 'stone', 0)))));
  assert.ok(distinct.size >= 10, `distinct stone phrases ${distinct.size} of 12`);
  assert.notEqual(sig(phrase(scoreSeed(5, 0, 'thaw'), 'thaw', 0)), sig(phrase(scoreSeed(5, 0, 'thaw'), 'thaw', 8)), 'the next phrase moves on');
  const r1 = mulberry32(9), r2 = mulberry32(9);
  for (let i = 0; i < 50; i++) assert.equal(r1(), r2());
});

test('notes in mode, inside the ranges; chords from the bank; times on the 8-bar grid', () => {
  let notes = 0;
  for (const k of SCORE_KEYS) for (const h of HOLDS) for (let se = 0; se < 4; se++) {
    const th = SCORE[k], sd = scoreSeed(h, se, k), { root, bpm } = scoreParams(sd, k);
    assert.ok(bpm >= th.tempo[0] && bpm <= th.tempo[1] && root >= th.roots[0] && root <= th.roots[1], `${k} bpm ${bpm} root ${root}`);
    for (const bar of [0, 8, 16]) {
      const out = phrase(sd, k, bar);
      assert.ok(out.n > 8, `${k}: ${out.n} events`);
      assert.ok(th.prog.some((row) => row.every((c, i) => out.chords[2 * i] === c && out.chords[2 * i + 1] === c)), `${k} chords ${out.chords}`);
      let mel = 0;
      for (let i = 0; i < out.n; i++) {
        const e = out.ev[i];
        assert.ok(e.time >= 0 && e.time < PHRASE_BARS * th.bar && e.dur > 0 && e.vel > 0 && e.vel <= 1.2, `${k} ${e.voice} t ${e.time} d ${e.dur} v ${e.vel}`);
        if (i) assert.ok(out.ev[i - 1].time <= e.time, 'sorted by time');
        if (!e.pitch) { assert.equal(e.voice, 'perc'); continue; }
        notes++;
        assert.ok(inMode(e.pitch, root, th.mode), `${k} ${e.voice} pitch ${e.pitch} not in ${th.mode} on ${root}`);
        if (e.voice === 'mel') { mel++; assert.ok(e.pitch >= th.reg[0] && e.pitch <= th.reg[1], `${k} melody ${e.pitch} outside ${th.reg}`); }
        else if (e.voice === 'bass' || e.voice === 'ten') assert.ok(e.pitch >= th.bassReg[0] && e.pitch <= th.bassReg[1], `${k} ${e.voice} ${e.pitch} outside ${th.bassReg}`);
        else assert.ok(e.pitch >= th.reg[0] && e.pitch <= th.reg[1] + 12, `${k} ${e.voice} ${e.pitch}`);
      }
      assert.ok(mel >= 6, `${k}: a melody (${mel} notes)`);
      // the phrase closes on the tonic (even phrases) or the fifth (odd)
      let last = null; for (let i = 0; i < out.n; i++) if (out.ev[i].voice === 'mel') last = out.ev[i];
      const pc = (((last.pitch - root) % 12) + 12) % 12;
      assert.equal(pc, out.p % 2 === 0 ? 0 : MODES[th.mode][4], `${k} phrase ${out.p} ends on ${pc}`);
    }
    const res = resolution(sd, k);
    assert.equal(res.bars, 4);
    let last = null; for (let i = 0; i < res.n; i++) if (res.ev[i].voice === 'mel') last = res.ev[i];
    assert.equal((((last.pitch - root) % 12) + 12) % 12, 0, `${k}: the resolution ends on the tonic`);
  }
  console.log(`# ${notes} pitched notes checked`);
});

test('voice cap: never more than 24 notes sounding in a phrase; the pool is reused', () => {
  let worst = 0;
  const pool = makePool();
  for (const k of SCORE_KEYS) for (const h of HOLDS) for (let p = 0; p < 4; p++) {
    const out = phrase(scoreSeed(h, p, k), k, p * 8, pool);
    assert.equal(out, pool);
    assert.ok(out.n < out.cap, `${k}: ${out.n} events fit the pool`);
    for (let s = 0; s < PHRASE_BARS * SCORE[k].bar; s++) worst = Math.max(worst, voicesAt(out, s, 2));
  }
  assert.ok(worst <= 24, `at most 24 voices (worst ${worst})`);
  console.log(`# worst voices at one step: ${worst}`);
});

test('timing: one phrase in under 1 ms (Node)', () => {
  const pool = makePool();
  for (let i = 0; i < 50; i++) phrase(scoreSeed(i, i & 3, 'war'), 'war', i * 8, pool);   // warm up
  const row = [];
  for (const k of SCORE_KEYS) {
    const N = 200, t0 = performance.now();
    for (let i = 0; i < N; i++) phrase(scoreSeed(77, i & 3, k), k, i * 8, pool);
    const ms = (performance.now() - t0) / N;
    row.push(`${k} ${ms.toFixed(3)}`);
    assert.ok(ms < 1, `${k}: ${ms.toFixed(3)} ms a phrase`);
  }
  console.log(`# ms per phrase: ${row.join(', ')}`);
});

test('renderMusicOffline: every theme non-silent and unclipped (browsers only)', { skip: typeof globalThis.OfflineAudioContext === 'undefined' ? 'no OfflineAudioContext in Node (the browser check renders them)' : false }, async () => {
  const { renderMusicOffline } = await import('../../js/engine/audio.js');
  for (const k of SCORE_KEYS) {
    const r = await renderMusicOffline(k, { seconds: 8, seed: 7 });
    assert.ok(r.rms > 0.005 && r.peak < 1, `${k} rms ${r.rms} peak ${r.peak}`);
  }
});
