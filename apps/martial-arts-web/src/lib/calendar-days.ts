// End times are exclusive. A midnight finish does not occupy the following day.
export function calendarRange(startsAt: string, endsAt: string, timeZone: string) {
  const date = new Intl.DateTimeFormat('sv-SE', {timeZone});
  return { from: date.format(Date.parse(startsAt)), to: date.format(Date.parse(endsAt)-1) };
}
