// Headless check of the pages with system Chrome (fresh temp profile) via playwright-core.
// Needs network for the model-viewer CDN script. Screenshots go to .tmp/ (gitignored).
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { start } from './serve.mjs';
import { glbJson, clipNames } from './glb.mjs';
import { root, readModels } from './models.mjs';

const srv = await start();
const base = `http://127.0.0.1:${srv.address().port}/`;
const browser = await chromium.launch({ channel: process.env.CHECK_CHANNEL || 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
fs.mkdirSync(path.join(root, '.tmp'), { recursive: true });
let fail = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail = 1; };

for (const m of readModels().models) {
  // expected clips come straight from the GLB's JSON, never from the page code
  const expected = clipNames(glbJson(fs.readFileSync(path.join(root, 'docs', m.glb))));
  for (const [label, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]]) {
    const page = await browser.newPage({ viewport });
    await page.goto(`${base}model.html?m=${m.id}`);
    await page.waitForSelector('body[data-ready="1"]', { timeout: 60000 });
    const labels = await page.$$eval('#clips button', bs => bs.map(b => b.textContent));
    ok(JSON.stringify(labels) === JSON.stringify(expected), `${m.id} ${label}: buttons [${labels}] == GLB clips [${expected}]`);
    if (label === 'desktop') {
      ok(await page.$('meta[name=robots][content=noindex]') !== null, `${m.id}: noindex`);
      ok(await page.$eval('#mv', e => !e.hasAttribute('ar')) , `${m.id}: no ar attribute`);
      const credit = await page.textContent('#credit');
      ok(/Source model:/.test(credit) && /Author:/.test(credit) && /Licence:/.test(credit) && /not affiliated with the game/.test(credit), `${m.id}: credit block (${credit.replace(/\s+/g, ' ').slice(0, 90)}...)`);
      ok(await page.$eval('#mv', e => e.autoRotate), `${m.id}: auto-rotate on at load`);
      await page.click('#clips button:last-child');
      await page.waitForTimeout(500);
      const st = await page.evaluate(() => ({ rot: mv.autoRotate, paused: mv.paused, dur: document.getElementById('dur').textContent, pp: document.getElementById('playpause').textContent }));
      ok(!st.rot && !st.paused && /^\d+\.\d\d s$/.test(st.dur) && st.pp === 'Pause', `${m.id}: clip plays, auto-rotate off, duration ${st.dur}`);
      await page.click('#playpause');
      const st2 = await page.evaluate(() => ({ rot: mv.autoRotate, paused: mv.paused }));
      ok(st2.rot && st2.paused, `${m.id}: pause restores auto-rotate`);
      await page.click('#clips button:last-child');
      await page.waitForTimeout(800);
    }
    await page.screenshot({ path: path.join(root, '.tmp', `${m.id}-${label}.png`) });
    await page.close();
  }
}
const page = await browser.newPage();
await page.goto(base);
await page.waitForFunction(() => !document.getElementById('list').textContent.includes('Loading'));
ok(await page.$('meta[name=robots][content=noindex]') !== null, 'index: noindex');
const shown = await page.$$eval('#list a', as => as.map(a => a.href));
const visible = readModels().models.filter(m => !m.hidden).length;
ok(shown.length === visible, `index lists ${shown.length} visible model(s), hidden test entries skipped`);
await browser.close(); srv.close();
process.exit(fail);
