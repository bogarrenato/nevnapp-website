/**
 * Which language and whose name days a page shows, and at which address.
 * The two are chosen separately, exactly like in the app:
 *   /            Hungarian page, Hungarian names (the default)
 *   /cs/         Czech page, Czech names (a language starts with its own country)
 *   /cs/pl/      Czech page, Polish names
 */
export const LANGS = ['hu', 'en', 'cs', 'sk', 'pl', 'el', 'de', 'nl'] as const;
export type Lang = (typeof LANGS)[number];

export const COUNTRIES = ['hu', 'cz', 'sk', 'pl', 'gr', 'at', 'ch', 'nl', 'be', 'mt'] as const;
export type Country = (typeof COUNTRIES)[number];

export interface Place { lang: Lang; country: Country }

export const LANGUAGE_NAMES: Record<Lang, string> = {
  hu: 'Magyar', en: 'English', cs: 'Čeština', sk: 'Slovenčina', pl: 'Polski', el: 'Ελληνικά', de: 'Deutsch', nl: 'Nederlands',
};

/** Flag of a language: the country it is drawn with in the app. */
export const LANGUAGE_FLAGS: Record<Lang, Country | 'gb' | 'de'> = {
  hu: 'hu', en: 'gb', cs: 'cz', sk: 'sk', pl: 'pl', el: 'gr', de: 'de', nl: 'nl',
};

export const LOCALES: Record<Lang, string> = {
  hu: 'hu-HU', en: 'en-GB', cs: 'cs-CZ', sk: 'sk-SK', pl: 'pl-PL', el: 'el-GR', de: 'de-DE', nl: 'nl-NL',
};

const FIRST_COUNTRY: Record<Lang, Country> = {
  hu: 'hu', en: 'hu', cs: 'cz', sk: 'sk', pl: 'pl', el: 'gr', de: 'at', nl: 'nl',
};

/** The language of the names and their meanings, for sorting and screen readers. */
export const NAME_LOCALES: Record<Country, string> = {
  hu: 'hu-HU', cz: 'cs-CZ', sk: 'sk-SK', pl: 'pl-PL', gr: 'el-GR', at: 'de-AT', ch: 'de-CH', nl: 'nl-NL', be: 'nl-BE', mt: 'mt-MT',
};
export const MEANING_LANGS: Record<Country, Lang> = {
  hu: 'hu', cz: 'cs', sk: 'sk', pl: 'pl', gr: 'el', at: 'de', ch: 'de', nl: 'nl', be: 'nl', mt: 'en',
};

/** All the other countries share the Hungarian clock. */
export const timeZoneOf = (country: Country): string => (country === 'gr' ? 'Europe/Athens' : 'Europe/Budapest');

/** The pages that were here before: Hungarian names in Hungarian or English. */
export const isClassic = ({ lang, country }: Place): boolean => country === 'hu' && (lang === 'hu' || lang === 'en');

const baseOf = ({ lang, country }: Place): string => (country === FIRST_COUNTRY[lang] ? `/${lang}` : `/${lang}/${country}`);

/** Pages that exist in English too; every other English address is the Hungarian page. */
const ENGLISH_PAGES = new Set(['/', '/about', '/contact', '/privacy', '/cookies', '/terms', '/app-terms', '/app-privacy']);

export function pathOf(place: Place, path: string): string {
  if (isClassic(place)) return place.lang === 'en' && ENGLISH_PAGES.has(path) ? `/en${path}` : path;
  return `${baseOf(place)}${path}${path === '/' || /^\/(name|day)\//.test(path) ? '' : '/'}`;
}
/** The legal pages are in Hungarian and English. */
export const legalPath = (lang: Lang, path: string): string => (lang === 'hu' ? path : `/en${path}`);
export const nameHref = (place: Place, name: string): string => pathOf(place, `/name/${encodeURIComponent(name)}`);

/** Changing the language keeps the names only when the visitor has chosen them. */
export const withLang = ({ lang, country }: Place, next: Lang): Place =>
  ({ lang: next, country: country === FIRST_COUNTRY[lang] ? FIRST_COUNTRY[next] : country });

/** Every page that is not at a classic address. */
export const newPlaces = (): Place[] =>
  LANGS.flatMap((lang) => COUNTRIES.map((country) => ({ lang, country }))).filter((place) => !isClassic(place));

/** True for the pages search engines should list: a language with its own names. */
export const isOwn = ({ lang, country }: Place): boolean => country === FIRST_COUNTRY[lang];

/** Reads an address back: "/cs/pl/name/Jan" is Czech, Poland, ["name", "Jan"]. */
export function placeFrom(path: string): Place & { rest: string[] } {
  const parts = path.split('/').filter(Boolean);
  const lang = LANGS.find((code) => code === parts[0]);
  if (!lang) return { lang: 'hu', country: 'hu', rest: parts };
  const country = COUNTRIES.find((code) => code === parts[1] && code !== FIRST_COUNTRY[lang]);
  return { lang, country: country ?? FIRST_COUNTRY[lang], rest: parts.slice(country ? 2 : 1) };
}
