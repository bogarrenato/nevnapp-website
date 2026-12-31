/** Build time only: the name days and meanings of every country in the app. */
import { getAllNames, getBudapestCalendarDate, getDisplayMeaning, HUNGARIAN_CALENDAR, addCalendarDays, dateKey, type NameDayEntry } from './names';
import type { NameCalendar, Year } from './calendar';
import { timeZoneOf, type Country } from './places';
import cz from '../data/calendars/cz.json';
import sk from '../data/calendars/sk.json';
import pl from '../data/calendars/pl.json';
import gr from '../data/calendars/gr.json';
import at from '../data/calendars/at.json';
import ch from '../data/calendars/ch.json';
import nl from '../data/calendars/nl.json';
import be from '../data/calendars/be.json';
import mt from '../data/calendars/mt.json';

interface DayNames { primary: string[]; secondary: string[] }
/** `moved` holds the feasts that follow Easter, by full date. It replaces the whole day. */
interface CalendarFile { namedays: NameDayEntry[]; moved: Record<string, DayNames> }

const FILES: Record<Exclude<Country, 'hu'>, CalendarFile> = { cz, sk, pl, gr, at, ch, nl, be, mt };
/** Easter is not a year apart: the next feast can be up to 13 months away. */
const DAYS_SEARCHED = 420;

/** A few days only have further names; the app shows those instead, and so do we. */
const shown = ({ primary, secondary }: DayNames): [string[], string[]] => (primary.length ? [primary, secondary] : [secondary, []]);

/** The coming year from today on. The site is rebuilt every day, so movable feasts stay right. */
export function comingYear({ namedays, moved }: CalendarFile, from: ReturnType<typeof getBudapestCalendarDate>): Year {
  const yearly = new Map(namedays.map((entry) => [dateKey(entry.month, entry.day), shown(entry)]));
  const year = new Map(yearly);
  const seen = new Set<string>();
  const known = new Set<string>();
  const late: Year = {};
  for (let ahead = 0; ahead < DAYS_SEARCHED; ahead++) {
    const date = addCalendarDays(from, ahead);
    const key = dateKey(date.month, date.day);
    const [main, other] = date.iso in moved ? shown(moved[date.iso]) : yearly.get(key) ?? [[], []];
    const isNew = (name: string): boolean => !known.has(name);
    if (!seen.has(key)) year.set(key, [main, other]);
    else if (date.iso in moved && [...main, ...other].some(isNew)) late[date.iso] = [main.filter(isNew), other.filter(isNew)];
    seen.add(key);
    [...main, ...other].forEach((name) => known.add(name));
  }
  return { ...Object.fromEntries(year), ...late };
}

const made = new Map<Country, NameCalendar>([['hu', HUNGARIAN_CALENDAR]]);
export function calendarOf(country: Country): NameCalendar {
  const known = made.get(country);
  if (known) return known;
  if (country === 'hu') return HUNGARIAN_CALENDAR;
  const calendar = { country, year: comingYear(FILES[country], getBudapestCalendarDate(new Date(), timeZoneOf(country))) };
  made.set(country, calendar);
  return calendar;
}

const MEANING_FILES = import.meta.glob<Record<string, string>>('../data/meanings/*.json', { eager: true, import: 'default' });
/** Name → meaning, with the article and the capitals of the Hungarian ones already corrected. */
export function meaningsOf(country: Country): Record<string, string> {
  if (country !== 'hu') return MEANING_FILES[`../data/meanings/${country}.json`];
  return Object.fromEntries(getAllNames().flatMap((name) => {
    const meaning = getDisplayMeaning(name);
    return meaning ? [[name, meaning.replace('(ismeretlen)', 'ismeretlen')]] : [];
  }));
}
