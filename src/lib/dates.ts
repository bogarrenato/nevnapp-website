/** Months, weekdays and dates in every language of the site, on the server and in the browser. */
import { LOCALES, type Lang } from './places';

export interface MonthDay { month: number; day: number }

const made = new Map<string, Intl.DateTimeFormat>();
function format(lang: Lang, options: Intl.DateTimeFormatOptions, date: Date): string {
  const key = `${lang}${JSON.stringify(options)}`;
  const known = made.get(key) ?? new Intl.DateTimeFormat(LOCALES[lang], { ...options, timeZone: 'UTC' });
  made.set(key, known);
  return known.format(date);
}
/** 2028 is a leap year, so 29 February has a date too. */
const dateOf = (month: number, day = 1): Date => new Date(Date.UTC(2028, month - 1, day));

/** Intl only knows the "of December" form of the Greek months. */
const GREEK_MONTHS = ['Ιανουάριος', 'Φεβρουάριος', 'Μάρτιος', 'Απρίλιος', 'Μάιος', 'Ιούνιος', 'Ιούλιος', 'Αύγουστος', 'Σεπτέμβριος', 'Οκτώβριος', 'Νοέμβριος', 'Δεκέμβριος'];
export const monthName = (lang: Lang, month: number): string =>
  (lang === 'el' ? GREEK_MONTHS[month - 1] : format(lang, { month: 'long' }, dateOf(month)));
export const shortMonth = (lang: Lang, month: number): string => format(lang, { month: 'short' }, dateOf(month));
/** 0 is Sunday; 2 January 2028 was one. */
export const weekdayName = (lang: Lang, weekday: number): string => format(lang, { weekday: 'long' }, dateOf(1, 2 + weekday));
/** "június 24.", "24. června", "24 June", never broken in two lines. */
export const dateText = (lang: Lang, { month, day }: MonthDay): string =>
  format(lang, { month: 'long', day: 'numeric' }, dateOf(month, day)).replaceAll(' ', '\u00a0');
export const datesText = (lang: Lang, dates: MonthDay[]): string =>
  new Intl.ListFormat(LOCALES[lang], { type: 'conjunction' }).format(dates.map((date) => dateText(lang, date)));
export const dayKey = (month: number, day: number): string => `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
