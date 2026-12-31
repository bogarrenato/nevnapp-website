// Regression tests for the responsive header: on a phone nothing the header
// opens may leave the viewport, and the support (Ko-fi) link is always visible
// right next to the menu button. Run after `npm run build`:
//   node --test tests/responsive-header.test.mjs
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };
let server, browser, origin;

before(async () => {
  server = createServer(async (req, res) => {
    try {
      let file = join(dist, normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)));
      if (!file.startsWith(dist.replace(/\/$/, ''))) throw new Error('outside dist');
      if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
      res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' });
      res.end(await readFile(file));
    } catch { res.writeHead(404); res.end('not found'); }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
after(async () => { await browser?.close(); server?.close(); });

async function open(width, height, path = '/') {
  const context = await browser.newContext({ viewport: { width, height }, isMobile: width < 700, hasTouch: width < 700 });
  // Third-party scripts are irrelevant here and unreachable offline.
  await context.route((url) => !url.href.startsWith(origin), (route) => route.abort());
  await context.addInitScript(() => { try { localStorage.setItem('nevnap-consent', JSON.stringify({ necessary: true, analytics: false, marketing: false, ts: Date.now() })); } catch {} });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(origin + path, { waitUntil: 'load' });
  return page;
}
const box = (page, selector) => page.locator(selector).first().boundingBox();
const settled = (page) => page.waitForTimeout(700);

for (const width of [320, 360, 375, 390, 430]) {
  test(`${width}px: page and open menu stay inside the viewport`, async () => {
    const page = await open(width, 800);
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.equal(await overflow(), 0, 'the page scrolls horizontally');

    await page.click('[data-menu-toggle]');
    await settled(page);
    const menu = await box(page, '#site-menu');
    assert.ok(menu, 'menu panel is not rendered');
    assert.ok(menu.x >= 0, `menu starts off-screen at x=${menu.x}`);
    assert.ok(menu.x + menu.width <= width, `menu ends off-screen at ${menu.x + menu.width}`);
    assert.equal(await overflow(), 0, 'opening the menu causes horizontal scroll');
    await page.context().close();
  });

  test(`${width}px: support link sits beside the menu button, both tappable`, async () => {
    const page = await open(width, 800);
    const kofi = await box(page, 'header a[href*="ko-fi.com"]');
    const toggle = await box(page, '[data-menu-toggle]');
    assert.ok(kofi && toggle, 'support link or menu button is missing from the header');
    assert.ok(kofi.width >= 44 && kofi.height >= 44, 'support link is smaller than 44px');
    assert.ok(kofi.x >= 0 && kofi.x + kofi.width <= width, 'support link is off-screen');
    assert.ok(Math.abs(kofi.y - toggle.y) < 4, 'support link is not on the menu row');
    assert.ok(toggle.x - (kofi.x + kofi.width) <= 16, 'support link is not adjacent to the menu button');
    await page.context().close();
  });

  test(`${width}px: download panel stays inside the viewport`, async () => {
    const page = await open(width, 800);
    await page.click('header [data-download-trigger]');
    await settled(page);
    const sheet = await box(page, '#download-sheet [role="dialog"]');
    assert.ok(sheet, 'download sheet is not rendered');
    assert.ok(sheet.x >= 0 && sheet.x + sheet.width <= width, 'download sheet is wider than the screen');
    assert.ok(sheet.y + sheet.height <= 800 + 1, 'download sheet is below the screen');
    assert.equal(await page.locator('#download-sheet a[href*="apps.apple.com"]').count(), 1);
    assert.equal(await page.locator('#download-sheet a[href*="play.google.com"]').count(), 1);
    await page.keyboard.press('Escape');
    await settled(page);
    assert.equal(await page.locator('#download-sheet').isHidden(), true, 'Escape does not close the sheet');
    await page.context().close();
  });
}

test('desktop: full navigation, labelled support link, anchored download popover', async () => {
  const page = await open(1440, 900);
  assert.equal(await page.locator('[data-menu-toggle]').isVisible(), false);
  assert.equal(await page.locator('header nav a[href="/names"]').first().isVisible(), true);
  assert.match(await page.locator('header a[href*="ko-fi.com"]').first().innerText(), /Támogass/);
  await page.click('header [data-download-trigger]');
  await settled(page);
  const pop = await box(page, 'header [data-download-menu]');
  assert.ok(pop && pop.x >= 0 && pop.x + pop.width <= 1440, 'download popover leaves the viewport');
  await page.context().close();
});
test('inner pages keep the same header behaviour', async () => {
  const page = await open(375, 800, '/names/');
  await page.click('[data-menu-toggle]');
  await settled(page);
  const menu = await box(page, '#site-menu');
  assert.ok(menu.x >= 0 && menu.x + menu.width <= 375);
  assert.ok(await box(page, 'header a[href*="ko-fi.com"]'));
  await page.context().close();
});

// Inner pages share the system: none of them may scroll sideways on a phone,
// and the sticky jump bars (letters, months) must stay inside the screen.
for (const path of ['/names/', '/calendar/', '/name/Brigitta/', '/day/10-13/', '/blog/', '/blog/mi-a-nevnap/', '/contact/', '/privacy/', '/en/']) {
  test(`375px: ${path} fits the viewport`, async () => {
    const page = await open(375, 800, path);
    await settled(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.equal(overflow, 0, `${path} scrolls horizontally by ${overflow}px`);
    const jump = await page.locator('[data-jump]').count() ? await box(page, '[data-jump]') : null;
    if (jump) assert.ok(jump.x >= 0 && jump.x + jump.width <= 375, 'jump bar leaves the viewport');
    await page.context().close();
  });
}

test('jump bar follows the section being read', async () => {
  const page = await open(375, 800, '/names/');
  await page.evaluate(() => document.getElementById('letter-M')?.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await page.waitForTimeout(900);
  assert.equal(await page.locator('[data-jump] a[aria-current="true"]').innerText(), 'M');
  await page.context().close();
});

const calendars = (page) => page.evaluate(() => ['[data-hero] .cal', '[data-year] .cal'].map((selector) => document.querySelector(selector).offsetWidth));

test('phone: the calendars keep their size while the address bar hides', async () => {
  const page = await open(390, 664);
  await settled(page);
  const [opening] = await calendars(page);
  await page.setViewportSize({ width: 390, height: 680 });
  await settled(page);
  assert.ok((await calendars(page))[0] > opening, 'a window that is still sliding open measures again');
  await page.touchscreen.tap(8, 300);
  const before = await page.evaluate(() => document.documentElement.scrollHeight);
  const sizes = await calendars(page);
  for (const height of [700, 745]) await page.setViewportSize({ width: 390, height });
  await settled(page);
  assert.deepEqual(await calendars(page), sizes);
  assert.equal(await page.evaluate(() => document.documentElement.scrollHeight), before, 'the page must not jump either');
  await page.evaluate(() => scrollTo({ top: document.querySelector('[data-year-track]').getBoundingClientRect().top + scrollY + 800, behavior: 'instant' }));
  assert.ok(await page.evaluate(() => document.querySelector('.year-stage').getBoundingClientRect().bottom >= innerHeight), 'the wall reaches the bottom of the taller window');
  await page.setViewportSize({ width: 745, height: 390 });
  await settled(page);
  assert.ok((await calendars(page))[0] < sizes[0], 'a turned phone measures again');
  await page.context().close();
});

test('phone: a sheet that is only lifted lies down as soon as the page scrolls', async () => {
  const page = await open(390, 664);
  await page.waitForSelector('.paper-stage:not([hidden])', { state: 'attached' });
  await page.evaluate(() => scrollTo({ top: 60, behavior: 'instant' }));
  await page.waitForSelector('.paper-stage[hidden]', { state: 'attached', timeout: 400 });
  assert.match(await page.locator('[data-hero] .print-title').innerText(), /^Ma\s/);
  await page.context().close();
});

/** A first visit, as in the browser inside a messenger: nothing is stored, the cookie question is open. */
async function firstVisit(width, height, canShare = false) {
  const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true });
  await context.route((url) => !url.href.startsWith(origin), (route) => route.abort());
  await context.addInitScript((shares) => {
    delete Navigator.prototype.share;
    if (shares) Navigator.prototype.share = async ({ text }) => { window.shared = text; };
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => { window.copied = text; } } });
    const Real = window.AudioContext;
    window.grains = 0;
    window.AudioContext = class extends Real { createBufferSource() { window.grains += 1; return super.createBufferSource(); } };
  }, canShare);
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(origin + '/', { waitUntil: 'load' });
  await page.waitForSelector('html.paper-ready');
  return page;
}

for (const [width, height] of [[360, 640], [390, 664], [412, 700]]) {
  test(`first visit at ${width}px: the cookie question leaves the calendar's buttons free, and tearing does not move them`, async () => {
    const page = await firstVisit(width, height);
    const before = await box(page, '[data-tear]');
    await page.locator('[data-tear]').tap();
    await page.locator('[data-back-today]').waitFor();
    assert.deepEqual(await box(page, '[data-tear]'), before, 'a second tap must not land on another button');
    const back = await box(page, '[data-back-today]');
    assert.ok(back.height >= 44 && back.width >= 60, `${back.width}x${back.height}`);
    await page.locator('[data-back-today]').tap();
    await page.waitForFunction(() => /^Ma\s/.test(document.querySelector('[data-hero] .print-title').innerText));
    await page.context().close();
  });
}

test('phone: switching the sound on is heard at once', async () => {
  const page = await firstVisit(390, 664);
  await page.locator('[data-sound]').tap();
  assert.ok(await page.evaluate(() => window.grains) > 0);
  await page.context().close();
});

test('phone: where nothing can be shared, the button says copy and the answer is on the screen', async () => {
  const page = await firstVisit(390, 664);
  const send = page.locator('[data-letter-send]');
  assert.match(await send.innerText(), /másol/i);
  await send.scrollIntoViewIfNeeded();
  // An iPhone allows copying and sharing only at the tap itself, not after an animation.
  assert.ok(await send.evaluate((button) => { button.click(); return window.copied?.length ?? 0; }) > 10, 'copied at the tap');
  await page.waitForFunction(() => document.querySelector('[data-letter-note]').textContent !== '');
  await settled(page);
  const note = await box(page, '[data-letter-note]');
  assert.ok(note.y >= 0 && note.y + note.height <= 664, `the note is at ${note.y}`);
  await page.context().close();
});

test('phone: the share window opens at the tap itself', async () => {
  const page = await firstVisit(390, 664, true);
  const send = page.locator('[data-letter-send]');
  assert.match(await send.innerText(), /küld/i);
  assert.ok(await send.evaluate((button) => { button.click(); return window.shared?.length ?? 0; }) > 10, 'shared at the tap');
  await page.context().close();
});

/** Where everything on the first screen stands, except the print on the sheet itself. */
const standing = (page) => page.evaluate(() => Object.fromEntries(['.cal', '[data-tear]', '[data-sound]', '[data-lead]', '#hero-search', '.wall-hero-stores', '[data-daily="secondary-links"]'].map((selector) => {
  const { x, y, width, height } = document.querySelector('[data-hero]').querySelector(selector).getBoundingClientRect();
  return [selector, [x, y + scrollY, width, height].map(Math.round)];
}).concat([['page', document.documentElement.scrollHeight]])));

for (const [width, height, path] of [[1512, 752, '/'], [1280, 720, '/'], [1024, 768, '/'], [844, 390, '/'], [390, 664, '/'], [360, 640, '/pl'], [360, 640, '/el'], [1280, 720, '/el']]) {
  test(`${path} at ${width}x${height}: tearing, going back and an unknown name move nothing on the first screen`, async () => {
    const page = await open(width, height, path);
    await page.waitForSelector('html.paper-ready');
    await settled(page);
    const before = await standing(page);
    for (let tear = 1; tear <= 6; tear++) {
      const said = await page.locator('[data-announce]').textContent();
      await page.locator('[data-tear]').click();
      await page.waitForFunction((text) => document.querySelector('[data-announce]').textContent !== text, said);
      await page.waitForTimeout(450);
      assert.deepEqual(await standing(page), before, `after tear ${tear}`);
    }
    await page.locator('[data-back-today]').click();
    await page.waitForSelector('[data-back-today][data-away]', { state: 'attached' });
    assert.deepEqual(await standing(page), before, 'back to today');
    if (width >= 960) {
      await page.fill('#hero-search', 'Xqzw');
      await page.press('#hero-search', 'Enter');
      await page.waitForFunction(() => document.querySelector('#hero-search-note').textContent !== '');
      assert.deepEqual(await standing(page), before, 'an unknown name');
      const [note, stores] = [await box(page, '#hero-search-note'), await box(page, '.wall-hero-stores')];
      assert.ok(note.y + note.height <= stores.y + 1, 'the answer fits above the store buttons');
    } else {
      const above = async () => [await box(page, '.cal'), await box(page, '#hero-search')].map(({ x, y, width: w, height: h }) => [x, y, w, h].map(Math.round));
      await page.locator('#hero-search').scrollIntoViewIfNeeded();
      const still = await above();
      await page.fill('#hero-search', 'Xqzw');
      await page.press('#hero-search', 'Enter');
      await page.waitForFunction(() => document.querySelector('#hero-search-note').textContent !== '');
      assert.deepEqual(await above(), still, 'an unknown name leaves the calendar and the field');
    }
    await page.context().close();
  });
}

for (const [width, path] of [[360, '/'], [390, '/'], [844, '/'], [1280, '/'], [360, '/pl'], [360, '/el'], [1280, '/pl']]) {
  test(`${path} at ${width}px: another text or another name does not move the letter`, async () => {
    const page = await open(width, 800, path);
    await page.waitForSelector('html.paper-ready');
    await settled(page);
    const letter = () => page.evaluate(() => ['[data-daily="phone-date"]', '[data-panel="middle"]', '[data-panel="bottom"]', '[data-letter-to]', '[data-letter-send]'].map((selector) => {
      const { y, height } = document.querySelector(selector).getBoundingClientRect();
      return [selector, Math.round(y + scrollY), Math.round(height)];
    }));
    const before = await letter();
    for (let turn = 1; turn <= 40; turn++) {
      await page.evaluate(() => document.querySelector('[data-letter-next]').click());
      assert.deepEqual(await letter(), before, `text ${turn}`);
    }
    for (const name of ['Eta', 'Bernadett', 'Mária', 'Anna', 'Maximilián', 'Maria', 'Θεοδώρα', 'Xqzw']) {
      await page.fill('[data-letter-to]', name);
      assert.deepEqual(await letter(), before, name);
    }
    await page.context().close();
  });
}

for (const [width, height] of [[390, 664], [844, 390], [1280, 720]]) {
  test(`${width}x${height}: an unknown name does not lift the year's search`, async () => {
    const page = await open(width, height);
    await page.waitForSelector('.year.is-live');
    await page.evaluate(() => {
      const track = document.querySelector('[data-year-track]').getBoundingClientRect();
      scrollTo({ top: track.bottom + scrollY - innerHeight - 30, behavior: 'instant' });
    });
    await page.waitForSelector('.slip-ask[data-active]');
    await settled(page);
    const places = () => page.evaluate(() => ['#year-search', '.slip-ask', '[data-year-pad] .cal'].map((selector) => {
      const { x, y, height: tall } = document.querySelector(selector).getBoundingClientRect();
      return [selector, x, y, tall].map((value) => typeof value === 'number' ? Math.round(value) : value);
    }));
    const before = await places();
    await page.fill('#year-search', 'Xqzw');
    await page.press('#year-search', 'Enter');
    await page.waitForFunction(() => document.querySelector('#year-search-note').textContent !== '');
    assert.deepEqual(await places(), before);
    await page.context().close();
  });
}
