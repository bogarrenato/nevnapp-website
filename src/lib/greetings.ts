/**
 * Köszöntő szöveg-generátor — minden névhez deterministikusan kiválaszt 6-8
 * köszöntőt a 25-25 sablonból a név hash alapján. Így ugyanazt a névre mindig
 * ugyanazokat a köszöntőket látja a user, de a nevek közt jól szórt.
 *
 * SEO-impact: minden /name oldalra ~600-800 új szó tartalom kerül,
 * pontosan ami a long-tail keyword-öket célozza:
 *   - "{name} napi köszöntő"
 *   - "{name} napra vers"
 *   - "{name} napi SMS"
 *   - "boldog névnapot {name} idézet"
 */

export type GreetingKind = 'short' | 'verse' | 'sms' | 'formal' | 'funny' | 'quote';
export type GreetingTemplate = readonly [kind: GreetingKind, text: string];
export interface Greeting {
  kind: GreetingKind;
  text: string;
}

// Deterministic hash a név → szám
function nameHash(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) {
    h = ((h << 5) - h) + name.charCodeAt(i);
    h = h & h;
  }
  return Math.abs(h);
}

/** True for texts that would be wrong on any other day. */
export function isForToday(text: string, words: readonly string[]): boolean {
  return new RegExp(`(?<!\\p{L})(?:${words.join('|')})(?!\\p{L})`, 'iu').test(text);
}

export function pickGreetings(name: string, templates: ReadonlyArray<GreetingTemplate>, count = 8): Greeting[] {
  const hash = nameHash(name);
  const result: Greeting[] = [];
  const used = new Set<number>();

  // Garantálunk minimum 1-1-et minden kategóriából, ami elérhető
  const kinds: GreetingKind[] = ['short', 'verse', 'sms', 'formal', 'funny', 'quote'];
  for (const kind of kinds) {
    const indices = templates
      .map((t, i) => ({ t, i }))
      .filter((x) => x.t[0] === kind)
      .map((x) => x.i);
    if (indices.length === 0) continue;
    const idx = indices[hash % indices.length];
    used.add(idx);
    result.push({ kind: templates[idx][0], text: templates[idx][1].replace(/\{name\}/g, name) });
  }

  // Töltsük fel a maradékot véletlenszerűen
  let attempts = 0;
  while (result.length < count && attempts < 100) {
    const idx = (hash * 31 + attempts) % templates.length;
    if (!used.has(idx)) {
      used.add(idx);
      result.push({ kind: templates[idx][0], text: templates[idx][1].replace(/\{name\}/g, name) });
    }
    attempts++;
  }

  return result.slice(0, count);
}

export const KIND_LABELS_HU: Record<GreetingKind, string> = {
  short: 'Rövid köszöntő',
  verse: 'Rímes versike',
  sms: 'SMS-be',
  formal: 'Hivatalos',
  funny: 'Vicces',
  quote: 'Idézet',
};

export const KIND_LABELS_EN: Record<GreetingKind, string> = {
  short: 'Short greeting',
  verse: 'Rhyming poem',
  sms: 'SMS',
  formal: 'Formal',
  funny: 'Funny',
  quote: 'Quote',
};
