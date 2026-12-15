// Builds the game for GitHub Pages and copies it into a checkout of the gh-pages
// branch, which serves it at /<repo>/rentopia/ next to the other Clawd Arcade games.
//   OUT_DIR=/path/to/gh-pages-checkout/rentopia npm run publish   (then commit there)
import { execSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const repo = process.env.REPO_NAME ?? 'Clawd-Code';
const outArg = process.env.OUT_DIR;
if (!outArg) throw new Error('Set OUT_DIR to <gh-pages checkout>/rentopia');
const out = outArg.endsWith('/') ? outArg : `${outArg}/`;
execSync('npm run build', { stdio: 'inherit', env: { ...process.env, BASE_PATH: `/${repo}/rentopia/` } });
if (existsSync(out)) {
  // Only ever delete a folder this script made.
  if (!existsSync(`${out}.generated`)) throw new Error(`${out} exists and was not made by publish.mjs`);
  rmSync(out, { recursive: true });
}
cpSync(new URL('../dist/', import.meta.url).pathname, out, { recursive: true });
writeFileSync(`${out}.generated`, 'Built by rentopia-src/scripts/publish.mjs. Do not edit by hand.\n');
console.log('published to', out, readFileSync(`${out}index.html`, 'utf8').match(/assets\/index-[^"]+\.js/)?.[0]);
