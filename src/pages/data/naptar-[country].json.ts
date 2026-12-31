/** The coming year of one country for the browser and the edge. */
import type { APIRoute } from 'astro';
import { calendarOf } from '../../lib/calendars';
import { COUNTRIES, type Country } from '../../lib/places';

export const getStaticPaths = () => COUNTRIES.filter((country) => country !== 'hu').map((country) => ({ params: { country }, props: { country } }));
export const GET: APIRoute<{ country: Country }> = ({ props }) => Response.json(calendarOf(props.country).year);
