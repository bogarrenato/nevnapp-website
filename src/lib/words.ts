/** Small sentence builders shared by the build, the edge and the browser. */
export const fill = (template: string, values: Record<string, string | number>): string =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));

/** "Adam a Eva", "Jan, Janina i Danuta". */
export const joinNames = (names: readonly string[], and: string): string =>
  names.length < 3 ? names.join(and) : `${names.slice(0, -1).join(', ')}${and}${names[names.length - 1]}`;

interface DayTexts { tomorrow: string; few: string; later: string }
/** Picks the text for a day ahead of today; Czech and Slovak count 2–4 differently. */
export function aheadText({ tomorrow, few, later }: DayTexts, ahead: number): string {
  if (ahead === 1) return tomorrow;
  return (ahead < 5 ? few : later).replace('{n}', String(ahead));
}

/** Two names have "and" between them; three or more stand under each other, and only a screen reader hears the rest. */
export function separatorBefore(index: number, count: number, and: string, isClassic: boolean): { text: string; isHidden: boolean } {
  if (index === 0) return { text: '', isHidden: false };
  const isHidden = count > 2 && !isClassic;
  return { text: isHidden && index < count - 1 ? ', ' : and, isHidden };
}
