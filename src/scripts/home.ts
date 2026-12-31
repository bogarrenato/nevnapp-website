/** Home page: wires the calendars, the name search and the letter. */
import { monthName } from '../lib/dates';
import { fill } from '../lib/words';
import { Pad, dayFrom, loadStage, sound, type CalendarDay } from './pad';
import { startLetter } from './letter';
import { startNameCard } from './name-card';
import { texts } from './texts';
import { startYear } from './year';

const NUDGE_DELAY_MS = 1600;

const hero = document.querySelector<HTMLElement>('[data-hero]');
const block = hero?.querySelector<HTMLElement>('[data-cal]');
const iso = hero?.querySelector<HTMLTimeElement>('time[data-daily="hero-date"]')?.dateTime;

if (hero && block && iso) {
  const pad = new Pad(block, iso);
  const back = hero.querySelector<HTMLButtonElement>('[data-back-today]');
  const announce = hero.querySelector<HTMLElement>('[data-announce]');
  const tear = hero.querySelector<HTMLButtonElement>('[data-tear]');
  const lead = hero.querySelector<HTMLElement>('[data-lead]');
  const leadToday = lead?.querySelector('[data-lead-today]');
  const leadNext = lead?.querySelector('[data-lead-next]');
  /** Names the next day in the room today's sentence has; a long list is cut, the sheet shows it whole. */
  const writeNext = (day: CalendarDay): void => {
    if (!lead || !leadNext) return;
    leadNext.textContent = '';
    const room = lead.offsetHeight;
    const names = pad.namesOn(day);
    for (let count = Math.max(1, names.length); count > 0; count--) {
      leadNext.textContent = fill(texts.hero.next, { names: names.slice(0, count).join(', ') || texts.nobody });
      if (lead.offsetHeight <= room) return;
    }
  };
  pad.onDay = (day) => {
    const isToday = day.ahead === 0;
    if (back) {
      if (isToday && document.activeElement === back) tear?.focus({ preventScroll: true });
      back.toggleAttribute('data-away', isToday);
    }
    if (!isToday) writeNext(dayFrom(iso, (day.ahead ?? 0) + 1));
    leadToday?.toggleAttribute('data-away', !isToday);
    leadNext?.toggleAttribute('data-away', isToday);
    if (announce) announce.textContent = `${monthName(texts.lang, day.month)} ${day.day}. ${pad.namesOn(day).join(', ') || texts.nobody}`;
  };
  tear?.addEventListener('click', () => { void pad.rip(); });
  back?.addEventListener('click', () => { void pad.rip(dayFrom(iso, 0)); });
  hero.querySelector('[data-sound]')?.addEventListener('click', (event) => {
    if (event.currentTarget instanceof HTMLElement) event.currentTarget.setAttribute('aria-pressed', String(sound.toggle()));
  });

  const year = document.querySelector<HTMLElement>('[data-year]');
  const yearPad = year ? startYear(year) : undefined;
  const letter = document.querySelector<HTMLElement>('[data-letter]');
  const greet = letter ? startLetter(letter, iso) : (): void => undefined;
  startNameCard(Array.from(document.querySelectorAll<HTMLFormElement>('[data-name-search]')).map((form) => ({
    form,
    today: iso,
    pad: hero.contains(form) ? pad : yearPad,
  })), greet);

  void pad.prepare().then(() => {
    pad.enableDrag();
    document.documentElement.classList.add('paper-ready');
    return loadStage();
  }).then(() => {
    window.setTimeout(() => { if (window.scrollY < 80 && pad.current.ahead === 0) void pad.nudge(); }, NUDGE_DELAY_MS);
  }).catch(() => undefined);
}
