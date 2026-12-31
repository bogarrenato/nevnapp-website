/** Name search → the calendar spins to the day → the sheet becomes a card. */
import { Pad, dayFrom, dayKey, isCalm, loadYear, monthName, type CalendarDay, type Lang, type Year } from './pad';

const CARD_WIDTH = 1080;
const CARD_HEIGHT = 1350;
const QUICK_SHEETS = 3;
const NOTE_MS = 2600;
/** More days than this are counted, not listed; the name's page has them all. */
const LISTED_DAYS = 4;

interface MonthDay { month: number; day: number }
/** `main` days are equal: the calendar does not say which one a person keeps. */
interface FoundName { name: string; main: MonthDay[]; other: MonthDay[] }
interface CardText { name: string; date: string; when: string; meaning: string }

const fold = (value: string): string => value.trim().toLocaleLowerCase('hu').normalize('NFD').replace(/\p{M}/gu, '');

/** Exact spelling first (Ádám is not Adam), then the forgiving, accent-less one. */
export function findName(year: Year, typed: string): FoundName | undefined {
  const wanted = typed.trim().toLocaleLowerCase('hu');
  if (!wanted) return undefined;
  const matches = (isSame: (name: string) => boolean): FoundName | undefined => {
    const main: MonthDay[] = [];
    const other: MonthDay[] = [];
    let found = '';
    for (const [key, [primary, secondary]] of Object.entries(year)) {
      const [month, day] = key.split('-').map(Number);
      const isHere = (name: string): boolean => (found ? name === found : isSame(name));
      const first = primary.find(isHere);
      const second = first ? undefined : secondary.find(isHere);
      found ||= first ?? second ?? '';
      if (first) main.push({ month, day });
      if (second) other.push({ month, day });
    }
    if (!found) return undefined;
    return main.length ? { name: found, main, other } : { name: found, main: other, other: [] };
  };
  return matches((name) => name.toLocaleLowerCase('hu') === wanted) ?? matches((name) => fold(name) === fold(typed));
}

let meanings: Promise<Record<string, string>> | undefined;
function loadMeanings(): Promise<Record<string, string>> {
  meanings ??= fetch('/data/jelentesek.json').then((response) => {
    if (!response.ok) throw new Error(`jelentesek.json ${response.status}`);
    return response.json();
  });
  return meanings;
}

export const dateText = (lang: Lang, { month, day }: { month: number; day: number }): string =>
  lang === 'hu' ? `${monthName(lang, month)}\u00a0${day}.` : `${day}\u00a0${monthName(lang, month)}`;

export const datesText = (lang: Lang, dates: MonthDay[]): string =>
  new Intl.ListFormat(lang, { type: 'conjunction' }).format(dates.map((date) => dateText(lang, date)));

/** The next time this day comes round, counted from today. */
function nextTime(today: string, { month, day }: { month: number; day: number }): CalendarDay {
  for (let ahead = 0; ahead < 366 * 4; ahead++) {
    const candidate = dayFrom(today, ahead);
    if (candidate.month === month && candidate.day === day) return candidate;
  }
  return { month, day };
}

async function spin(pad: Pad, target: CalendarDay, today: string): Promise<void> {
  if (isCalm()) { pad.show(target); return; }
  const start = pad.current.ahead;
  const end = target.ahead;
  if (start !== undefined && end !== undefined && end > start + QUICK_SHEETS) {
    for (let i = 1; i <= QUICK_SHEETS; i++) await pad.rip(dayFrom(today, start + Math.round(((end - start) * i) / (QUICK_SHEETS + 1))), 0.14);
  }
  if (dayKey(pad.current.month, pad.current.day) !== dayKey(target.month, target.day) || pad.current.ahead !== end) await pad.rip(target, 0.16);
  await new Promise((resolve) => window.setTimeout(resolve, 420));
}

function wrap(context: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/ +/)) {
    const longer = line ? `${line} ${word}` : word;
    if (line && context.measureText(longer).width > width) { lines.push(line); line = word; } else line = longer;
  }
  return line ? [...lines, line] : lines;
}

/** Draws the card for saving and sharing. The paper is the same photograph as on the page. */
async function drawCard(text: CardText, grainUrl: string): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('2D canvas is not available');
  const grain = new Image();
  grain.src = grainUrl;
  await grain.decode();
  const paper = context.createPattern(grain, 'repeat');
  context.fillStyle = paper ?? '#faf6ee';
  context.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  const light = context.createLinearGradient(0, 0, CARD_WIDTH, CARD_HEIGHT);
  light.addColorStop(0, 'rgba(255,252,245,0.7)');
  light.addColorStop(1, 'rgba(120,96,70,0.16)');
  context.fillStyle = light;
  context.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  const body = '"Hanken Grotesk Variable", sans-serif';
  context.fillStyle = '#17111a';
  context.textAlign = 'center';
  const middle = CARD_WIDTH / 2;
  const fit = (value: string, size: number): number => {
    context.font = `400 ${size}px Gloock, serif`;
    return Math.min(size, (size * (CARD_WIDTH - 160)) / context.measureText(value).width);
  };
  context.font = `600 46px ${body}`;
  const dateLines = wrap(context, text.date, CARD_WIDTH - 200);
  dateLines.forEach((line, i) => context.fillText(line, middle, 220 - (dateLines.length - 1 - i) * 56));
  const size = fit(text.name, 250);
  context.font = `400 ${size}px Gloock, serif`;
  context.fillText(text.name, middle, 480);
  context.font = `600 42px ${body}`;
  const whenLines = wrap(context, text.when, CARD_WIDTH - 200);
  whenLines.forEach((line, i) => context.fillText(line, middle, 575 + i * 56));
  context.font = `400 44px ${body}`;
  wrap(context, text.meaning, CARD_WIDTH - 240).slice(0, 8).forEach((line, i) => context.fillText(line, middle, 674 + whenLines.length * 56 + i * 62));
  context.fillStyle = '#5240e0';
  context.font = `600 38px ${body}`;
  context.fillText('nevnap.app', middle, CARD_HEIGHT - 90);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Image could not be made'))), 'image/png'));
}

interface SearchPlace { form: HTMLFormElement; pad?: Pad; today?: string }

export function startNameCard(lang: Lang, places: SearchPlace[], greet: (name: string) => void): void {
  const card = document.querySelector<HTMLDialogElement>('[data-name-card]');
  const sheet = card?.querySelector<HTMLElement>('[data-card-sheet]');
  if (!card || !sheet) return;
  const hu = lang === 'hu';
  const part = (name: string): HTMLElement | null => card.querySelector<HTMLElement>(`[data-card-${name}]`);
  const write = (name: string, value: string): void => { const element = part(name); if (element) element.textContent = value; };
  let text: CardText = { name: '', date: '', when: '', meaning: '' };

  const note = (message: string): void => {
    write('note', message);
    window.setTimeout(() => write('note', ''), NOTE_MS);
  };
  const image = (): Promise<Blob> => drawCard(text, getComputedStyle(sheet).getPropertyValue('--grain-url').trim().replace(/^url\(["']?|["']?\)$/g, ''));
  const fileName = (): string => `${fold(text.name)}-nevnap.png`;
  const pageUrl = (): string => `https://nevnap.app/name/${encodeURIComponent(text.name)}`;

  const open = (from?: DOMRect): void => {
    card.showModal();
    part('name')?.focus({ preventScroll: true });
    if (!from || isCalm()) return;
    const to = sheet.getBoundingClientRect();
    const scale = from.width / to.width;
    sheet.animate(
      [
        { transform: `translate(${from.left + from.width / 2 - to.left - to.width / 2}px, ${from.top + from.height / 2 - to.top - to.height / 2}px) scale(${scale})` },
        { transform: `translate(0, -3%) rotate(-2.5deg) scale(1.02)`, offset: 0.6 },
        { transform: 'none' },
      ],
      { duration: 700, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
    );
  };

  const search = async ({ form, pad, today }: SearchPlace): Promise<void> => {
    const input = form.querySelector('input');
    const message = form.querySelector<HTMLElement>('[data-note]');
    if (!input) return;
    const [year, known] = await Promise.all([loadYear(), loadMeanings()]);
    const found = findName(year, input.value);
    if (message) message.textContent = '';
    if (!found) {
      if (!message) return;
      const all = document.createElement('a');
      all.href = '/names';
      all.textContent = hu ? 'Itt az összes név.' : 'See all names.';
      message.append(input.value.trim() ? (hu ? 'Ezt a nevet nem találom a naptárban. ' : 'This name is not in the calendar. ') : (hu ? 'Írj be egy nevet. ' : 'Type a name. '), all);
      return;
    }
    const { main, other } = found;
    const label = hu ? 'névnapja' : 'name day';
    const also = other.length > LISTED_DAYS ? ` ${other.length} ${hu ? 'napon' : 'more days'}` : `: ${datesText(lang, other)}`;
    text = {
      name: found.name,
      date: datesText(lang, main),
      when: other.length ? `${label}${hu ? ', és még' : ', and also'}${also}` : label,
      meaning: known[found.name] ?? (hu ? 'Ennek a névnek a jelentését még nem írtuk meg.' : 'We have no meaning for this name yet.'),
    };
    write('date', text.date);
    write('name', text.name);
    write('when', text.when);
    write('meaning', text.meaning);
    sheet.style.setProperty('--letters', String(Math.max(5, text.name.length)));
    const page = part('page');
    if (page) page.setAttribute('href', `/name/${encodeURIComponent(text.name)}`);
    input.blur();
    if (pad && today) {
      const box = pad.root.getBoundingClientRect();
      if (box.top < 0 || box.top > window.innerHeight * 0.4) {
        pad.root.scrollIntoView({ block: 'center', behavior: isCalm() ? 'auto' : 'smooth' });
        await new Promise((resolve) => window.setTimeout(resolve, isCalm() ? 0 : 500));
      }
      const [soonest] = main.map((date) => nextTime(today, date)).sort((a, b) => (a.ahead ?? 0) - (b.ahead ?? 0));
      await spin(pad, pad.current.ahead === undefined ? { month: soonest.month, day: soonest.day } : soonest, today);
    }
    open(pad?.root.getBoundingClientRect());
  };

  for (const place of places) {
    place.form.addEventListener('submit', (event) => {
      event.preventDefault();
      place.form.toggleAttribute('data-busy', true);
      search(place)
        .catch(() => { window.location.href = '/names'; })
        .finally(() => place.form.removeAttribute('data-busy'));
    });
    // The list of names is only needed by those who start typing.
    place.form.querySelector('input')?.addEventListener('focus', () => { void fillNameList(); void loadMeanings().catch(() => undefined); }, { once: true });
  }

  part('close')?.addEventListener('click', () => card.close());
  card.addEventListener('click', (event) => { if (event.target === card) card.close(); });
  part('greet')?.addEventListener('click', () => { card.close(); greet(text.name); });
  part('save')?.addEventListener('click', () => {
    image().then((blob) => {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = fileName();
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), NOTE_MS);
      note(hu ? 'A kép a letöltések között van.' : 'The image is in your downloads.');
    }).catch(() => note(hu ? 'A képet nem sikerült elkészíteni.' : 'The image could not be made.'));
  });
  part('share')?.addEventListener('click', () => {
    image().then(async (blob) => {
      const file = new File([blob], fileName(), { type: 'image/png' });
      const words = `${text.name}: ${text.date}`;
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], text: `${words} ${pageUrl()}` });
      else if (navigator.share) await navigator.share({ title: words, url: pageUrl() });
      else {
        await navigator.clipboard.writeText(pageUrl());
        note(hu ? 'A név linkjét kimásoltam.' : 'The link is copied.');
      }
    }).catch((error: unknown) => {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      note(hu ? 'A megosztás nem sikerült.' : 'Sharing did not work.');
    });
  });
}

export async function fillNameList(): Promise<void> {
  if (document.getElementById('nevek')) return;
  const list = document.createElement('datalist');
  list.id = 'nevek';
  document.body.append(list);
  const names = new Set(Object.values(await loadYear()).flat(2));
  list.append(...[...names].sort((a, b) => a.localeCompare(b, 'hu')).map((name) => {
    const option = document.createElement('option');
    option.value = name;
    return option;
  }));
}
