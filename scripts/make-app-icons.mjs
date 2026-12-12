// Draws the app icons (Dock / installed app window) from the white line logo:
// public/icons/icon-{192,512}.png (macOS-style rounded square), icon-maskable-512.png (full
// bleed, logo inside the safe zone) and app/apple-icon.png. Run: node scripts/make-app-icons.mjs
import sharp from 'sharp';
import path from 'node:path';
import { mkdirSync } from 'node:fs';

const root = path.resolve(import.meta.dirname, '..');
const logo = path.join(root, 'public/logo/lingflow-white-line.png');
const outDir = path.join(root, 'public/icons');
mkdirSync(outDir, { recursive: true });

const background = (size, rounded) => {
  // macOS icons leave a margin and round the corners; a maskable icon fills the square.
  const inset = rounded ? Math.round(size * 0.098) : 0;
  const side = size - inset * 2;
  const radius = rounded ? Math.round(side * 0.225) : 0;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
    <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#6366f1"/><stop offset="1" stop-color="#4338ca"/>
    </linearGradient></defs>
    <rect x="${inset}" y="${inset}" width="${side}" height="${side}" rx="${radius}" fill="url(#g)"/>
  </svg>`);
};

async function draw(size, { rounded, logoScale, file }) {
  const logoSize = Math.round(size * logoScale);
  const mark = await sharp(logo).resize(logoSize, logoSize).toBuffer();
  const offset = Math.round((size - logoSize) / 2);
  await sharp(background(size, rounded))
    .composite([{ input: mark, left: offset, top: offset }])
    .png()
    .toFile(file);
}

await draw(512, { rounded: true, logoScale: 0.5, file: path.join(outDir, 'icon-512.png') });
await draw(192, { rounded: true, logoScale: 0.5, file: path.join(outDir, 'icon-192.png') });
await draw(512, {
  rounded: false,
  logoScale: 0.5,
  file: path.join(outDir, 'icon-maskable-512.png'),
});
await draw(180, { rounded: false, logoScale: 0.6, file: path.join(root, 'app/apple-icon.png') });
console.log('icons written');
