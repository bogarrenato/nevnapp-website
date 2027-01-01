import { getBudapestCalendarDate, getEntryByDate, getDisplayMeaning } from './names';

const HU_MONTHS = [
  'Január',
  'Február',
  'Március',
  'Április',
  'Május',
  'Június',
  'Július',
  'Augusztus',
  'Szeptember',
  'Október',
  'November',
  'December',
];

export interface TodaySocialContent {
  date: {
    iso: string;
    label: string;
  };
  primaryNames: string[];
  secondaryNames: string[];
  title: string;
  meaning: string | null;
  meaningName: string | null;
  facebookCaption: string;
}

export function buildTodaySocialContent(now: Date = new Date()): TodaySocialContent {
  const date = getBudapestCalendarDate(now);
  const entry = getEntryByDate(date.month, date.day);
  const primaryNames = entry?.primary ?? [];
  const secondaryNames = entry?.secondary ?? [];
  const namesLabel = formatHungarianList(primaryNames);
  const dateLabel = `${HU_MONTHS[date.month - 1]} ${date.day}.`;
  const meaningName = primaryNames[0] ?? null;
  const meaning = meaningName ? getDisplayMeaning(meaningName) : null;
  const title = primaryNames.length
    ? `Ma ${namesLabel} névnapja van`
    : 'Mai névnap';

  return {
    date: {
      iso: date.iso,
      label: dateLabel,
    },
    primaryNames,
    secondaryNames,
    title,
    meaning,
    meaningName,
    facebookCaption: buildFacebookCaption({
      dateLabel,
      namesLabel,
      primaryNames,
      meaning,
      meaningName,
    }),
  };
}

export function formatHungarianList(items: string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} és ${items[1]}`;
  return `${items.slice(0, -1).join(', ')} és ${items[items.length - 1]}`;
}

function buildFacebookCaption(input: {
  dateLabel: string;
  namesLabel: string;
  primaryNames: string[];
  meaning: string | null;
  meaningName: string | null;
}): string {
  const lines = input.primaryNames.length
    ? [
        `📅 Ma, ${input.dateLabel.toLocaleLowerCase('hu-HU')} ${input.namesLabel} névnapja van.`,
        `🎉 Boldog névnapot minden ${formatHungarianDativeList(input.primaryNames)}!`,
      ]
    : [`📅 Ma, ${input.dateLabel.toLocaleLowerCase('hu-HU')} nincs kiemelt névnap az adatbázisban.`];

  const meaning = compactMeaning(input.meaning ?? '');
  if (meaning) {
    lines.push('', `✨ ${input.meaningName} név: ${meaning}`);
  }

  if (input.primaryNames.length) {
    // A question, not "tag someone": Facebook shows tag-baiting Pages to fewer people.
    lines.push('', '👇 Te kit köszöntesz fel ma?');
  }

  lines.push(
    '',
    '💌 Mai névnapok és névjelentések:',
    'https://www.nevnap.app/',
    '',
    buildHashtags(input.primaryNames),
  );
  return lines.join('\n');
}

function buildHashtags(names: string[]): string {
  const tags = ['magyar', 'névnap', 'névnaptárx', ...names.map(toHashtag).filter(Boolean)];
  return [...new Set(tags)].map((tag) => `#${tag}`).join(' ');
}

function formatHungarianDativeList(items: string[]): string {
  return formatHungarianList(items.map(formatHungarianDativeName));
}

function formatHungarianDativeName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return trimmed;

  const last = trimmed.at(-1)?.toLocaleLowerCase('hu-HU') ?? '';
  const stem = last === 'a'
    ? `${trimmed.slice(0, -1)}á`
    : last === 'e'
      ? `${trimmed.slice(0, -1)}é`
      : trimmed;
  const suffix = usesBackVowelHarmony(trimmed) ? 'nak' : 'nek';

  return `${stem}${suffix}`;
}

function usesBackVowelHarmony(input: string): boolean {
  const vowels = input.toLocaleLowerCase('hu-HU').match(/[aáeéiíoóöőuúüű]/gu) ?? [];

  for (let index = vowels.length - 1; index >= 0; index -= 1) {
    const vowel = vowels[index];
    if ('aáoóuú'.includes(vowel)) return true;
    if ('öőüűe'.includes(vowel)) return false;
  }

  return false;
}

function toHashtag(value: string): string {
  return value.normalize('NFC').replace(/[^\p{L}\p{N}_]/gu, '');
}

/** "Az Ábel név héber eredetű; …" → "héber eredetű; …"; empty when the meaning is unknown. */
function compactMeaning(meaning: string): string {
  if (/ismeretlen|bizonytalan/iu.test(meaning)) return '';
  return meaning
    .replace(/^Az?\s+\S+\s+név\s+/iu, '')
    .replace(/\s+/g, ' ')
    .replace(/[\s;,:]+$/u, '');
}
