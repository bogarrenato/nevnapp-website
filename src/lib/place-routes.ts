/** Build time: one set of pages for every language and calendar that is not at one of the first addresses. */
import { newPlaces, pathOf, type Place } from './places';

export const placeRoutes = (): Array<{ params: { base: string }; props: { place: Place } }> =>
  newPlaces().map((place) => ({ params: { base: pathOf(place, '/').slice(1, -1) }, props: { place } }));
export const INDEXED = 'index,follow,max-snippet:-1,max-image-preview:large,max-video-preview:-1';
export const FOLLOWED = 'noindex,follow';
