import { strings, interpolate, type Lang } from '../i18n/strings';
import { getAllNames, getBudapestCalendarDate, getTodayEntry, getUpcoming } from './names';
import { getGreetings } from './greetings';
import { buildFaqSchema, buildWebPageSchema, SEO_IDS } from './seo';

/** Lets the sheet's type size follow the longest name and the number of names. */
export function sheetStyle(names: string[]): string {
  const longest = Math.max(4, ...names.map((name) => name.length));
  return `--letters:${longest};--names:${Math.max(1, names.length)}`;
}

/** Shared by the static fallback and the request-time Cloudflare renderer. */
export function getDailyPage(lang: Lang, now = new Date()) {
  const t = strings[lang];
  const today = getBudapestCalendarDate(now);
  const entry = getTodayEntry(now);
  const primaryNames = entry?.primary ?? [];
  const secondaryNames = entry?.secondary ?? [];
  const allNames = getAllNames();
  const daysInCurrentYear = new Date(Date.UTC(today.year, 1, 29)).getUTCMonth() === 1 ? 366 : 365;
  const pageTitle = lang === 'hu'
    ? (primaryNames.length
      ? `Mai névnap: ${primaryNames.join(' és ')} — ${t.months[today.month - 1]} ${today.day}. | ${t.brand}`
      : `Mai névnap — ${t.months[today.month - 1]} ${today.day}. | ${t.brand}`)
    : (primaryNames.length
      ? `Today's Hungarian nameday: ${primaryNames.join(' & ')} | ${t.brand}`
      : `Hungarian nameday today | ${t.brand}`);
  const pageDescription = lang === 'hu' && primaryNames.length
    ? `Ma ${primaryNames.join(' és ')} névnapja van. Jelentés, eredet, köszöntők és napi névnap értesítések a NévnapTárX modern névnap-naptár appal.`
    : t.description;
  const todayAnswer = lang === 'hu'
    ? (primaryNames.length
      ? `Ma, ${t.months[today.month - 1].toLocaleLowerCase('hu')} ${today.day}-án ${primaryNames.join(' és ')} névnapja van a magyar névnap-naptár szerint.`
      : `Ma, ${t.months[today.month - 1].toLocaleLowerCase('hu')} ${today.day}-án nincs kiemelt névnap az adatbázisban.`)
    : (primaryNames.length
      ? `Today in Hungary, ${primaryNames.join(' and ')} celebrate their nameday.`
      : 'Today has no highlighted nameday in the NévnapTárX database.');
  const faqEntries = lang === 'hu' ? [
    { q: 'Kinek van ma névnapja?', a: todayAnswer },
    { q: 'Hány magyar név szerepel a NévnapTárX adatbázisában?', a: `A NévnapTárX adatbázisa ${allNames.length} magyar keresztnevet tartalmaz névnapokkal és sok esetben névjelentéssel.` },
    { q: 'Hol található a teljes magyar névnap-naptár?', a: 'A teljes, napokra bontott magyar névnap-naptár a /calendar oldalon érhető el, a név szerinti kereséshez pedig a /names oldal használható.' },
  ] : [
    { q: "Who celebrates today's Hungarian nameday?", a: todayAnswer },
    { q: 'How many Hungarian names are in NévnapTárX?', a: `The NévnapTárX database includes ${allNames.length} Hungarian first names with nameday dates and many name meanings.` },
    { q: 'What is a Hungarian nameday?', a: 'A Hungarian nameday is a calendar tradition where given names are associated with specific days of the year and celebrated socially, often similarly to a small birthday greeting.' },
  ];
  // Hero copy that changes every day. Built here so the static shell (Hero.astro)
  // and the edge renderer (functions/_middleware.js) can never drift apart.
  const monthName = t.months[today.month - 1];
  const dateLabel = lang === 'hu'
    ? `${monthName.toLocaleLowerCase('hu')} ${today.day}.`
    : `${monthName} ${today.day}`;
  const hu = lang === 'hu';
  const joinedNames = primaryNames.join(lang === 'hu' ? ' és ' : ' & ');
  const hero = {
    kicker: interpolate(t.hero.kicker, { date: dateLabel }),
    phoneDate: `${t.hero.phone.today} · ${dateLabel}`,
    phoneName: primaryNames.length ? primaryNames.join(', ') : t.hero.titleEmpty,
    phoneNotif: primaryNames.length
      ? interpolate(t.hero.phone.notif, { name: joinedNames })
      : t.today.noNameday,
    tileMonth: t.monthsShort[today.month - 1].replace('.', '').toLocaleUpperCase(lang === 'hu' ? 'hu' : 'en'),
    tileDay: String(today.day),
    // The printed calendar sheet (Calendar.astro).
    sheetMonth: hu ? monthName.toLocaleLowerCase('hu') : monthName,
    sheetWeekday: new Intl.DateTimeFormat(t.htmlLang, { weekday: 'long', timeZone: 'UTC' })
      .format(new Date(Date.UTC(today.year, today.month - 1, today.day))),
    sheetStyle: sheetStyle(primaryNames),
    // The greeting on the letter, ready to send to whoever celebrates today.
    letterName: primaryNames[0] ?? secondaryNames[0] ?? '',
    letterText: getGreetings(primaryNames[0] ?? secondaryNames[0] ?? '', lang, 1)[0]?.text ?? '',
  };
  const webPageSchema = buildWebPageSchema({
    path: lang === 'hu' ? '/' : '/en', name: pageTitle,
    description: pageDescription, lang,
    about: [{ '@id': SEO_IDS.namedayDataset }, { '@id': SEO_IDS.app }],
  });
  return {
    today, primaryNames, secondaryNames, allNames, daysInCurrentYear,
    pageTitle, pageDescription, todayAnswer, faqEntries, webPageSchema, hero,
    faqSchema: buildFaqSchema(faqEntries),
    upcoming: getUpcoming(8, now).slice(1),
  };
}
