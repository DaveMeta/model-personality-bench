// Writes web-sized copies of the self-portraits (manual §4, SELF_PORTRAIT_SPEC.md):
//   public/portraits/thumb/<name>.webp  480px wide, for avatars, tiles and the hero gallery
//   public/portraits/md/<name>.webp    1200px wide, for model pages
// Originals stay untouched and are used only for share cards. Re-run after new portraits land: `pnpm portraits`.
import { readdirSync, mkdirSync, statSync, existsSync } from 'node:fs';
import { join, parse } from 'node:path';
import sharp from 'sharp';

const DIR = new URL('../public/portraits/', import.meta.url).pathname;
const SIZES = [
  { dir: 'thumb', width: 480, quality: 80 },
  { dir: 'md', width: 1200, quality: 82 },
];

if (!existsSync(DIR)) {
  console.log('[portraits] no public/portraits folder; nothing to do');
  process.exit(0);
}
const sources = readdirSync(DIR).filter((f) => /\.(jpe?g|png|webp)$/i.test(f));
let written = 0;
for (const { dir, width, quality } of SIZES) mkdirSync(join(DIR, dir), { recursive: true });
for (const file of sources) {
  const src = join(DIR, file);
  for (const { dir, width, quality } of SIZES) {
    const out = join(DIR, dir, `${parse(file).name}.webp`);
    if (existsSync(out) && statSync(out).mtimeMs >= statSync(src).mtimeMs) continue;
    await sharp(src).resize({ width, withoutEnlargement: true }).webp({ quality }).toFile(out);
    written++;
  }
}
console.log(`[portraits] ${sources.length} source images, ${written} sized copies written`);
