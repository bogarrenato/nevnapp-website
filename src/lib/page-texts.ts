/** What the scripts of a page need from its language and country, so that no page downloads the other seven languages. */
import { ui, type Ui } from '../i18n/ui';
import { pathOf, type Country, type Place } from './places';

export interface PageTexts extends Place, Pick<Ui, 'and' | 'sheet' | 'nobody' | 'hero' | 'search' | 'letter' | 'card' | 'onlyToday' | 'greetings'> {
  namesHref: string;
  yearFile: string;
  meaningsFile: string;
}

/** The Hungarian files keep the addresses they had. */
export const dataFiles = (country: Country): Pick<PageTexts, 'yearFile' | 'meaningsFile'> => ({
  yearFile: country === 'hu' ? '/data/naptar.json' : `/data/naptar-${country}.json`,
  meaningsFile: country === 'hu' ? '/data/jelentesek.json' : `/data/jelentesek-${country}.json`,
});

export function pageTexts(place: Place): PageTexts {
  const { and, sheet, nobody, hero, search, letter, card, onlyToday, greetings } = ui[place.lang];
  return { ...place, and, sheet, nobody, hero, search, letter, card, onlyToday, greetings, namesHref: pathOf(place, '/names'), ...dataFiles(place.country) };
}
