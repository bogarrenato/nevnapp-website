/**
 * Timing of the 05:30 (Europe/Budapest) posts.
 *
 * GitHub starts scheduled runs hours late, so morning-posts.yml is scheduled
 * several times from the evening on. The first run that starts between 22:00 and
 * 05:30 waits here; later ones post only what is still missing that day.
 *
 * node scripts/morning-window.mjs start  → decides whether this run goes on
 * node scripts/morning-window.mjs wait   → returns at 05:30
 */
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

import { REEL_VERSION } from './reel-template.mjs';
import { getBudapestIsoDate, requireCurrentMedia } from './social-publishing.mjs';

const POSTING_MINUTE = 5 * 60 + 30;
const CATCH_UP_END_MINUTE = 18 * 60;
const EVENING_START_MINUTE = 22 * 60;
const CHECK_INTERVAL_MS = 15_000;
const SITE_URL = (process.env.PUBLIC_SITE_URL || 'https://nevnap.app').replace(/\/+$/, '');

const budapestClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Budapest', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function getMorningPhase(now) {
  const [hours, minutes] = budapestClock.format(now).split(':').map(Number);
  const minuteOfDay = hours * 60 + minutes;
  if (minuteOfDay < POSTING_MINUTE) { return 'before-posting'; }
  if (minuteOfDay < CATCH_UP_END_MINUTE) { return 'catch-up'; }
  return minuteOfDay < EVENING_START_MINUTE ? 'idle' : 'before-midnight';
}

// Re-reads the clock instead of computing one long delay, so a DST change
// during the night cannot shift the posting time.
async function waitWhile(phase) {
  while (getMorningPhase(new Date()) === phase) {
    await new Promise((resolve) => setTimeout(resolve, CHECK_INTERVAL_MS));
  }
}

async function hasCurrentMedia() {
  try {
    const today = getBudapestIsoDate();
    await requireCurrentMedia(SITE_URL, 'image', today);
    await requireCurrentMedia(SITE_URL, 'reel', today, REEL_VERSION);
    return true;
  } catch (error) {
    console.log(`A fresh deploy is needed: ${error.message}`);
    return false;
  }
}

async function start() {
  const isIdleSchedule = process.env.GITHUB_EVENT_NAME === 'schedule' && getMorningPhase(new Date()) === 'idle';
  if (!isIdleSchedule) { await waitWhile('before-midnight'); }
  const isDeployNeeded = !isIdleSchedule && !(await hasCurrentMedia());
  const outputs = `active=${!isIdleSchedule}\ndeploy=${isDeployNeeded}\n`;
  console.log(outputs);
  if (process.env.GITHUB_OUTPUT) { fs.appendFileSync(process.env.GITHUB_OUTPUT, outputs); }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await (process.argv[2] === 'start' ? start() : waitWhile('before-posting'));
}
