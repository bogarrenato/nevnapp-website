import { getImage } from 'astro:assets';
import winter from '../assets/paper/wall-winter.jpg';
import spring from '../assets/paper/wall-spring.jpg';
import summer from '../assets/paper/wall-summer.jpg';
import evening from '../assets/paper/wall-evening.jpg';

export type Season = 'winter' | 'spring' | 'summer' | 'autumn';

export function seasonOf(month: number): Season {
  if (month >= 3 && month <= 5) return 'spring';
  if (month >= 6 && month <= 8) return 'summer';
  return month >= 9 && month <= 11 ? 'autumn' : 'winter';
}

/** CSS variables for a wall in the light of a month: by day and by lamp, wide and phone size. */
export async function wallStyle(month: number): Promise<string> {
  // The autumn wall is dark; behind ink text it gives way to the winter one.
  const day = { winter, spring, summer, autumn: winter }[seasonOf(month)];
  const url = async (src: ImageMetadata, width: number): Promise<string> =>
    `url("${(await getImage({ src, width, format: 'webp', quality: width > 1000 ? 74 : 68 })).src}")`;
  return [
    `--wall:${await url(day, 2000)}`, `--wall-s:${await url(day, 1000)}`,
    `--wall-night:${await url(evening, 2000)}`, `--wall-night-s:${await url(evening, 1000)}`,
  ].join(';');
}
