// Packs the sounds in content/sounds.json into one small MP3 with a cue sheet, after
// checking each file's licence in its attributions.yml. Usage: build-sounds.ts <ss14 checkout>
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { parse } from 'yaml';
import { synth } from './synth.ts';

const root = join(process.argv[2] ?? '', 'Resources/Audio'), out = new URL('../content/audio/', import.meta.url).pathname;
const { comment, ...want } = JSON.parse(readFileSync(new URL('../content/sounds.json', import.meta.url), 'utf8')) as Record<string, any>;
void comment;
const RATE = 32000, OK = /^(CC0|CC-BY)(-SA)?-?\d/i;
const books = new Map<string, any[]>();
const credits: object[] = [], refused: string[] = [], cues: Record<string, [number, number][]> = {}, parts: Buffer[] = [];
let at = 0;
const push = (b: Buffer) => { parts.push(b); at += b.length / 2 / RATE; };
push(Buffer.alloc(RATE / 5 * 2));
for (const [name, files] of Object.entries(want) as [string, string[]][]) for (const f of files) {
  if (f.startsWith('own:')) {
    const pcm = synth(f.slice(4), RATE);
    (cues[name] ??= []).push([Math.round(at * 1000) / 1000, Math.round((pcm.length / 2 / RATE) * 1000) / 1000]);
    push(pcm); push(Buffer.alloc(RATE / 10 * 2));
    continue;
  }
  const dir = dirname(f);
  if (!books.has(dir)) books.set(dir, existsSync(join(root, dir, 'attributions.yml')) ? parse(readFileSync(join(root, dir, 'attributions.yml'), 'utf8')) : []);
  const a = books.get(dir)!.find((e) => [e.files].flat().includes(basename(f)));
  if (!a || !OK.test(a.license) || /NC/i.test(a.license)) { refused.push(`${f}: ${a?.license ?? 'no licence on record'}`); continue; }
  const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', join(root, f), '-ac', '1', '-ar', String(RATE), '-t', '1.6', '-f', 's16le', '-'], { maxBuffer: 1e8 });
  (cues[name] ??= []).push([Math.round(at * 1000) / 1000, Math.round((pcm.length / 2 / RATE) * 1000) / 1000]);
  push(pcm); push(Buffer.alloc(RATE / 10 * 2));
  if (!credits.some((c: any) => c.file === `Audio/${f}`)) credits.push({ file: `Audio/${f}`, license: a.license, by: a.copyright, source: a.source });
}
mkdirSync(out, { recursive: true });
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 's16le', '-ar', String(RATE), '-ac', '1', '-i', '-', '-b:a', '64k', join(out, 'sounds.mp3')], { input: Buffer.concat(parts) });
writeFileSync(join(out, 'cues.json'), JSON.stringify(cues));
writeFileSync(join(out, 'credits.json'), JSON.stringify(credits, null, 1));
console.log(`${credits.length} sounds, ${at.toFixed(1)} s, ${Object.keys(cues).length}/${Object.keys(want).length} names; refused:\n${refused.join('\n')}`);
