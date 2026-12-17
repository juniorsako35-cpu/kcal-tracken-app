// Renders the app icons from SVG with the preinstalled Chromium (Playwright).
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(require('node:child_process').execSync('npm root -g').toString().trim() + '/playwright'); }
const { chromium } = pw;
import { readFileSync } from 'node:fs';
const svg = readFileSync('public/icons/favicon.svg', 'utf8');
const full = svg.replace('rx="115"', 'rx="0"'); // iOS/Android apply their own mask
const maskable = full.replace('<circle cx="256" cy="256" r="150"', '<g transform="translate(256 256) scale(.8) translate(-256 -256)"><circle cx="256" cy="256" r="150"').replace('</svg>', '</g></svg>');
const b = await chromium.launch();
const p = await b.newPage();
for (const [name, size, src] of [['icon-192', 192, full], ['icon-512', 512, full], ['apple-touch-icon', 180, full], ['icon-maskable-512', 512, maskable]]) {
  await p.setViewportSize({ width: size, height: size });
  await p.setContent(`<style>html,body{margin:0}svg{width:${size}px;height:${size}px;display:block}</style>${src}`);
  await p.screenshot({ path: `public/icons/${name}.png`, omitBackground: false });
}
await b.close();
console.log('icons done');
