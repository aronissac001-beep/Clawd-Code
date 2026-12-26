// Plays the sounds the server says you can hear, placed left and right of you.
import cues from '../content/audio/cues.json' with { type: 'json' };
import url from '../content/audio/sounds.mp3';
let ctx: AudioContext | null = null, buf: AudioBuffer | null = null, out: GainNode;
export let volume = 0.7;
export const setVolume = (v: number) => { volume = v; if (ctx) out.gain.value = v; };
/** Browsers only allow sound after a touch, so this waits for the first one. */
export function wakeAudio() {
  if (ctx) { if (ctx.state === 'suspended') void ctx.resume(); return; }
  try {
    ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = volume; out.connect(ctx.destination);
    void fetch(url).then((r) => r.arrayBuffer()).then((b) => ctx!.decodeAudioData(b)).then((b) => { buf = b; }).catch(() => { /* play on in silence */ });
  } catch { ctx = null; }
}
export function play(name: string, vol = 1, pan = 0) {
  const list = (cues as unknown as Record<string, [number, number][]>)[name];
  if (!ctx || !buf || !list || volume <= 0 || ctx.state !== 'running') return;
  const [at, len] = list[Math.floor(Math.random() * list.length)], s = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner();
  s.buffer = buf; s.playbackRate.value = 0.95 + Math.random() * 0.1; g.gain.value = vol; p.pan.value = Math.max(-0.8, Math.min(0.8, pan));
  s.connect(g).connect(p).connect(out); s.start(0, at, len + 0.04);
}
