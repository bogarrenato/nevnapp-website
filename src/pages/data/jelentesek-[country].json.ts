/** Name → meaning in one country. */
import type { APIRoute } from 'astro';
import { meaningsOf } from '../../lib/calendars';
import { COUNTRIES, type Country } from '../../lib/places';

export const getStaticPaths = () => COUNTRIES.filter((country) => country !== 'hu').map((country) => ({ params: { country }, props: { country } }));
export const GET: APIRoute<{ country: Country }> = ({ props }) => Response.json(meaningsOf(props.country));
