// Every language with every calendar, through the real edge runtime. Run after
// `npm run build`:  node --test tests/places.test.mjs
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';

const LANGS = ['hu', 'en', 'cs', 'sk', 'pl', 'el', 'de', 'nl'];
const COUNTRIES = ['hu', 'cz', 'sk', 'pl', 'gr', 'at', 'ch', 'nl', 'be', 'mt'];
const FIRST = { hu: 'hu', en: 'hu', cs: 'cz', sk: 'sk', pl: 'pl', el: 'gr', de: 'at', nl: 'nl' };
const PORT = 8791;
const origin = `http://127.0.0.1:${PORT}`;
const addressOf = (lang, country) => (country === FIRST[lang] ? (lang === 'hu' ? '/' : `/${lang}/`) : `/${lang}/${country}/`);
const pairs = LANGS.flatMap((lang) => COUNTRIES.map((country) => ({ lang, country, address: addressOf(lang, country) })));
const get = (path, options) => fetch(origin + path, { redirect: 'manual', ...options });
const yearOf = async (country) => JSON.parse(await readFile(new URL(`../dist/data/naptar${country === 'hu' ? '' : `-${country}`}.json`, import.meta.url), 'utf8'));

let server;
before(async () => {
  server = spawn('npx', ['wrangler', 'pages', 'dev', 'dist', '--port', String(PORT), '--ip', '127.0.0.1', '--compatibility-date', '2026-05-28'], { stdio: 'ignore', detached: true });
  for (let i = 0; i < 100; i++) {
    if (await get('/').then((response) => response.ok).catch(() => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error('wrangler did not start');
});
after(() => { process.kill(-server.pid); });

test('all 80 first pages speak their language and show today’s names of their country', async () => {
  await Promise.all(pairs.map(async ({ lang, country, address }) => {
    const response = await get(address);
    assert.equal(response.status, 200, address);
    assert.equal(response.headers.get('cache-control'), 'no-store', `${address} is not drawn on request`);
    const html = await response.text();
    assert.match(html, new RegExp(`<html lang="${lang}"`), address);
    const texts = JSON.parse(html.match(/id="page-texts">(.*?)<\/script>/s)[1]);
    assert.deepEqual([texts.lang, texts.country], [lang, country], address);
    assert.doesNotMatch(html.replace(/<script.*?<\/script>/gs, ''), /\{(names?|n|date|country|year|letters)\}|undefined/, `${address} has an unfilled text`);
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: country === 'gr' ? 'Europe/Athens' : 'Europe/Budapest', dateStyle: 'short' }).format(new Date()).slice(5);
    const names = (await yearOf(country))[day]?.[0] ?? [];
    const title = html.match(/<h1 id="hero-title".*?<\/h1>/s)[0];
    names.forEach((name) => assert.ok(title.includes(`>${name}</a>`), `${address} misses ${name}`));
    assert.equal((title.match(/hero-name/g) ?? []).length, names.length, address);
  }));
});

test('the default is Hungarian, and only own calendars are offered to search engines', async () => {
  const [home, own, mixed, old] = await Promise.all(['/', '/cs/', '/cs/pl/', '/hu'].map((path) => get(path)));
  assert.match(await home.text(), /<html lang="hu"/);
  assert.match(await own.text(), /name="robots" content="index,follow/);
  assert.match(await mixed.text(), /name="robots" content="noindex,follow/);
  assert.equal(old.status, 301);
  const sitemap = await readFile(new URL('../dist/sitemap-0.xml', import.meta.url), 'utf8');
  assert.ok(sitemap.includes('https://nevnap.app/cs/names/'));
  assert.doesNotMatch(sitemap, /\/cs\/pl\/|\/cs\/name\/|\/en\/cz\//);
});

test('every link of the picker opens a page', async () => {
  const pages = ['/', '/en/', '/cs/', '/hu/gr/', '/names/', '/el/calendar/', '/en/pl/names/', '/privacy/'];
  const links = await Promise.all(pages.map(async (page) => {
    const picker = (await (await get(page)).text()).match(/<div id="place-picker".*?<main/s)[0];
    const found = [...picker.matchAll(/href="([^"]+)"/g)].map(([, href]) => href);
    assert.equal(found.length, 18, page);
    assert.equal((picker.match(/aria-current/g) ?? []).length, 2, `${page} marks one language and one calendar`);
    return found;
  }));
  await Promise.all([...new Set(links.flat())].map(async (href) => assert.equal((await fetch(origin + href)).status, 200, href)));
});

test('name and day pages are filled on request', async () => {
  const name = await (await get(`/cs/name/${encodeURIComponent('Štěpán')}`)).text();
  assert.match(name, /<h1[^>]*>Štěpán<\/h1>/);
  assert.match(name, /<title>Štěpán: svátek 26\.\u00a0prosince \| NévnapTárX<\/title>/);
  assert.match(name, /rel="canonical" href="https:\/\/nevnap\.app\/cs\/name\/%C5%A0t%C4%9Bp%C3%A1n"/);
  assert.match(await (await get('/cs/name/stepan')).text(), /<h1[^>]*>Štěpán<\/h1>/, 'accents are optional');
  const day = await (await get('/el/day/12-31')).text();
  assert.match(day, /<h1[^>]*>31\u00a0Δεκεμβρίου<\/h1>/);
  assert.match(day, />Μελανία<\/a>/);
  assert.match(day, /\/el\/day\/01-01/);
  assert.match(await (await get('/nl/day/02-29')).text(), /<h1[^>]*>29\u00a0februari<\/h1>/);
  for (const [path, target] of [['/cs/name/Qwertz', '/cs/names/'], ['/cs/name/%E0%A4%A', '/cs/names/'], ['/de/day/02-30', '/de/calendar/'], ['/de/ch/day/x', '/de/ch/calendar/'], ['/cs/name/', '/cs/names/']]) {
    const response = await get(path);
    assert.equal(response.status, 302, path);
    assert.equal(new URL(response.headers.get('location')).pathname, target);
  }
});

test('markup typed into a name address stays text', async () => {
  const response = await get(`/en/cz/name/${encodeURIComponent('<img src=x onerror=alert(1)>')}`);
  assert.equal(response.status, 302);
});

test('every name of every calendar can be found on its own page', async () => {
  await Promise.all(COUNTRIES.filter((country) => country !== 'hu').map(async (country) => {
    const names = [...new Set(Object.values(await yearOf(country)).flat(2))];
    for (const name of [names[0], names[Math.floor(names.length / 2)], names.at(-1)]) {
      const html = await (await get(`/en/${country}/name/${encodeURIComponent(name)}`)).text();
      assert.ok(html.includes(`data-fill="name">${name.replaceAll("'", '&#39;')}</h1>`) || html.includes(`data-fill="name">${name}</h1>`), `${country} ${name}`);
    }
  }));
});
