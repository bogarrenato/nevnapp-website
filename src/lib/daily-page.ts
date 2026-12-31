import { strings, interpolate } from '../i18n/strings';
import { UPCOMING_DAYS_COUNT } from './constants';
import { ui } from '../i18n/ui';
import { addCalendarDays, getBudapestCalendarDate, HUNGARIAN_CALENDAR, type CalendarDate } from './names';
import { entryOn, namesIn, type NameCalendar } from './calendar';
import { dateText, monthName, shortMonth, weekdayName } from './dates';
import { isForToday, pickGreetings } from './greetings';
import { isClassic, nameHref, NAME_LOCALES, pathOf, timeZoneOf, type Lang, type Place } from './places';
import { buildFaqSchema, buildWebPageSchema, SEO_IDS } from './seo';
import { aheadText, fill, joinNames, separatorBefore } from './words';

const GREETINGS_TRIED = 14;

/** Lets the sheet's type size follow the longest name and the number of names. */
export function sheetStyle(names: string[]): string {
  const longest = Math.max(4, ...names.map((name) => name.length));
  return `--letters:${longest};--names:${Math.max(1, names.length)}`;
}

export const escapeHtml = (value: string): string =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

/** Today's sentence on the sheet, each name linking to its own page. */
export function sheetTitleHtml(place: Place, names: string[]): string {
  const t = ui[place.lang];
  if (!names.length) return escapeHtml(isClassic(place) ? strings[place.lang === 'en' ? 'en' : 'hu'].hero.titleEmpty : t.nobodyToday);
  const links = names.map((name, i) => {
    const { text, isHidden } = separatorBefore(i, names.length, escapeHtml(t.and), isClassic(place));
    return `${isHidden ? `<span class="sr-only">${text}</span>` : text}<a class="hero-name" href="${nameHref(place, name)}">${escapeHtml(name)}</a>`;
  });
  return fill(t.sheet.today, { names: links.join('') });
}
export const nameChipsHtml = (place: Place, names: string[]): string =>
  names.map((name) => `<li><a href="${nameHref(place, name)}" class="nx-chip">${escapeHtml(name)}</a></li>`).join('');

interface PageWords { pageTitle: string; pageDescription: string; todayAnswer: string; faqEntries: Array<{ q: string; a: string }>; dateLabel: string }

/** The pages search engines have known since the beginning keep their own wording. */
function classicWords(lang: 'hu' | 'en', today: CalendarDate, names: string[], nameCount: number): PageWords {
  const t = strings[lang];
  const month = t.months[today.month - 1];
  if (lang === 'hu') {
    const date = `${month.toLocaleLowerCase('hu')} ${today.day}`;
    const todayAnswer = names.length
      ? `Ma, ${date}-án ${names.join(' és ')} névnapja van a magyar névnap-naptár szerint.`
      : `Ma, ${date}-án nincs kiemelt névnap az adatbázisban.`;
    return {
      pageTitle: names.length ? `Mai névnap: ${names.join(' és ')} — ${month} ${today.day}. | ${t.brand}` : `Mai névnap — ${month} ${today.day}. | ${t.brand}`,
      pageDescription: names.length
        ? `Ma ${names.join(' és ')} névnapja van. Jelentés, eredet, köszöntők és napi névnap értesítések a NévnapTárX modern névnap-naptár appal.`
        : t.description,
      todayAnswer,
      faqEntries: [
        { q: 'Kinek van ma névnapja?', a: todayAnswer },
        { q: 'Hány magyar név szerepel a NévnapTárX adatbázisában?', a: `A NévnapTárX adatbázisa ${nameCount} magyar keresztnevet tartalmaz névnapokkal és sok esetben névjelentéssel.` },
        { q: 'Hol található a teljes magyar névnap-naptár?', a: 'A teljes, napokra bontott magyar névnap-naptár a /calendar oldalon érhető el, a név szerinti kereséshez pedig a /names oldal használható.' },
      ],
      dateLabel: `${date}.`,
    };
  }
  const todayAnswer = names.length
    ? `Today in Hungary, ${names.join(' and ')} celebrate their nameday.`
    : 'Today has no highlighted nameday in the NévnapTárX database.';
  return {
    pageTitle: names.length ? `Today's Hungarian nameday: ${names.join(' & ')} | ${t.brand}` : `Hungarian nameday today | ${t.brand}`,
    pageDescription: t.description,
    todayAnswer,
    faqEntries: [
      { q: "Who celebrates today's Hungarian nameday?", a: todayAnswer },
      { q: 'How many Hungarian names are in NévnapTárX?', a: `The NévnapTárX database includes ${nameCount} Hungarian first names with nameday dates and many name meanings.` },
      { q: 'What is a Hungarian nameday?', a: 'A Hungarian nameday is a calendar tradition where given names are associated with specific days of the year and celebrated socially, often similarly to a small birthday greeting.' },
    ],
    dateLabel: `${month} ${today.day}`,
  };
}

function wordsOf({ lang, country }: Place, today: CalendarDate, names: string[], nameCount: number): PageWords {
  const t = ui[lang];
  const values = { names: joinNames(names, t.and), date: dateText(lang, today), n: nameCount, country: t.countries[country] };
  const todayAnswer = fill(names.length ? t.faq.a1 : t.faq.none, values);
  return {
    pageTitle: `${fill(names.length ? t.meta.title : t.meta.titleNone, values)} | ${strings.hu.brand}`,
    pageDescription: `${todayAnswer} ${t.meta.description}`,
    todayAnswer,
    faqEntries: [{ q: t.faq.q1, a: todayAnswer }, { q: t.faq.q2, a: fill(t.faq.a2, values) }, { q: t.faq.q3, a: t.faq.a3 }],
    dateLabel: values.date,
  };
}

/** Shared by the static fallback and the request-time Cloudflare renderer. */
export function getDailyPage(lang: Lang, now = new Date(), calendar: NameCalendar = HUNGARIAN_CALENDAR) {
  const { country, year } = calendar;
  const place = { lang, country };
  const t = ui[lang];
  const today = getBudapestCalendarDate(now, timeZoneOf(country));
  const { primary: primaryNames, secondary: secondaryNames } = entryOn(year, today);
  const allNames = namesIn(year, NAME_LOCALES[country]);
  const daysInCurrentYear = new Date(Date.UTC(today.year, 1, 29)).getUTCMonth() === 1 ? 366 : 365;
  const words = isClassic(place)
    ? classicWords(lang === 'en' ? 'en' : 'hu', today, primaryNames, allNames.length)
    : wordsOf(place, today, primaryNames, allNames.length);

  const upcoming = Array.from({ length: UPCOMING_DAYS_COUNT }, (_, i) => {
    const date = addCalendarDays(today, i + 1);
    const { primary } = entryOn(year, date);
    const when = aheadText(t.week, i + 1);
    const names = primary.join(', ') || t.nobody;
    const monthText = isClassic(place) ? strings[lang === 'en' ? 'en' : 'hu'].monthsShort[date.month - 1] : shortMonth(lang, date.month);
    return {
      date, primary, daysAhead: i + 1, when, names,
      month: monthText,
      href: primary[0] ? nameHref(place, primary[0]) : pathOf(place, `/day/${date.iso.slice(5)}`),
      label: `${when}, ${isClassic(place) ? `${monthText} ${date.day}.` : dateText(lang, date)} — ${names}`,
    };
  });

  // The greeting on the letter, ready to send to whoever celebrates today. On a
  // day without names it is for the next person, and says when.
  const celebrated = primaryNames[0] ?? secondaryNames[0];
  const next = upcoming.find(({ primary }) => primary.length);
  const letterName = celebrated ?? next?.primary[0] ?? '';
  const greetings = pickGreetings(letterName, t.greetings, celebrated ? 1 : GREETINGS_TRIED);
  const letterText = (celebrated ? greetings[0] : greetings.find(({ text }) => !isForToday(text, t.onlyToday)))?.text ?? '';
  const nextDate = next ? dateText(lang, next.date) : '';

  // Copy that changes every day. Built here so the static shell and the edge
  // renderer (functions/_middleware.js) can never drift apart.
  const hero = {
    kicker: interpolate(t.hero.kicker, { date: words.dateLabel }),
    phoneDate: celebrated ? `${t.letter.today} · ${words.dateLabel}` : nextDate,
    phoneName: celebrated ? primaryNames.join(', ') || celebrated : letterName,
    phoneNotif: primaryNames.length
      ? fill(t.letter.notif, { names: joinNames(primaryNames, t.and) })
      : fill(t.letter.other, { name: letterName, date: celebrated ? words.dateLabel : nextDate }),
    tileDay: String(today.day),
    // The printed calendar sheet (Calendar.astro).
    sheetMonth: monthName(lang, today.month),
    sheetWeekday: weekdayName(lang, new Date(Date.UTC(today.year, today.month - 1, today.day)).getUTCDay()),
    sheetStyle: sheetStyle(primaryNames),
    titleHtml: sheetTitleHtml(place, primaryNames),
    letterName,
    letterText,
  };
  const webPageSchema = buildWebPageSchema({
    path: isClassic(place) && lang === 'en' ? '/en' : pathOf(place, '/'), name: words.pageTitle,
    description: words.pageDescription, lang,
    about: country === 'hu' ? [{ '@id': SEO_IDS.namedayDataset }, { '@id': SEO_IDS.app }] : [{ '@id': SEO_IDS.app }],
  });
  return {
    ...words, place, today, primaryNames, secondaryNames, allNames, daysInCurrentYear, webPageSchema, hero, upcoming,
    faqSchema: buildFaqSchema(words.faqEntries),
  };
}
export type DailyPage = ReturnType<typeof getDailyPage>;
