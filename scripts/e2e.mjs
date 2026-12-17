// End-to-end test of the built app in an emulated iPhone (Playwright + Chromium).
// Usage: npm run build && npx vite preview --port 4173 &  node scripts/e2e.mjs
// Open Food Facts is mocked with a fixed TEST product so the test runs offline and deterministic.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const { chromium, devices } = pw;

const URL = process.env.APP_URL || 'http://localhost:4173/';
const OUT = process.env.SHOTS || 'e2e-shots';
mkdirSync(OUT, { recursive: true });

const TEST_PRODUCT = {
  code: '4000000000006', product_name_de: 'TEST Haferdrink', brands: 'Testmarke',
  nutriments: { 'energy-kcal_100g': 46, proteins_100g: 1, carbohydrates_100g: 6.6, fat_100g: 1.5, fiber_100g: 0.8 },
  serving_quantity: 250, serving_size: '250 ml', quantity: '1 l', nutrition_data_per: '100ml',
};

let failures = 0;
let page;
const step = async (name, fn) => {
  try {
    await fn();
    console.log('✓', name);
  } catch (e) {
    failures++;
    console.log('✗', name, '\n   ', String(e.message || e).split('\n').slice(0, process.env.VERBOSE ? 12 : 1).join('\n    '));
    await page?.screenshot({ path: `${OUT}/fail-${name.slice(0, 20).replace(/\W+/g, '_')}.png` }).catch(() => {});
  }
};
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };

const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const ctx = await browser.newContext({ ...devices['iPhone 13'], locale: 'de-DE', timezoneId: 'Europe/Berlin', serviceWorkers: 'block', permissions: ['camera'], acceptDownloads: true });
page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => m.type() === 'error' && !/openfoodfacts|ERR_|Failed to load resource/.test(m.text()) && errors.push('console: ' + m.text()));

let offCalls = 0;
await ctx.route(/openfoodfacts\.org/, (route) => {
  offCalls++;
  const u = route.request().url();
  if (u.includes('/api/v2/product/4000000000006')) return route.fulfill({ json: { status: 1, product: TEST_PRODUCT } });
  if (u.includes('/api/v2/product/')) return route.fulfill({ status: 404, json: { status: 0 } });
  if (u.includes('search.pl') && !u.startsWith('https://world.openfoodfacts.org/')) return route.fulfill({ status: 500, json: {} });
  if (u.includes('search.pl')) return route.fulfill({ json: { products: [TEST_PRODUCT, { code: '1', product_name: 'Ohne Nährwerte', nutriments: {} }] } });
  return route.abort();
});

const kcalText = async () => (await page.locator('.hero-ring .big').textContent()).trim();
const eaten = async () => Number((await page.locator('.stat .v').first().textContent()).replace(/\D/g, ''));
const sheet = () => page.locator('.sheet').last();
const waitAnim = () => page.waitForTimeout(900);
const nav = async (t) => { await page.waitForFunction(() => !document.querySelector('.sheet'), null, { timeout: 5000 }).catch(() => {}); await page.getByRole('navigation').getByRole('button', { name: t, exact: true }).click(); };

await page.goto(URL);

await step('welcome sheet → profile setup', async () => {
  await page.getByRole('button', { name: 'Profil einrichten' }).click();
  await page.getByRole('button', { name: 'Männlich' }).click();
  await page.fill('#p-age', '30');
  await page.fill('#p-height', '180');
  await page.fill('#p-weight', '80');
  await page.locator('#p-activity').selectOption('1.55');
  await page.locator('#p-age').focus();
  await page.locator('body').click({ position: { x: 5, y: 300 } });
  await page.getByRole('button', { name: 'Abnehmen' }).click();
  const txt = await page.locator('.callout.info').first().textContent();
  // BMR = 10*80 + 6.25*180 - 5*30 + 5 = 1780; TDEE = 2759; −400 = 2359 → 2360
  expect(txt.includes('2.360 kcal'), 'suggestion should be 2.360 kcal, got: ' + txt);
  expect(txt.includes('1.780') && txt.includes('2.759'), 'BMR/TDEE shown');
  await page.getByRole('button', { name: 'Übernehmen' }).click();
  await page.waitForFunction(() => document.querySelector('#goal-kcal').value === '2360', null, { timeout: 3000 });
  await page.screenshot({ path: `${OUT}/01-profile.png` });
});

await step('minor gets no automatic goal', async () => {
  await page.fill('#p-age', '16');
  await page.locator('#p-height').focus();
  const t = await page.locator('.callout.info').first().textContent();
  expect(/unter 18/.test(t), 'minor notice');
  await page.fill('#p-age', '30');
  await page.locator('#p-height').focus();
  await page.locator('#p-weight').focus();
});

await step('dashboard shows goal', async () => {
  await nav('Heute');
  await waitAnim();
  expect((await kcalText()) === '2.360', 'remaining = goal, got ' + (await kcalText()));
  await page.screenshot({ path: `${OUT}/02-today-empty.png` });
});

await step('search Hähnchenbrust, 250 g → 300 kcal', async () => {
  await page.getByRole('button', { name: 'Zu Mittagessen hinzufügen' }).click();
  await page.fill('#food-search', 'Hähnchenbrust');
  await page.locator('.list-item', { hasText: 'Hähnchenbrust, roh' }).first().click();
  await page.fill('#amount', '250');
  const btn = sheet().getByRole('button', { name: /Hinzufügen · 300 kcal/ });
  expect(await btn.count(), 'button shows 300 kcal');
  const per = await sheet().locator('.mbar').first().textContent();
  expect(per.includes('56,3 g'), 'protein 56,3 g, got ' + per);
  await page.screenshot({ path: `${OUT}/03-detail.png` });
  await btn.click();
  await page.getByRole('button', { name: 'Schließen' }).last().click();
  await waitAnim();
  expect((await eaten()) === 300, 'eaten 300, got ' + (await eaten()));
});

await step('portion unit: 2 × medium banana = 236 g', async () => {
  await page.getByRole('button', { name: 'Zu Frühstück hinzufügen' }).click();
  await page.fill('#food-search', 'banane');
  await page.locator('.list-item', { hasText: 'Banane, roh' }).first().click();
  await sheet().getByRole('button', { name: /mittel · 118 g/ }).click();
  await page.fill('#amount', '2');
  // 89 kcal/100 g × 236 g = 210.04
  expect(await sheet().getByRole('button', { name: /Hinzufügen · 210 kcal/ }).count(), 'banana 210 kcal');
  await sheet().getByRole('button', { name: /Hinzufügen · 210 kcal/ }).click();
});

await step('assistant: example sentence → 3 items → add', async () => {
  await sheet().getByRole('button', { name: 'Assistent' }).click();
  await sheet().getByRole('button', { name: 'Abendessen' }).click();
  await page.fill('#assistant-text', 'Ich habe 200 g Hähnchenbrust, 150 g Reis und etwas Gemüse gegessen.');
  await sheet().getByRole('button', { name: 'Analysieren' }).click();
  const cards = sheet().locator('.card', { hasText: '„' });
  expect((await cards.count()) === 3, '3 items');
  expect(await sheet().getByText('Schätzung – bitte prüfen').count() >= 1, 'estimate flagged');
  await page.screenshot({ path: `${OUT}/04-assistant.png` });
  await sheet().getByRole('button', { name: /Alle eintragen \(3\)/ }).click();
});

await step('OFF search + product with portion (250 ml)', async () => {
  await sheet().getByRole('button', { name: 'Suche' }).click();
  await page.fill('#food-search', 'haferdrink');
  // no German hit in the local database → worldwide online search starts by itself
  await sheet().locator('.list-item', { hasText: 'TEST Haferdrink' }).click({ timeout: 5000 });
  // default unit for OFF with portion: 1 Portion (250 ml) → 115 kcal
  expect(await sheet().getByRole('button', { name: /Hinzufügen · 115 kcal/ }).count(), 'OFF portion 115 kcal');
  await sheet().getByRole('button', { name: /Hinzufügen · 115 kcal/ }).click();
});

await step('barcode: manual EAN → product → add; camera starts', async () => {
  await sheet().getByRole('button', { name: 'Scanner' }).click();
  await page.waitForSelector('.scanner .msg');
  await page.waitForTimeout(1500);
  const msg = await page.locator('.scanner .msg').textContent().catch(() => 'no scanner');
  expect(/Rahmen|gestartet/.test(msg), 'camera view: ' + msg);
  await page.fill('#ean', '4000000000007');
  expect(await sheet().getByText('Prüfziffer passt nicht').count(), 'bad checksum warns');
  await page.fill('#ean', '4000000000006');
  await sheet().getByRole('button', { name: 'Barcode suchen' }).click();
  await sheet().getByRole('button', { name: /Hinzufügen · 115 kcal/ }).click();
  await page.fill('#ean', '4000000000013');
  await sheet().getByRole('button', { name: 'Barcode suchen' }).click();
  await page.getByText('ist nicht in Open Food Facts').waitFor();
  await page.screenshot({ path: `${OUT}/05-scan-notfound.png` });
  await sheet().getByRole('button', { name: 'Selbst anlegen' }).click();
  await page.fill('#mf-name', 'TEST Riegel');
  await page.fill('#mf-kcal', '380');
  await page.fill('#mf-p', '20');
  await page.fill('#mf-c', '40');
  await page.fill('#mf-f', '14');
  await page.fill('#mf-pname', 'Riegel');
  await page.fill('#mf-psize', '45');
  await sheet().getByRole('button', { name: 'Speichern & eintragen' }).click();
  // 45 g × 3.8 = 171
  await sheet().getByRole('button', { name: /Hinzufügen · 171 kcal/ }).click();
});

await step('manual quick entry', async () => {
  await sheet().getByRole('button', { name: 'Manuell' }).click();
  await sheet().getByRole('button', { name: 'Schnelleintrag' }).click();
  await page.fill('#mf-name', 'Restaurant Pizza');
  await page.fill('#mf-kcal', '850');
  await page.fill('#mf-p', '35');
  await sheet().getByRole('button', { name: /Eintragen · 850 kcal/ }).click();
  await page.getByRole('button', { name: 'Schließen' }).last().click();
  await waitAnim();
});

let total = 0;
await step('dashboard totals add up exactly', async () => {
  total = await eaten();
  // 300 + 210 + (assistant: 200 g grilled chicken 151×2 + 150 g rice 130×1.5 + 80 g mixed veg) + 115 + 115 + 171 + 850
  expect(total > 2000 && total < 2600, 'total plausible: ' + total);
  const meals = await page.locator('.meal-legend b').allTextContents();
  const sumMeals = meals.reduce((a, t) => a + Number(t.replace(/\D/g, '')), 0);
  expect(Math.abs(sumMeals - total) <= 2, `meal sum ${sumMeals} vs total ${total}`);
  await page.screenshot({ path: `${OUT}/06-today-full.png`, fullPage: true });
});

await step('water: +250 +500 and delete', async () => {
  await page.getByRole('button', { name: '250 ml hinzufügen' }).click();
  await page.getByRole('button', { name: '500 ml hinzufügen' }).click();
  await waitAnim();
  expect((await page.locator('.water .v').textContent()).includes('750'), 'water 750');
  await page.getByRole('button', { name: 'Wasser bearbeiten' }).click();
  await sheet().getByRole('button', { name: '250 ml löschen' }).click();
  await page.getByRole('button', { name: 'Schließen' }).last().click();
  await waitAnim();
  expect((await page.locator('.water .v').textContent()).includes('500'), 'water 500');
});

await step('edit entry amount, then delete + undo', async () => {
  await page.locator('.list-item', { hasText: 'Hähnchenbrust, roh' }).click();
  await page.fill('#amount', '100');
  await sheet().getByRole('button', { name: /Speichern · 120 kcal/ }).click();
  await waitAnim();
  expect((await eaten()) === total - 180, 'edit reduced by 180');
  await page.locator('.list-item', { hasText: 'Restaurant Pizza' }).click();
  await sheet().getByRole('button', { name: 'Eintrag löschen' }).click();
  await waitAnim();
  expect((await eaten()) === total - 180 - 850, 'deleted');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await waitAnim();
  expect((await eaten()) === total - 180, 'undo restored');
});

await step('favorite + recent lists', async () => {
  await page.getByRole('button', { name: 'Zu Snacks hinzufügen' }).click();
  expect(await sheet().locator('.list-item', { hasText: 'Banane, roh' }).count(), 'recent has banana');
  await sheet().locator('.list-item', { hasText: 'Banane, roh' }).first().click();
  await sheet().getByRole('button', { name: 'Zu Favoriten' }).click();
  await page.getByRole('button', { name: 'Schließen' }).last().click();
  await sheet().getByRole('button', { name: /Favoriten/ }).click();
  expect(await sheet().locator('.list-item', { hasText: 'Banane, roh' }).count(), 'fav listed');
  await page.getByRole('button', { name: 'Schließen' }).last().click();
});

await step('recipe: create, per-portion math, log it', async () => {
  await nav('Rezepte');
  await page.getByRole('button', { name: 'Erstes Rezept erstellen' }).click();
  await page.fill('#recipe-name', 'TEST Bowl');
  await sheet().getByRole('button', { name: 'Zutat suchen' }).click();
  await page.fill('#food-search', 'reis gekocht');
  await sheet().locator('.list-item', { hasText: 'Reis, weiß, gekocht' }).first().click();
  await page.fill('#amount', '300');
  await sheet().getByRole('button', { name: /Zum Rezept hinzufügen/ }).click();
  await sheet().getByRole('button', { name: 'Als Text' }).click();
  await page.fill('#assistant-text', '200 g Lachs gegart');
  await sheet().getByRole('button', { name: 'Analysieren' }).click();
  await sheet().getByRole('button', { name: /Zum Rezept hinzufügen \(1\)/ }).click();
  const card = await sheet().locator('.card').first().textContent();
  // rice 130×3 = 390; salmon farmed cooked (USDA 15237) 206×2 = 412 → 802 total, 401 / portion
  expect(card.includes('401') && card.includes('802'), 'recipe math: ' + card);
  await page.screenshot({ path: `${OUT}/07-recipe.png` });
  await sheet().getByRole('button', { name: 'Rezept speichern' }).click();
  await page.getByRole('button', { name: 'Eintragen' }).click();
  await sheet().getByRole('button', { name: /Hinzufügen · 401 kcal/ }).click();
});

await step('stats page renders and is interactive', async () => {
  await nav('Statistik');
  const kpi = await page.locator('.kpi .v').first().textContent();
  expect(/\d/.test(kpi), 'avg kcal');
  await page.locator('svg.chart').scrollIntoViewIfNeeded();
  const box = await page.locator('svg.chart').boundingBox();
  await page.mouse.click(box.x + box.width - 20, box.y + 40);
  expect(/kcal/.test(await page.locator('.tip').textContent()), 'tooltip');
  await page.getByRole('button', { name: 'Monat', exact: true }).click();
  await page.getByRole('button', { name: 'Protein', exact: true }).click();
  await page.screenshot({ path: `${OUT}/08-stats.png`, fullPage: true });
  expect(await page.locator('.list-item', { hasText: 'Heute' }).count(), 'history has today');
});

let backup;
await step('export JSON backup', async () => {
  await nav('Profil');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Sicherung exportieren/ }).click()]);
  backup = await dl.path();
  const j = JSON.parse(readFileSync(backup, 'utf8'));
  expect(j.app === 'kalo' && j.entries.length >= 8 && j.recipes.length === 1, 'backup content');
  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /CSV/ }).click()]);
  const t = readFileSync(await csv.path(), 'utf8');
  expect(t.split('\n')[0].includes('Datum;Mahlzeit'), 'csv header');
});

await step('wipe all data (typed confirm) and restore from backup', async () => {
  await page.getByRole('button', { name: 'Alle Daten löschen' }).click();
  expect(await sheet().getByRole('button', { name: 'Endgültig löschen' }).isDisabled(), 'needs word');
  await page.fill('#confirm-word', 'löschen');
  await sheet().getByRole('button', { name: 'Endgültig löschen' }).click();
  await page.waitForTimeout(500);
  await page.locator('input[type=file][accept*=json]').setInputFiles(backup);
  await sheet().getByRole('button', { name: 'Alles ersetzen' }).click();
  await page.waitForTimeout(500);
  await nav('Heute');
  await waitAnim();
  expect((await eaten()) > 2000, 'restored totals ' + (await eaten()));
});

await step('reload keeps data (IndexedDB)', async () => {
  const before = await eaten();
  await page.reload();
  await nav('Heute');
  await waitAnim();
  expect((await eaten()) === before, 'persisted');
});

await step('dark mode screenshot', async () => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await waitAnim();
  await page.screenshot({ path: `${OUT}/09-today-dark.png` });
  await nav('Statistik');
  await page.screenshot({ path: `${OUT}/10-stats-dark.png` });
  await page.emulateMedia({ colorScheme: 'light' });
});

await step('narrow screen (360 px) has no horizontal scroll', async () => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const t of ['Heute', 'Statistik', 'Rezepte', 'Profil']) {
    await nav(t);
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(w <= 360, `${t} scrollWidth ${w}`);
  }
});

await ctx.close();

// ---- Offline / PWA test with the real service worker ----
await step('service worker caches app + database; works offline', async () => {
  const c2 = await browser.newContext({ ...devices['iPhone 13'], locale: 'de-DE' });
  const p2 = await c2.newPage();
  await p2.goto(URL);
  await p2.evaluate(async () => { await navigator.serviceWorker.ready; });
  await p2.waitForTimeout(2500);
  await p2.reload(); // now controlled by the SW
  await p2.evaluate(async () => { await navigator.serviceWorker.ready; });
  await c2.setOffline(true);
  await p2.reload();
  await p2.getByRole('button', { name: 'Später' }).click();
  await p2.getByRole('button', { name: 'Lebensmittel hinzufügen' }).click();
  await p2.fill('#food-search', 'apfel');
  await p2.locator('.list-item', { hasText: 'Apfel, roh' }).first().waitFor({ timeout: 8000 });
  expect(await p2.getByRole('button', { name: /Offline/ }).count(), 'online search disabled offline');
  const manifest = await p2.evaluate(() => document.querySelector('link[rel=manifest]')?.getAttribute('href'));
  expect(!!manifest, 'manifest linked');
  await c2.close();
});

await browser.close();
if (errors.length) {
  failures++;
  console.log('✗ console/page errors:\n   ' + [...new Set(errors)].join('\n   '));
}
console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED', `(OFF mock calls: ${offCalls})`);
process.exit(failures ? 1 : 0);
