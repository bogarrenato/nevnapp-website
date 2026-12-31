/** Name → meaning, with the article and the capitals already corrected. */
import { getAllNames, getDisplayMeaning } from '../../lib/names';

export function GET(): Response {
  const meanings: Record<string, string> = {};
  for (const name of getAllNames()) {
    const meaning = getDisplayMeaning(name);
    if (meaning) meanings[name] = meaning.replace('(ismeretlen)', 'ismeretlen');
  }
  return Response.json(meanings);
}
