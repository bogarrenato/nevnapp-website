/** The whole year for the browser: "MM-DD" → [primary names, other names]. */
import nameDays from '../../data/nevnapok.json';
import { dateKey } from '../../lib/names';

export function GET(): Response {
  return Response.json(Object.fromEntries(
    nameDays.namedays.map((entry) => [dateKey(entry.month, entry.day), [entry.primary, entry.secondary]]),
  ));
}
