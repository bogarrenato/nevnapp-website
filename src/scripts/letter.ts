/** The sheet folds into an envelope, and the phone's own share window sends it. */
import { findName, type Year } from '../lib/calendar';
import { datesText, monthName } from '../lib/dates';
import { isForToday, pickGreetings } from '../lib/greetings';
import { fill } from '../lib/words';
import { fillNameList } from './name-card';
import { dayFrom, isCalm, loadYear } from './pad';
import { texts } from './texts';

const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';
const NOTE_MS = 8000;
const TEXTS_PER_NAME = 40;
const SCROLL_MS = 380;
/** Longer texts would not fit on the middle third of the sheet. */
const LONGEST_TEXT = 150;
/** A name with more days than this gets no date: the line would not fit above the name. */
const LISTED_DAYS = 2;

export function startLetter(section: HTMLElement, iso: string): (name: string) => void {
  const { lang, letter: words } = texts;
  const find = (name: string): HTMLElement | null => section.querySelector<HTMLElement>(`[data-${name}]`);
  const to = section.querySelector<HTMLInputElement>('[data-letter-to]');
  const from = section.querySelector<HTMLInputElement>('[data-letter-from]');
  const send = section.querySelector<HTMLButtonElement>('[data-letter-send]');
  const text = find('letter-text');
  const heading = find('letter-name');
  const address = find('letter-address');
  const note = find('letter-note');
  const parts = ['post', 'post-letter', 'post-flap', 'post-pocket', 'post-face'].map(find);
  if (!to || !from || !send || !text || !heading || !address || !note) return () => undefined;

  const dateLine = section.querySelector<HTMLElement>('[data-daily="phone-date"]');
  const lead = section.querySelector<HTMLElement>('[data-daily="phone-notif"]');
  const postmark = section.querySelector<HTMLElement>('[data-daily="sheet-month"]');
  const printed = { date: dateLine?.textContent ?? '', lead: lead?.textContent ?? '' };
  const today = dayFrom(iso, 0);
  let year: Year | undefined;
  let turn = 0;
  to.value = heading.textContent ?? '';
  // Browsers inside other apps often have no share window: say what the button will do there.
  const canShare = 'share' in navigator;
  if (!canShare) send.textContent = words.copy;

  /** The sheet carries the person's own day; returns whether that is today. */
  const writeDay = (name: string): boolean => {
    const found = year && findName(year, name);
    const isToday = [...(found?.main ?? []), ...(found?.other ?? [])].some(({ month, day }) => month === today.month && day === today.day);
    const date = found && found.main.length <= LISTED_DAYS ? datesText(lang, found.main) : '';
    const about = date ? fill(words.other, { name, date }) : words.write;
    if (dateLine) dateLine.textContent = isToday ? printed.date : date;
    if (lead) lead.textContent = isToday ? printed.lead : about;
    if (postmark) postmark.textContent = monthName(lang, (isToday ? today : found?.main[0] ?? today).month);
    return isToday;
  };

  const write = (): void => {
    const name = to.value.trim() || words.friend;
    const isToday = writeDay(name);
    // Without a name only the texts that do not need one are left.
    const templates = name ? texts.greetings : texts.greetings.filter(([, template]) => !template.includes('{name}'));
    const fitting = pickGreetings(name, templates, TEXTS_PER_NAME).filter(({ text: greeting }) => greeting.length <= LONGEST_TEXT && (isToday || !isForToday(greeting, texts.onlyToday)));
    text.textContent = fitting[turn % fitting.length]?.text ?? '';
    heading.textContent = name;
    address.textContent = name;
    heading.style.setProperty('--letters', String(Math.max(5, name.length)));
  };

  /** Fold down, fold up, slip in, close, turn over. */
  const fold = async (): Promise<Animation[]> => {
    const [scene, letter, flap, pocket, face] = parts;
    if (isCalm() || !scene || !letter || !flap || !pocket || !face) return [];
    const running: Animation[] = [];
    const play = (element: Element, frames: Keyframe[], delay: number, duration: number): void => {
      running.push(element.animate(frames, { delay, duration, easing: EASE, fill: 'both' }));
    };
    const [top, , bottom] = Array.from(letter.children);
    play(bottom, [{ transform: 'perspective(900px) rotateX(0)' }, { transform: 'perspective(900px) rotateX(179deg)' }], 0, 520);
    play(bottom.firstElementChild ?? bottom, [{ opacity: 1 }, { opacity: 0 }], 60, 90);
    play(top, [{ transform: 'perspective(900px) rotateX(0)' }, { transform: 'perspective(900px) rotateX(-179deg)' }], 220, 520);
    for (const child of Array.from(top.children)) play(child, [{ opacity: 1 }, { opacity: 0 }], 300, 80);
    const down = scene.getBoundingClientRect().bottom - letter.children[1].getBoundingClientRect().bottom;
    play(letter, [{ transform: 'none', zIndex: 4 }, { transform: 'translateY(-14px) scale(0.92)', zIndex: 2, offset: 0.3 }, { transform: `translateY(${Math.round(down - 22)}px) scale(0.92)`, zIndex: 2 }], 640, 520);
    play(flap, [{ transform: 'perspective(900px) rotateX(180deg)', zIndex: 0 }, { transform: 'perspective(900px) rotateX(90deg)', zIndex: 4, offset: 0.4 }, { transform: 'perspective(900px) rotateX(0)', zIndex: 4 }], 1040, 420);
    play(face, [{ transform: 'perspective(1200px) rotateY(-90deg)', visibility: 'visible' }, { transform: 'perspective(1200px) rotateY(0)', visibility: 'visible' }], 1480, 420);
    await Promise.all(running.map((animation) => animation.finished));
    return running;
  };

  const share = async (): Promise<string> => {
    const signature = from.value.trim();
    const message = [text.textContent ?? '', signature && `${words.love} ${signature}`].filter(Boolean).join('\n\n');
    if (canShare) {
      try {
        await navigator.share({ text: message });
        return '';
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return words.notYet;
      }
    }
    try {
      await navigator.clipboard.writeText(message);
      return words.copied;
    } catch {
      return words.failed;
    }
  };

  const loadDays = (): void => { void loadYear().then((loaded) => { year = loaded; }).catch(() => undefined); };
  loadDays();
  to.addEventListener('focus', () => { to.select(); void fillNameList().catch(() => undefined); });
  to.addEventListener('input', write);
  section.querySelector('[data-letter-next]')?.addEventListener('click', () => { turn += 1; write(); });
  send.addEventListener('click', () => {
    if (send.disabled) return;
    send.disabled = true;
    void (async () => {
      // First of all: an iPhone allows sharing and copying only at the tap itself.
      const answer = await share();
      note.textContent = answer;
      window.setTimeout(() => { note.textContent = ''; }, NOTE_MS);
      if (answer === words.notYet || answer === words.failed) {
        send.disabled = false;
        return;
      }
      const box = parts[0]?.getBoundingClientRect();
      if (box && (box.bottom > window.innerHeight || box.top < 0)) {
        parts[0]?.scrollIntoView({ block: 'end', behavior: isCalm() ? 'auto' : 'smooth' });
        await new Promise((resolve) => window.setTimeout(resolve, SCROLL_MS));
      }
      const animations = await fold();
      await new Promise((resolve) => window.setTimeout(resolve, animations.length ? 900 : 0));
      animations.forEach((animation) => animation.reverse());
      await Promise.all(animations.map((animation) => animation.finished));
      animations.forEach((animation) => animation.cancel());
      send.disabled = false;
    })();
  });

  return (name) => {
    to.value = name;
    turn = 0;
    write();
  };
}
