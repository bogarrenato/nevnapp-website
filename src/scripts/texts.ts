/** The words, addresses and data files of the page this runs on, printed into it by HomeSections.astro. */
import type { PageTexts } from '../lib/page-texts';

export const texts: PageTexts = JSON.parse(document.getElementById('page-texts')?.textContent ?? '{}');
