/** Whole calendar days from `date` to `now` in the viewer's time zone (0 = today, 1 = yesterday). */
export function daysAgo(date: Date, now: Date): number {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
  return Math.round((day(now) - day(date)) / 86_400_000)
}
