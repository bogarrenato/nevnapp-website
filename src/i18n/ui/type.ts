/**
 * Every text of the page in one language. {names}, {name}, {n}, {date},
 * {country}, {year} and {letters} are filled in when the page is drawn.
 * "few" is the plural after 2, 3 and 4 in Czech and Slovak.
 */
import type { GreetingTemplate } from '../../lib/greetings';

type Stop = readonly [title: string, text: string];

export interface Ui {
  skip: string;
  nav: { main: string; mobile: string; today: string; names: string; calendar: string; support: string; supportOn: string; open: string; close: string; look: string };
  pick: { open: string; language: string; names: string };
  theme: string;
  download: { short: string; free: string; options: string; close: string; ipad: string; links: string; app: string; apple: string; google: string; line: string; heading: string; text: string };
  /** Between two names. */
  and: string;
  sheet: { today: string; tomorrow: string; few: string; later: string; plain: string };
  /** On a day without names: next to other days, and as today's sentence. */
  nobody: string;
  nobodyToday: string;
  hero: { kicker: string; lead: string; then: string; tear: string; back: string; sound: string; next: string; also: string };
  search: { before: string; after: string; go: string; missing: string; empty: string; all: string };
  week: { heading: string; full: string; tomorrow: string; few: string; later: string };
  year: { heading: string; hint: string; askTitle: string; askText: string; stops: readonly [Stop, Stop, Stop, Stop, Stop, Stop, Stop] };
  letter: { heading: string; today: string; notif: string; other: string; write: string; to: string; send: string; copy: string; another: string; love: string; yourName: string; signature: string; friend: string; notYet: string; copied: string; failed: string };
  card: { save: string; share: string; greet: string; page: string; close: string; label: string; alsoDates: string; alsoCount: string; noMeaning: string; saved: string; saveFailed: string; linkCopied: string; shareFailed: string };
  ending: { heading: string; text: string; screen: string };
  meta: { title: string; titleNone: string; description: string };
  faq: { heading: string; q1: string; a1: string; none: string; q2: string; a2: string; q3: string; a3: string; date: string };
  about: { heading: string; p1: string; p2: string };
  namesPage: { title: string; heading: string; text: string; jump: string };
  calendarPage: { title: string; heading: string; text: string; jump: string };
  namePage: { title: string; lead: string; when: string; meaning: string; greetings: string; copy: string; copied: string; unknown: string };
  dayPage: { title: string; main: string; other: string; none: string };
  footer: { tagline: string; product: string; explore: string; social: string; today: string; allNames: string; calendar: string; blog: string; legal: string; about: string; contact: string; privacy: string; cookies: string; terms: string; appTerms: string; appPrivacy: string; cookieSettings: string; rights: string };
  cookie: { title: string; body: string; privacy: string; cookies: string; acceptAll: string; acceptNec: string; customize: string; saveSel: string; catNecHead: string; catNecBody: string; catAnaHead: string; catAnaBody: string };
  countries: Record<import('../../lib/places').Country, string>;
  /** Words of greetings that are only true on the day itself. */
  onlyToday: readonly string[];
  greetings: ReadonlyArray<GreetingTemplate>;
}
