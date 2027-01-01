import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { getMorningPhase } from '../scripts/morning-window.mjs';
import { renderPhotoHtml } from '../scripts/photo-template.mjs';
import { pickTheme, prepareReelData } from '../scripts/reel-template.mjs';
import { findDailyPost, getBudapestIsoDate, graphRequest, requireCurrentMedia, waitForFacebookReel } from '../scripts/social-publishing.mjs';

test('Budapest date changes at local midnight in summer and winter', () => {
  assert.equal(getBudapestIsoDate(new Date('2026-10-09T22:01:00Z')), '2026-10-10');
  assert.equal(getBudapestIsoDate(new Date('2026-12-31T23:01:00Z')), '2027-01-01');
});

test('deduplicate the daily nameday header even when caption details change', () => {
  const caption = '📅 Ma, október 10. Gedeon névnapja van.\nNew text';
  const post = { id: 'one', message: caption.split('\n')[0] + '\nOld text', created_time: '2026-10-10T04:00:00Z' };
  assert.equal(findDailyPost([post], caption, '2026-10-10', 'facebook'), post);
  const media = { id: 'two', caption, timestamp: '2026-10-09T22:01:00Z' };
  assert.equal(findDailyPost([media], caption, '2026-10-10', 'instagram'), media);
  assert.equal(findDailyPost([post], caption, '2026-10-11', 'facebook'), undefined);
  assert.equal(findDailyPost([{ ...post, message: 'Other post' }], caption, '2026-10-10', 'facebook'), undefined);
});

test('a current dynamic JSON cannot allow an old image or missing reel', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ imageDate: '2026-10-09', reelDate: null }));
  await assert.rejects(requireCurrentMedia('https://nevnap.app', 'image', '2026-10-10'), /image is stale/);
  await assert.rejects(requireCurrentMedia('https://nevnap.app', 'reel', '2026-10-10'), /reel is stale/);
});

test('current static image and video manifests are accepted', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ imageDate: '2026-10-10', reelDate: '2026-10-10' }));
  await requireCurrentMedia('https://nevnap.app', 'image', '2026-10-10');
  await requireCurrentMedia('https://nevnap.app', 'reel', '2026-10-10');
});

test('a rebuilt video must use the new renderer version before republishing', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ reelDate: '2026-10-10' }));
  await assert.rejects(requireCurrentMedia('https://nevnap.app', 'reel', '2026-10-10', 'calendar-sheets-v1'), /renderer is outdated/);
  const manifest = { reelDate: '2026-10-10', reelVersion: 'calendar-sheets-v1', reelSha256: 'abc123' };
  t.mock.method(globalThis, 'fetch', async () => Response.json(manifest));
  assert.deepEqual(await requireCurrentMedia('https://nevnap.app', 'reel', '2026-10-10', 'calendar-sheets-v1'), manifest);
});

test('live reel verification rejects wrong MP4 bytes even with a current manifest', async (t) => {
  const { verifyDeployedReel } = await import('../scripts/social-publishing.mjs');
  const { createHash } = await import('node:crypto');
  const clip = 'test MP4 bytes';
  const sha = createHash('sha256').update(clip).digest('hex');
  let bytes = 'old MP4 bytes';
  t.mock.method(globalThis, 'fetch', async (url) => {
    const target = new URL(url);
    if (target.pathname === '/social/build.json') {
      return Response.json({ reelDate: '2026-10-10', reelVersion: 'calendar-sheets-v1', reelSha256: sha });
    }
    assert.equal(target.pathname, '/social/today-reel.mp4');
    assert.equal(target.searchParams.get('v'), `2026-10-10-${sha}`);
    return new Response(bytes, { headers: { 'Content-Type': 'video/mp4' } });
  });
  await assert.rejects(async () => verifyDeployedReel('https://nevnap.app', '2026-10-10', 'calendar-sheets-v1'), /SHA-256 mismatch/);
  bytes = clip;
  await verifyDeployedReel('https://nevnap.app', '2026-10-10', 'calendar-sheets-v1');
});

test('Meta reads use bearer auth, not a credential-bearing URL', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.searchParams.has('access_token'), false);
    assert.equal(options.headers.Authorization, 'Bearer secret-token');
    return Response.json({ data: [] });
  });
  assert.deepEqual(await graphRequest('v25.0', 'secret-token', '/account/media', { limit: '25' }), { data: [] });
});

test('Meta API failures surface the error code but redact credentials', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: { code: 190, message: 'Expired secret-token' } }, { status: 400 }));
  await assert.rejects(graphRequest('v25.0', 'secret-token', '/account/media', {}), (error) => {
    assert.match(error.message, /code 190/);
    assert.equal(error.message.includes('secret-token'), false);
    return true;
  });
});

test('Facebook Reel deduplication does not mistake a photo for a video', () => {
  const caption = '📅 Ma, október 10. Gedeon névnapja van.';
  const photo = { message: caption, created_time: '2026-10-10T04:00:00Z' };
  assert.equal(findDailyPost([photo], caption, '2026-10-10', 'facebook-reel'), undefined);
  const video = { description: caption, created_time: photo.created_time, id: 'reel' };
  assert.equal(findDailyPost([video], caption, '2026-10-10', 'facebook-reel'), video);
});

test('Facebook waits for confirmed publishing, not just accepted upload', async (t) => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => Response.json({ status: {
    publishing_phase: { status: ++calls === 1 ? 'in_progress' : 'complete' },
  } }));
  await waitForFacebookReel('v25.0', 'secret-token', 'video', { attempts: 2, delayMs: 0 });
  assert.equal(calls, 2);
});

test('Facebook surfaces processing failures and unconfirmed publication', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ status: { video_status: 'error' } }));
  await assert.rejects(waitForFacebookReel('v25.0', 'secret-token', 'video'), /failed during processing/);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ status: { video_status: 'processing' } }));
  await assert.rejects(waitForFacebookReel('v25.0', 'secret-token', 'video', { attempts: 1 }), /did not confirm publication/);
});

const workflow = (name) => readFileSync(new URL(`../.github/workflows/${name}.yml`, import.meta.url), 'utf8');

test('each daily post has exactly one scheduled workflow', () => {
  const morning = workflow('morning-posts');
  assert.match(morning, /^  schedule:/m);
  assert.match(morning, /npm run facebook:post/);
  assert.match(morning, /npm run instagram:reel/);
  assert.match(workflow('facebook-daily-reel'), /^  schedule:/m);
  for (const name of ['facebook-daily-post', 'instagram-daily-reel', 'tiktok-daily-reel', 'youtube-daily-short']) {
    assert.doesNotMatch(workflow(name), /^  schedule:/m, name);
  }
});

test('the morning phase follows the Budapest clock in winter and summer', () => {
  const cases = [
    ['2027-01-01T16:59:00Z', 'catch-up'], ['2027-01-01T17:00:00Z', 'idle'],
    ['2027-01-01T20:59:00Z', 'idle'], ['2027-01-01T21:00:00Z', 'before-midnight'],
    ['2027-01-01T22:59:59Z', 'before-midnight'], ['2027-01-01T23:00:00Z', 'before-posting'],
    ['2027-01-02T04:29:59Z', 'before-posting'], ['2027-01-02T04:30:00Z', 'catch-up'],
    ['2027-07-01T03:29:59Z', 'before-posting'], ['2027-07-01T03:30:00Z', 'catch-up'],
    // Clocks go forward on 28 March and back on 31 October 2027.
    ['2027-03-28T03:29:59Z', 'before-posting'], ['2027-03-28T03:30:00Z', 'catch-up'],
    ['2027-10-31T04:29:59Z', 'before-posting'], ['2027-10-31T04:30:00Z', 'catch-up'],
  ];
  for (const [instant, phase] of cases) { assert.equal(getMorningPhase(new Date(instant)), phase, instant); }
});

test('the daily photo shows every main name once, large, and asks no one to tag', () => {
  const data = prepareReelData({ date: { iso: '2027-07-26' }, primaryNames: ['Anna', 'Panna', 'Anikó'], secondaryNames: ['Panna', 'Anett'] }, { namedays: [], meanings: {} });
  const html = renderPhotoHtml({ data, theme: pickTheme('2027-07-26'), fontsDir: 'file:///fonts', iconSrc: 'file:///icon.png' });
  for (const name of ['Anna', 'Panna', 'Anikó']) { assert.match(html, new RegExp(`>${name}\\b|</i> ${name}<`, 'u')); }
  assert.match(html, /Ma ünnepel még: Anett</);
  assert.doesNotMatch(html, /[Jj]elöld/);
});

test('captions read naturally for every day of the year', async () => {
  const bundle = await build({ entryPoints: ['src/lib/social-card.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
  const { buildTodaySocialContent } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
  const captionFor = (iso) => buildTodaySocialContent(new Date(`${iso}T10:00:00Z`)).facebookCaption;
  assert.match(captionFor('2027-01-02'), /✨ Ábel név: héber eredetű; jelentése: lehelet, mulandóság\n/);
  assert.match(captionFor('2027-01-01'), /✨ Fruzsina név: görög-magyar eredetű; jelentése: vidám\n/);
  assert.match(captionFor('2027-01-13'), /győzelmet hozó\n/);
  for (let day = 0; day < 366; day++) {
    const caption = captionFor(new Date(Date.UTC(2028, 0, 1 + day)).toISOString().slice(0, 10));
    assert.doesNotMatch(caption, /név: Az? |ismeretlen|bizonytalan|^✨.*[\s;,:]$/mu, caption);
  }
});
