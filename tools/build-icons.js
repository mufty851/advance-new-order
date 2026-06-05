// One-off: rasterizes the extension icon (blue square + white "A") to 16/32/48/128 PNG.
// Run with `npm run build:icons`. Output goes to extension/icons/.

const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const SIZES = [16, 32, 48, 128];
const OUT_DIR = path.join(__dirname, '..', 'extension', 'icons');

// Brand blue (matches Tailwind brand-600 in the app)
const BG = '#2563eb';
const FG = '#ffffff';

function svgFor(size) {
  // Font size ~ 70% of canvas; centered. Stroke-aligned A.
  // Use system bold sans for crisp rendering at small sizes.
  const fontSize = Math.round(size * 0.72);
  // Slight optical adjustment so the A sits nicely centered.
  const yOffset = Math.round(size * 0.04);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${Math.round(size * 0.15)}" fill="${BG}"/>
  <text
    x="50%"
    y="50%"
    dy="${yOffset}"
    text-anchor="middle"
    dominant-baseline="central"
    font-family="-apple-system, 'Helvetica Neue', Arial, sans-serif"
    font-weight="900"
    font-size="${fontSize}"
    fill="${FG}">A</text>
</svg>`;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const size of SIZES) {
    const svg = svgFor(size);
    const out = path.join(OUT_DIR, `icon-${size}.png`);
    await sharp(Buffer.from(svg)).png().toFile(out);
    console.log(`wrote ${out} (${fs.statSync(out).size} bytes)`);
  }
}

main().catch((e) => {
  console.error('icon build failed:', e);
  process.exit(1);
});
