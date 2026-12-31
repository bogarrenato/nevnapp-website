/** How much of the block is still on the wall on a given day, 0–1. */
export function shareOfYearLeft(month: number, day: number): number {
  return 1 - (Date.UTC(2027, month - 1, day) - Date.UTC(2027, 0, 1)) / 86_400_000 / 365;
}
