/** Name → meaning, with the article and the capitals already corrected. */
import { meaningsOf } from '../../lib/calendars';

export const GET = (): Response => Response.json(meaningsOf('hu'));
