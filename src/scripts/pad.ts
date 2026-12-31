/**
 * Turns a <Calendar> into a pad you can tear: pointer handling, printing the
 * next day, the snapshot that becomes the loose sheet, and the paper sound.
 */
import { entryOn, type Year } from '../lib/calendar';
import { dayKey, monthName, weekdayName } from '../lib/dates';
import { isClassic, nameHref } from '../lib/places';
import { aheadText, separatorBefore } from '../lib/words';
import { shareOfYearLeft } from '../lib/year-share';
import type { PaperStage, Sheet, SheetEvents, SheetSource } from './paper';
import { texts } from './texts';

/** `ahead` counts days from today; without it the sheet only says whose day it is. */
export interface CalendarDay { month: number; day: number; weekday?: number; ahead?: number }

const DAY_MS = 86_400_000;
const DRAG_START = 6;
const PRINT_SCALE_LIMIT = 2;
const SLOW_FRAMES_LIMIT = 40;

export const isCalm = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Plain calendar arithmetic in UTC, so no time zone can move a day. */
export function dayFrom(iso: string, ahead: number): CalendarDay {
  const date = new Date(Date.parse(`${iso}T00:00:00Z`) + ahead * DAY_MS);
  return { month: date.getUTCMonth() + 1, day: date.getUTCDate(), weekday: date.getUTCDay(), ahead };
}

let year: Promise<Year> | undefined;
export function loadYear(): Promise<Year> {
  year ??= fetch(texts.yearFile).then((response) => {
    if (!response.ok) throw new Error(`${texts.yearFile} ${response.status}`);
    return response.json();
  });
  return year;
}

/** The sentence on the sheet, split around the names. */
function sentence(ahead: number | undefined): string[] {
  const { sheet } = texts;
  if (ahead === undefined) return sheet.plain.split('{names}');
  return (ahead === 0 ? sheet.today : aheadText(sheet, ahead)).split('{names}');
}

/** Phones that say they have very little memory keep the flat version. */
const isWeakDevice = (): boolean => 'deviceMemory' in navigator && Number(navigator.deviceMemory) < 2;

let stage: Promise<PaperStage> | undefined;
let paper: typeof import('./paper') | undefined;
/** The simulation is its own file, fetched only after the page is readable. */
export function loadStage(): Promise<PaperStage> {
  if (isWeakDevice()) return Promise.reject(new Error('Flat paper on this device'));
  stage ??= import('./paper').then((module) => {
    paper = module;
    return new module.PaperStage();
  });
  return stage;
}

/** Paper noise made on the spot; silent until the visitor asks for it. */
class PaperSound {
  private context: AudioContext | undefined;
  private noise: AudioBuffer | undefined;

  toggle(): boolean {
    if (this.context) {
      void this.context.close();
      this.context = undefined;
      this.playInSilentMode(false);
      return false;
    }
    this.playInSilentMode(true);
    this.context = new AudioContext();
    this.noise = this.context.createBuffer(1, this.context.sampleRate * 0.4, this.context.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * (Math.random() < 0.3 ? 1 : 0.35);
    this.tear();
    return true;
  }

  /** iPhones mute web audio with the ring switch, even right after the visitor asked for sound. */
  private playInSilentMode(isOn: boolean): void {
    const session: unknown = 'audioSession' in navigator ? navigator.audioSession : undefined;
    if (session instanceof Object) Object.assign(session, { type: isOn ? 'playback' : 'auto' });
  }

  /** One short tear, for the switch itself and for flat paper. */
  tear(): void {
    for (let i = 0; i < 7; i++) this.rip(1, i * 0.045);
  }

  rip(force: number, delay = 0): void {
    if (!this.context || !this.noise) return;
    // A call or another app may have paused it.
    if (this.context.state !== 'running') void this.context.resume();
    const now = this.context.currentTime + delay;
    const grain = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    grain.buffer = this.noise;
    filter.type = 'bandpass';
    filter.frequency.value = 1800 + Math.random() * 3200;
    filter.Q.value = 0.7;
    gain.gain.setValueAtTime(0.28 * force, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07 + Math.random() * 0.06);
    grain.connect(filter).connect(gain).connect(this.context.destination);
    grain.start(now, Math.random() * 0.2, 0.14);
  }
}
export const sound = new PaperSound();

export class Pad {
  readonly print: HTMLElement;
  current: CalendarDay;
  onDay?: (day: CalendarDay) => void;

  private readonly photo: HTMLImageElement;
  private active: Sheet | undefined;
  private before: { html: string; day: CalendarDay } | undefined;
  private year: Year | undefined;
  /** Sheets of a sticky scene live in window coordinates, inside that scene. */
  private readonly scene: HTMLElement | null;
  /** Whoever pulled last has the sheet; an older hand lets go by itself. */
  private hand = 0;
  /** The sheet a click is already tearing: the next click takes the next day. */
  private ripping: Sheet | undefined;

  constructor(readonly root: HTMLElement, private readonly today: string) {
    const print = root.querySelector<HTMLElement>('[data-print]');
    const photo = root.querySelector<HTMLImageElement>('.cal-photo');
    if (!print || !photo) throw new Error('Calendar markup is incomplete');
    this.print = print;
    this.photo = photo;
    this.scene = root.closest<HTMLElement>('[data-pinned]');
    this.current = dayFrom(today, 0);
  }

  private get offset(): { x: number; y: number } {
    return this.scene ? { x: 0, y: 0 } : { x: window.scrollX, y: window.scrollY };
  }

  async prepare(): Promise<void> {
    this.year = await loadYear();
  }

  namesOn(day: CalendarDay): string[] {
    return this.year ? entryOn(this.year, day).primary : [];
  }

  /** Prints a day on the sheet that is on top right now. */
  show(day: CalendarDay): void {
    this.current = day;
    const names = this.namesOn(day);
    const [lead, end] = names.length ? sentence(day.ahead) : [texts.nobody, ''];
    const text = (selector: string, value: string): void => {
      const element = this.print.querySelector(selector);
      if (element) element.textContent = value;
    };
    text('.print-top span:first-child', monthName(texts.lang, day.month));
    text('.print-top span:last-child', day.weekday === undefined ? '' : weekdayName(texts.lang, day.weekday));
    text('.print-day', String(day.day));
    const title = this.print.querySelector<HTMLElement>('.print-title');
    if (title) {
      title.replaceChildren(lead);
      names.forEach((name, i) => {
        const { text: separator, isHidden } = separatorBefore(i, names.length, texts.and, isClassic(texts));
        const between = document.createElement('span');
        between.className = 'sr-only';
        between.textContent = separator;
        const link = document.createElement('a');
        link.className = 'hero-name';
        link.href = nameHref(texts, name);
        link.textContent = name;
        title.append(isHidden ? between : separator, link);
      });
      title.append(end);
      title.style.setProperty('--letters', String(Math.max(4, ...names.map((name) => name.length))));
      title.style.setProperty('--names', String(Math.max(1, names.length)));
    }
    this.root.style.setProperty('--left', shareOfYearLeft(day.month, day.day).toFixed(3));
  }

  /** Without its photo a loose sheet would be a black hole. */
  private get hasPhoto(): boolean { return this.photo.complete && this.photo.naturalWidth > 0; }

  /** Photo and print of the current sheet, flattened into one picture. */
  private snapshot(): SheetSource {
    const box = this.root.getBoundingClientRect();
    const ratio = Math.min(PRINT_SCALE_LIMIT, window.devicePixelRatio || 1);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(box.width * ratio);
    canvas.height = Math.round(box.height * ratio);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('2D canvas is not available');
    context.scale(ratio, ratio);
    context.drawImage(this.photo, 0, 0, box.width, box.height);
    drawText(context, this.print, box);
    const tint = getComputedStyle(this.root).getPropertyValue('--cal-tint').trim().split(/\s+/).map(Number);
    const [red = 1, green = 1, blue = 1] = tint.length === 3 ? tint : [];
    return { left: box.left + this.offset.x, top: box.top + this.offset.y, width: box.width, texture: canvas, tint: [red, green, blue], pinned: this.scene !== null };
  }

  /** Lifts today's sheet off the page; the next day is already under it. */
  private lift(stageNow: PaperStage, next: CalendarDay, weak: boolean): Sheet | undefined {
    if (!paper || !this.hasPhoto) return undefined;
    const kept = { html: this.print.innerHTML, day: this.current };
    const source = this.snapshot();
    const events: SheetEvents = {
      onBreak: (force) => sound.rip(force),
      onDetached: () => {
        if (this.active === sheet) { this.active = undefined; this.before = undefined; }
        this.onDay?.(this.current);
      },
      onSettled: () => {
        if (this.active !== sheet || !this.before) return;
        this.print.innerHTML = this.before.html;
        this.current = this.before.day;
        this.root.style.setProperty('--left', shareOfYearLeft(this.current.month, this.current.day).toFixed(3));
        this.active = undefined;
        this.before = undefined;
      },
    };
    const sheet = new paper.Sheet(source, events, weak);
    this.active = sheet;
    this.before = kept;
    stageNow.add(sheet, this.scene ?? document.body);
    this.show(next);
    return sheet;
  }

  private get tomorrow(): CalendarDay {
    if (this.current.ahead !== undefined) return dayFrom(this.today, this.current.ahead + 1);
    const { month, day } = dayFrom(`2027-${dayKey(this.current.month, this.current.day)}`, 1);
    return { month, day };
  }

  /** Tears without a hand on it: button, keyboard, scroll and the name search. */
  async rip(target?: CalendarDay, seconds = 0.42): Promise<void> {
    const stageNow = isCalm() ? undefined : await loadStage().catch(() => undefined);
    // A sheet that is lifted but still whole already has the next day under it.
    const isRipping = this.active !== undefined && this.active === this.ripping;
    const lifted = this.active?.isWhole && !isRipping ? this.active : undefined;
    const next = target ?? (lifted ? this.current : this.tomorrow);
    if (isCalm() || !this.hasPhoto) { this.show(next); this.onDay?.(next); return; }
    if (!stageNow) { this.ripFlat(next); return; }
    if (lifted) this.show(next);
    else if (!isRipping) this.active?.release();
    const sheet = lifted ?? this.lift(stageNow, next, true);
    if (!sheet) return;
    const box = this.root.getBoundingClientRect();
    const x = box.left + this.offset.x + box.width * 0.9;
    const y = box.top + this.offset.y + box.height * 0.94;
    const hand = ++this.hand;
    this.ripping = sheet;
    sheet.grab(x, y);
    const start = performance.now();
    const isMine = (): boolean => this.hand === hand || this.active !== sheet;
    const swing = (Math.random() - 0.35) * 0.35;
    await new Promise<void>((resolve) => {
      const move = (now: number): void => {
        if (sheet.detached || sheet.gone) { sheet.release(); resolve(); return; }
        const t = (now - start) / 1000 / seconds;
        if (isMine() && t < 1.6) sheet.pull(x + box.width * swing * t * t, y + box.height * 0.34 * t * t);
        else if (isMine() && sheet.isHeld) sheet.release();
        requestAnimationFrame(move);
      };
      requestAnimationFrame(move);
    });
  }

  /** Devices without WebGL2: the sheet still comes off, as a flat picture. */
  private ripFlat(next: CalendarDay): void {
    const source = this.snapshot();
    const flat = source.texture;
    flat.className = 'cal-flat';
    flat.setAttribute('aria-hidden', 'true');
    this.root.append(flat);
    sound.tear();
    this.show(next);
    this.onDay?.(next);
    flat.animate(
      [{ transform: 'none' }, { transform: 'translate(4%, 18%) rotate(5deg)', offset: 0.25 }, { transform: 'translate(-12%, 140vh) rotate(-16deg)' }],
      { duration: 1300, easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' },
    ).finished.finally(() => flat.remove());
  }

  /** A small lift of the corner, once, to show that the sheet is loose. */
  async nudge(): Promise<void> {
    if (isCalm() || this.active) return;
    const stageNow = await loadStage().catch(() => undefined);
    if (!stageNow || this.active) return;
    const sheet = this.lift(stageNow, this.tomorrow, false);
    if (!sheet) return;
    const hand = ++this.hand;
    const box = this.root.getBoundingClientRect();
    const x = box.left + this.offset.x + box.width * 0.92;
    const y = box.top + this.offset.y + box.height * 0.95;
    sheet.grab(x, y);
    const start = performance.now();
    const move = (now: number): void => {
      if (this.hand !== hand) return;
      const t = (now - start) / 900;
      if (t >= 1) { sheet.release(); return; }
      const lift = Math.sin(Math.PI * t) ** 2;
      sheet.pull(x - box.width * 0.2 * lift, y - box.height * 0.1 * lift);
      requestAnimationFrame(move);
    };
    requestAnimationFrame(move);
  }

  private point(event: PointerEvent): { x: number; y: number } {
    return { x: event.clientX + this.offset.x, y: event.clientY + this.offset.y };
  }

  /** Mouse: anywhere on the sheet. Finger: the corner, or sideways anywhere. */
  enableDrag(): void {
    let from: { x: number; y: number; id: number } | undefined;
    let last = { x: 0, y: 0 };
    let sheet: Sheet | undefined;
    let dragged = false;
    let fromCorner = false;

    this.root.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || !paper) { void loadStage().catch(() => undefined); return; }
      from = { ...this.point(event), id: event.pointerId };
      fromCorner = event.pointerType === 'mouse' || (event.target instanceof Element && event.target.closest('[data-grip]') !== null);
      last = from;
      dragged = false;
    });
    this.root.addEventListener('pointermove', (event) => {
      if (!from || event.pointerId !== from.id) return;
      last = this.point(event);
      if (!sheet) {
        const across = Math.abs(last.x - from.x), down = Math.abs(last.y - from.y);
        // A finger moving up or down is scrolling the page, unless it holds the corner.
        if (Math.hypot(across, down) < DRAG_START || (!fromCorner && down > across)) return;
        dragged = true;
        this.root.setPointerCapture(event.pointerId);
        this.hand++;
        this.ripping = undefined;
        void loadStage().then((stageNow) => {
          if (!from) return;
          sheet = this.active ?? this.lift(stageNow, this.tomorrow, false);
          sheet?.grab(from.x, from.y);
          sheet?.pull(last.x, last.y);
          this.root.toggleAttribute('data-held', true);
        }).catch(() => undefined);
        return;
      }
      sheet.pull(last.x, last.y);
    });
    // Once the paper is in the hand, neither the page nor the app around it may scroll away with the finger.
    this.root.addEventListener('touchmove', (event) => { if (from && dragged && event.cancelable) event.preventDefault(); }, { passive: false });
    const letGo = (): void => {
      from = undefined;
      sheet?.release();
      sheet = undefined;
      this.root.removeAttribute('data-held');
    };
    this.root.addEventListener('pointerup', (event) => {
      const tapped = from && !dragged && event.target instanceof Element && event.target.closest('[data-grip]');
      letGo();
      if (tapped) void this.rip();
    });
    this.root.addEventListener('pointercancel', letGo);
    // The page moves a moment ahead of the drawn sheet, so a sheet nobody pulls lies down first.
    if (!this.scene) window.addEventListener('scroll', () => {
      if (sheet || !this.active || this.active === this.ripping) return;
      this.hand++;
      this.active.layDown();
    }, { passive: true });
    // A drag that ends on a name must not open that name's page.
    this.root.addEventListener('click', (event) => { if (dragged) { event.preventDefault(); dragged = false; } }, true);
    this.root.addEventListener('mousedown', (event) => event.preventDefault());
    this.root.addEventListener('dragstart', (event) => event.preventDefault());
  }
}

/** Sheets still in the air, so a fast scroll does not fill the sky. */
export async function sheetsInAir(): Promise<number> {
  const now = await loadStage().catch(() => undefined);
  return now ? now.sheets.length + (now.slowFrames > SLOW_FRAMES_LIMIT ? 1 : 0) : 0;
}

/** Draws every visible word exactly where the browser put it. */
export function drawText(context: CanvasRenderingContext2D, root: HTMLElement, box: DOMRect): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent || parent.closest('.sr-only')) continue;
    const style = getComputedStyle(parent);
    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    context.fillStyle = style.color;
    context.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
    context.textBaseline = 'alphabetic';
    for (const match of (node.textContent ?? '').matchAll(/\S+/g)) {
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      const word = range.getBoundingClientRect();
      const metrics = context.measureText(match[0]);
      context.fillText(match[0], word.left - box.left, word.top - box.top + metrics.fontBoundingBoxAscent + (word.height - metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent) / 2);
    }
  }
}
