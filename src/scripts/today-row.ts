/** Marks today's row in a calendar, by the clock of the country whose names it shows. */
export function markToday(): void {
  const timeZone = document.querySelector<HTMLElement>('[data-calendar-zone]')?.dataset.calendarZone ?? 'Europe/Budapest';
  const today = new Intl.DateTimeFormat('en-CA', { timeZone, dateStyle: 'short' }).format(new Date());
  document.querySelector(`[data-day="${today.slice(-5)}"]`)?.setAttribute('data-today', '');
}
