/** The scroll scene of the year: scroll position → day → sheets coming off. */
import { Pad, dayFrom, isCalm, sheetsInAir, type CalendarDay } from './pad';

const ANY_YEAR = '2027-01-01';
const MAX_IN_AIR = 3;
/** Half of the way between two stops is rest, so the text can be read. */
const REST = 0.27;
/** Day-of-year ranges in which the light changes to spring, summer, autumn and winter. */
const LIGHT: Array<[number, number]> = [[46, 74], [138, 162], [238, 264], [330, 352]];

const clamp = (value: number): number => Math.min(1, Math.max(0, value));
const plainDay = (index: number): CalendarDay => {
  const { month, day } = dayFrom(ANY_YEAR, index);
  return { month, day };
};
const indexOfDay = (key: string): number => Math.round((Date.parse(`2027-${key}T00:00:00Z`) - Date.parse(`${ANY_YEAR}T00:00:00Z`)) / 86_400_000);

export function startYear(section: HTMLElement): Pad | undefined {
  const track = section.querySelector<HTMLElement>('[data-year-track]');
  const stage = track?.querySelector<HTMLElement>('.year-stage');
  const block = section.querySelector<HTMLElement>('[data-year-pad] [data-cal]');
  const stops = Array.from(section.querySelectorAll<HTMLElement>('[data-stop]'));
  const walls = Array.from(section.querySelectorAll<HTMLElement>('[data-wall]')).slice(1);
  if (!track || !stage || !block || isCalm()) return undefined;

  const pad = new Pad(block, ANY_YEAR);
  pad.current = plainDay(0);
  const days = stops.map((stop) => indexOfDay(stop.dataset.stop ?? '01-01'));
  let wanted = 0;
  let shown = 0;
  let isBusy = false;
  let isReady = false;
  let lastTop = 0;

  const catchUp = async (): Promise<void> => {
    if (isBusy) return;
    isBusy = true;
    while (shown !== wanted) {
      const isForward = wanted > shown;
      shown = wanted;
      if (isForward && (await sheetsInAir()) < MAX_IN_AIR) await pad.rip(plainDay(shown), 0.16);
      else {
        pad.show(plainDay(shown));
        await new Promise(requestAnimationFrame);
      }
    }
    isBusy = false;
  };

  const update = (): void => {
    const box = track.getBoundingClientRect();
    const reach = clamp(-box.top / (box.height - stage.offsetHeight)) * (days.length - 1);
    const from = Math.min(days.length - 2, Math.floor(reach));
    const between = clamp((reach - from - REST) / (1 - 2 * REST));
    const index = Math.round(days[from] + (days[from + 1] - days[from]) * between);
    walls.forEach((wall, i) => { wall.style.opacity = clamp((index - LIGHT[i][0]) / (LIGHT[i][1] - LIGHT[i][0])).toFixed(3); });
    const active = Math.round(reach);
    stops.forEach((stop, i) => { stop.toggleAttribute('data-active', i === active); });
    // A reload, a link or the End key lands somewhere else: nobody scrolled through those days.
    const isJump = Math.abs(box.top - lastTop) > window.innerHeight;
    lastTop = box.top;
    if (index === wanted && isReady) return;
    wanted = index;
    if (!isReady) {
      pad.print.style.visibility = index === 0 ? '' : 'hidden';
      return;
    }
    if (isJump) {
      shown = index;
      pad.show(plainDay(index));
    } else void catchUp();
  };

  let isQueued = false;
  const queue = (): void => {
    if (isQueued) return;
    isQueued = true;
    requestAnimationFrame(() => { isQueued = false; update(); });
  };
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', queue);
  // Tabbing to a link of another stop scrolls the year to that stop.
  stops.forEach((stop, i) => stop.addEventListener('focusin', () => {
    if (stop.hasAttribute('data-active')) return;
    const top = track.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + ((track.offsetHeight - stage.offsetHeight) * i) / (stops.length - 1), behavior: 'instant' });
  }));
  update();
  void pad.prepare().then(() => {
    isReady = true;
    shown = wanted;
    pad.show(plainDay(shown));
    pad.print.style.visibility = '';
    update();
  }).catch(() => section.classList.remove('is-live'));
  return pad;
}
