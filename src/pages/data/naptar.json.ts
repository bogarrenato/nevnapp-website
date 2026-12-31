/** The whole year for the browser: "MM-DD" → [primary names, other names]. */
import { HUNGARIAN_CALENDAR } from '../../lib/names';

export const GET = (): Response => Response.json(HUNGARIAN_CALENDAR.year);
