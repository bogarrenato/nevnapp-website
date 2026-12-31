import type { Lang } from '../../lib/places';
import type { Ui } from './type';
import { hu } from './hu';
import { en } from './en';
import { cs } from './cs';
import { sk } from './sk';
import { pl } from './pl';
import { el } from './el';
import { de } from './de';
import { nl } from './nl';

export type { Ui };
export const ui: Record<Lang, Ui> = { hu, en, cs, sk, pl, el, de, nl };
