/**
 * Name and day pages of the other calendars. There are far too many of them to
 * build (names × languages), so functions/_middleware.js fills one empty page
 * per language and country when somebody opens an address.
 */
import { ui } from '../i18n/ui';
import { strings } from '../i18n/strings';
import { entryOn, findName, type NameCalendar } from './calendar';
import { escapeHtml, nameChipsHtml, sheetStyle } from './daily-page';
import { datesText, dateText, dayKey, monthName, type MonthDay } from './dates';
import { pickGreetings } from './greetings';
import { nameHref, pathOf, type Place } from './places';
import { seasonOf, type Season } from './seasons';
import { fill, joinNames } from './words';
import { shareOfYearLeft } from './year-share';

const GREETING_COUNT = 8;
const DAY_MS = 86_400_000;

/** `texts` and `html` go into the elements with the same `data-fill`; an empty one hides its `data-part`. */
export interface DetailPage {
  title: string;
  description: string;
  path: string;
  texts: Record<string, string>;
  html: Record<string, string>;
  season: Season;
  printStyle: string;
  thickness: string;
}

const dayChipsHtml = (place: Place, dates: MonthDay[]): string => dates.map(({ month, day }) =>
  `<li><a href="${pathOf(place, `/day/${dayKey(month, day)}`)}" class="nx-chip font-semibold">${dateText(place.lang, { month, day })}</a></li>`).join('');

function sheetOf({ lang }: Place, { month, day }: MonthDay, names: string[]): Pick<DetailPage, 'season' | 'printStyle' | 'thickness'> & { texts: Record<string, string> } {
  return {
    season: seasonOf(month), printStyle: sheetStyle(names), thickness: `--left:${shareOfYearLeft(month, day).toFixed(3)}`,
    texts: { 'sheet-month': monthName(lang, month), 'sheet-day': String(day) },
  };
}

export function getNamePage(place: Place, { year }: NameCalendar, meanings: Record<string, string>, typed: string): DetailPage | undefined {
  const found = findName(year, typed);
  if (!found) return undefined;
  const { name, main, other } = found;
  const { lang } = place;
  const t = ui[lang];
  const dates = [...main, ...other];
  const sheet = sheetOf(place, main[0], [name]);
  const meaning = meanings[name] ?? t.card.noMeaning;
  const when = fill(t.letter.other, { name, date: datesText(lang, dates) });
  const greetings = pickGreetings(name, t.greetings, GREETING_COUNT).map(({ text }) => `<li class="nx-card p-5 flex items-start justify-between gap-3"><p class="text-base md:text-lg leading-relaxed whitespace-pre-line text-nx-ink">${escapeHtml(text)}</p><button type="button" class="copy-btn paper-link shrink-0" data-copy>${escapeHtml(t.namePage.copy)}</button></li>`);
  return {
    ...sheet,
    title: `${fill(t.namePage.title, { name, dates: datesText(lang, dates) })} | ${strings.hu.brand}`,
    description: `${when}. ${meaning}`,
    path: nameHref(place, name),
    texts: { ...sheet.texts, name, meaning, answer: `${when}.`, when: fill(t.namePage.when, { name }) },
    html: { 'sheet-title': sheetNamesHtml(place, [name]), dates: dayChipsHtml(place, dates), greetings: greetings.join('') },
  };
}

export function getDayPage(place: Place, { year }: NameCalendar, key: string): DetailPage | undefined {
  // 2028 has a 29 February.
  const time = Date.parse(`2028-${key}T00:00:00Z`);
  if (!/^\d\d-\d\d$/.test(key) || Number.isNaN(time) || new Date(time).toISOString().slice(5, 10) !== key) return undefined;
  const { lang } = place;
  const t = ui[lang];
  const [before, date, after] = [-1, 0, 1].map((step): MonthDay => {
    const moved = new Date(time + step * DAY_MS);
    return { month: moved.getUTCMonth() + 1, day: moved.getUTCDate() };
  });
  const { primary, secondary } = entryOn(year, date);
  const names = joinNames(primary, t.and) || t.dayPage.none;
  const sheet = sheetOf(place, date, primary);
  return {
    ...sheet,
    title: `${fill(t.dayPage.title, { date: dateText(lang, date), names: names.replace(/\.$/, '') })} | ${strings.hu.brand}`,
    description: `${dateText(lang, date)}: ${names}`,
    path: pathOf(place, `/day/${key}`),
    texts: { ...sheet.texts, date: dateText(lang, date), names },
    html: {
      'sheet-title': sheetNamesHtml(place, primary), main: nameChipsHtml(place, primary), other: nameChipsHtml(place, secondary),
      neighbours: dayChipsHtml(place, [before, after]),
    },
  };
}

function sheetNamesHtml({ lang }: Place, names: string[]): string {
  const t = ui[lang];
  if (!names.length) return escapeHtml(t.nobody);
  return fill(t.sheet.plain, { names: names.map((name) => `<span class="hero-name">${escapeHtml(name)}</span>`).join('') });
}
