// Headless check of the pages with system Chrome (fresh temp profile) via playwright-core.
// Covers every model in docs/models.json plus two generated fixtures (served from test/fixtures, not from docs/).
// Needs network for the model-viewer CDN script. Screenshots go to .tmp/ (gitignored).
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { start } from './serve.mjs';
import { glbJson, clipNames } from './glb.mjs';
import { root, readModels } from './models.mjs';
import { fixtures } from './make-test-glbs.mjs'; // importing it regenerates the fixtures

const docs = path.join(root, 'docs');
const sites = [
  { dir: docs, models: readModels().models },
  { dir: fixtures, models: JSON.parse(fs.readFileSync(path.join(fixtures, 'models.json'), 'utf8')).models },
];
const servers = [await start(), await start(0, [fixtures, docs])]; // same pages, different models.json
const bases = servers.map(s => `http://127.0.0.1:${s.address().port}/`);
const browser = await chromium.launch({ channel: process.env.CHECK_CHANNEL || 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
fs.mkdirSync(path.join(root, '.tmp'), { recursive: true });
let fail = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail = 1; };
const errors = [];
async function newPage(viewport) {
  const page = await browser.newPage({ viewport });
  page.on('console', m => { if (m.type() === 'error') errors.push(`${page.url()}: ${m.text()} ${m.location().url}`); });
  page.on('pageerror', e => errors.push(`${page.url()}: ${e.message}`));
  return page;
}

const sets = new Map();
for (const [n, { dir, models }] of sites.entries()) for (const m of models) {
  // expected clips come straight from the GLB's JSON, never from the page code
  const expected = clipNames(glbJson(fs.readFileSync(path.join(dir, m.glb))));
  for (const [label, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]]) {
    const who = `${m.id} ${label}`;
    const page = await newPage(viewport);
    await page.goto(`${bases[n]}model.html?m=${m.id}`);
    await page.waitForSelector('body[data-ready="1"]', { timeout: 60000 });
    const labels = await page.$$eval('#clips button', bs => bs.map(b => b.textContent));
    ok(JSON.stringify(labels) === JSON.stringify(expected), `${who}: buttons [${labels}] == GLB clips [${expected}]`);
    sets.set(m.id, [...labels].sort().join());
    ok(await page.$('meta[name=robots][content=noindex]') !== null, `${who}: noindex`);
    ok(await page.$eval('#mv', e => !e.hasAttribute('ar')), `${who}: no ar attribute`);
    const credit = await page.textContent('#credit');
    ok(/Source model:/.test(credit) && /Author:/.test(credit) && /Licence:/.test(credit) && /not affiliated with the game/.test(credit)
      && /offered under the same licence/.test(credit) && (!/\bNC\b/.test(m.licence.name) || /non-commercial/.test(credit)), `${who}: credit block (${credit.replace(/\s+/g, ' ')})`);
    ok(await page.$eval('#mv', e => e.autoRotate), `${who}: auto-rotate on at load`);
    for (const name of labels) {
      await page.click(`#clips button[data-clip="${name}"]`);
      await page.waitForTimeout(150);
      const t1 = await page.evaluate(() => mv.currentTime);
      await page.waitForTimeout(330);
      const st = await page.evaluate(() => ({ name: mv.animationName, t: mv.currentTime, rot: mv.autoRotate, paused: mv.paused,
        dur: document.getElementById('dur').textContent, pp: document.getElementById('playpause').textContent }));
      ok(st.name === name && st.t !== t1 && !st.rot && !st.paused && /^\d+\.\d\d s$/.test(st.dur) && st.pp === 'Pause',
        `${who}: "${name}" plays (t ${t1.toFixed(2)} -> ${st.t.toFixed(2)}), auto-rotate off, duration ${st.dur}`);
    }
    await page.click('#playpause');
    const st2 = await page.evaluate(() => ({ rot: mv.autoRotate, paused: mv.paused }));
    ok(st2.rot && st2.paused, `${who}: pause restores auto-rotate`);
    // screenshot with a clip playing (idle if there is one: the figure stands in view)
    await page.click(`#clips button[data-clip="${labels.includes('idle') ? 'idle' : labels[0]}"]`);
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(root, '.tmp', `${m.id}-${label}.png`) });
    await page.close();
  }
}
// Models with `camera` limits: a visitor zooming out must get the whole scattered figure into the canvas.
// Both checks look at what a visitor gets: the default camera, then real wheel events and the rendered pixels.
const READY = 'body[data-ready="1"]';
const camera = page => page.evaluate(() => { const o = mv.getCameraOrbit(), t = mv.getCameraTarget();
  return [o.theta, o.phi, o.radius, mv.getFieldOfView(), t.x, t.y, t.z].map(v => v.toFixed(3)).join(' '); });
// Solid model pixels in the rendered canvas, and how many of them touch its border (the shadow is fainter).
const pixels = page => page.evaluate(async () => {
  const img = await createImageBitmap(await mv.toBlob({ idealAspect: false }));
  const c = new OffscreenCanvas(img.width, img.height).getContext('2d');
  c.drawImage(img, 0, 0);
  const { data, width: w, height: h } = c.getImageData(0, 0, img.width, img.height);
  let solid = 0, edge = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 200) {
    solid++; if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) edge++;
  }
  return { solid, edge };
});
ok(sites[0].models.some(m => m.camera), 'at least one published model has camera limits to check');
for (const m of sites[0].models) for (const [label, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]]) {
  const who = `${m.id} ${label}`;
  // the same page with every `camera` removed from models.json is the reference for the initial view
  const views = [];
  for (const strip of [false, true]) {
    const page = await newPage(viewport);
    if (strip) await page.route('**/models.json', route => route.fulfill({ json: { models: sites[0].models.map(({ camera, ...rest }) => rest) } }));
    await page.goto(`${bases[0]}model.html?m=${m.id}`);
    await page.waitForSelector(READY, { timeout: 60000 });
    await page.evaluate(() => { mv.autoRotate = false; mv.resetTurntableRotation(0); });
    await page.waitForTimeout(800);
    views.push(await camera(page));
    await page.close();
  }
  ok(views[0] === views[1], `${who}: initial camera same as without limits (${views[0]})`);
  if (!m.camera) continue;
  const page = await newPage(viewport);
  await page.goto(`${bases[0]}model.html?m=${m.id}`);
  await page.waitForSelector(READY, { timeout: 60000 });
  const clips = await page.evaluate(() => mv.availableAnimations.filter(n => n === 'explode' || n === 'death'));
  ok(clips.length > 0, `${who}: has a scattering clip [${clips}]`);
  for (const clip of clips) {
    await page.click(`#clips button[data-clip="${clip}"]`);
    await page.waitForTimeout(500);
    // hold the last frame, where the pieces lie still
    await page.evaluate(() => { mv.pause(); mv.currentTime = mv.duration - 0.02; mv.resetTurntableRotation(0); });
    await page.hover('#mv');
    for (let i = 0; i < 30; i++) { await page.mouse.wheel(0, 100); await page.waitForTimeout(30); }
    const results = [];
    for (const phi of [45, 75]) for (const theta of [0, 60, 120, 180, 240, 300]) {
      await page.evaluate(o => { mv.cameraOrbit = o; mv.jumpCameraToGoal(); }, `${theta}deg ${phi}deg 100m`); // clamped to the limit
      await page.waitForTimeout(250);
      results.push({ theta, phi, ...await pixels(page) });
    }
    const cut = results.filter(r => r.edge || r.solid < 200);
    ok(!cut.length, `${who}: "${clip}" end pose fits the canvas zoomed out, ${results.length} angles (${await camera(page)})${cut.length ? ' cut: ' + JSON.stringify(cut) : ''}`);
    await page.screenshot({ path: path.join(root, '.tmp', `${m.id}-${label}-${clip}-zoomed-out.png`) });
  }
  await page.close();
}

ok(sets.size >= 3 && new Set(sets.values()).size === sets.size, `every model has its own set of buttons: ${[...sets].map(([id, v]) => `${id}=[${v}]`).join(' ')}`);

const page = await newPage({ width: 390, height: 844 });
await page.goto(bases[0]);
await page.waitForFunction(() => !document.getElementById('list').textContent.includes('Loading'));
ok(await page.$('meta[name=robots][content=noindex]') !== null, 'index: noindex');
const shown = await page.$$eval('#list a', as => as.map(a => ({ href: a.getAttribute('href'), text: a.textContent })));
const visible = sites[0].models.filter(m => !m.hidden);
ok(visible.length > 0 && shown.length === visible.length && visible.every(m => shown.some(a => a.href === `model.html?m=${m.id}` && a.text.startsWith(m.title))),
  `index lists ${shown.length} model(s): ${shown.map(a => a.href).join(', ')}`);
ok(!errors.length, `no console errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
await browser.close(); servers.forEach(s => s.close());
process.exit(fail);
