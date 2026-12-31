/** Looks up names and days in the calendar of one country. */
import type { MonthDay } from './dates';
import { dayKey } from './dates';
import type { Country } from './places';

/** "MM-DD" → [main names, other names]. A feast more than a year away has a full date for a key. */
export type Year = Record<string, [string[], string[]]>;
export interface NameCalendar { country: Country; year: Year }
/** `main` days are equal: the calendar does not say which one a person keeps. */
export interface FoundName { name: string; main: MonthDay[]; other: MonthDay[] }

export const entryOn = (year: Year, { month, day }: MonthDay): { primary: string[]; secondary: string[] } => {
  const [primary, secondary] = year[dayKey(month, day)] ?? [[], []];
  return { primary, secondary };
};

const lower = (value: string): string => value.trim().toLocaleLowerCase('hu');
/** Forgives accents, and the letters that do not come apart into a letter and an accent. */
export const fold = (value: string): string =>
  lower(value).normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ł', 'l').replaceAll('ħ', 'h').replaceAll('ß', 'ss').replaceAll('ς', 'σ');

/** Exact spelling first (Ádám is not Adam), then the forgiving, accent-less one. */
export function findName(year: Year, typed: string): FoundName | undefined {
  const wanted = lower(typed);
  if (!wanted) return undefined;
  const matches = (isSame: (name: string) => boolean): FoundName | undefined => {
    const main: MonthDay[] = [];
    const other: MonthDay[] = [];
    let found = '';
    for (const [key, [primary, secondary]] of Object.entries(year)) {
      const [month, day] = key.slice(-5).split('-').map(Number);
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
  return matches((name) => lower(name) === wanted) ?? matches((name) => fold(name) === fold(typed));
}

export const namesIn = (year: Year, locale: string): string[] => {
  const { compare } = new Intl.Collator(locale);
  return [...new Set(Object.values(year).flat(2))].sort(compare);
};
