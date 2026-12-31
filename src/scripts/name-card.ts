/** Name search → the calendar spins to the day → the sheet becomes a card. */
import { findName, fold, namesIn } from '../lib/calendar';
import { dayKey, datesText, type MonthDay } from '../lib/dates';
import { NAME_LOCALES, nameHref } from '../lib/places';
import { fill } from '../lib/words';
import { Pad, dayFrom, isCalm, loadYear, type CalendarDay } from './pad';
import { texts } from './texts';

const CARD_WIDTH = 1080;
const CARD_HEIGHT = 1350;
const QUICK_SHEETS = 3;
const NOTE_MS = 2600;
/** More days than this are counted, not listed; the name's page has them all. */
const LISTED_DAYS = 4;

interface CardText { name: string; date: string; when: string; meaning: string }

let meanings: Promise<Record<string, string>> | undefined;
function loadMeanings(): Promise<Record<string, string>> {
  meanings ??= fetch(texts.meaningsFile).then((response) => {
    if (!response.ok) throw new Error(`${texts.meaningsFile} ${response.status}`);
    return response.json();
  });
  return meanings;
}

/** The next time this day comes round, counted from today. */
function nextTime(today: string, { month, day }: MonthDay): CalendarDay {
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

  const body = '"Hanken Grotesk Variable", system-ui, sans-serif';
  context.fillStyle = '#17111a';
  context.textAlign = 'center';
  const middle = CARD_WIDTH / 2;
  const fit = (value: string, size: number): number => {
    context.font = `400 ${size}px Gloock, Georgia, serif`;
    return Math.min(size, (size * (CARD_WIDTH - 160)) / context.measureText(value).width);
  };
  context.font = `600 46px ${body}`;
  const dateLines = wrap(context, text.date, CARD_WIDTH - 200);
  dateLines.forEach((line, i) => context.fillText(line, middle, 220 - (dateLines.length - 1 - i) * 56));
  const size = fit(text.name, 250);
  context.font = `400 ${size}px Gloock, Georgia, serif`;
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

export function startNameCard(places: SearchPlace[], greet: (name: string) => void): void {
  const card = document.querySelector<HTMLDialogElement>('[data-name-card]');
  const sheet = card?.querySelector<HTMLElement>('[data-card-sheet]');
  if (!card || !sheet) return;
  const { lang, card: words } = texts;
  const part = (name: string): HTMLElement | null => card.querySelector<HTMLElement>(`[data-card-${name}]`);
  const write = (name: string, value: string): void => { const element = part(name); if (element) element.textContent = value; };
  let text: CardText = { name: '', date: '', when: '', meaning: '' };

  const note = (message: string): void => {
    write('note', message);
    window.setTimeout(() => write('note', ''), NOTE_MS);
  };
  const image = (): Promise<Blob> => drawCard(text, getComputedStyle(sheet).getPropertyValue('--grain-url').trim().replace(/^url\(["']?|["']?\)$/g, ''));
  const fileName = (): string => `${fold(text.name)}-nevnap.png`;
  const pageUrl = (): string => `https://nevnap.app${nameHref(texts, text.name)}`;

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
      all.href = texts.namesHref;
      all.textContent = texts.search.all;
      message.append(`${input.value.trim() ? texts.search.missing : texts.search.empty} `, all);
      return;
    }
    const { main, other } = found;
    const also = other.length > LISTED_DAYS ? fill(words.alsoCount, { n: other.length }) : fill(words.alsoDates, { dates: datesText(lang, other) });
    text = {
      name: found.name,
      date: datesText(lang, main),
      when: other.length ? also : words.label,
      meaning: known[found.name] ?? words.noMeaning,
    };
    write('date', text.date);
    write('name', text.name);
    write('when', text.when);
    write('meaning', text.meaning);
    sheet.style.setProperty('--letters', String(Math.max(5, text.name.length)));
    const page = part('page');
    if (page) page.setAttribute('href', nameHref(texts, text.name));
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
        .catch(() => { window.location.href = texts.namesHref; })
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
      note(words.saved);
    }).catch(() => note(words.saveFailed));
  });
  part('share')?.addEventListener('click', () => {
    image().then(async (blob) => {
      const file = new File([blob], fileName(), { type: 'image/png' });
      const title = `${text.name}: ${text.date}`;
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], text: `${title} ${pageUrl()}` });
      else if (navigator.share) await navigator.share({ title, url: pageUrl() });
      else {
        await navigator.clipboard.writeText(pageUrl());
        note(words.linkCopied);
      }
    }).catch((error: unknown) => {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      note(words.shareFailed);
    });
  });
}

export async function fillNameList(): Promise<void> {
  if (document.getElementById('nevek')) return;
  const list = document.createElement('datalist');
  list.id = 'nevek';
  document.body.append(list);
  list.append(...namesIn(await loadYear(), NAME_LOCALES[texts.country]).map((name) => {
    const option = document.createElement('option');
    option.value = name;
    return option;
  }));
}
