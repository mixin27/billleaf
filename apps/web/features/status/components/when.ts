const dayTime = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
})
const time = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
})

/** "Sun 7 Dec, 2:00 – 2:30 am" in the reader's time zone. */
export function formatWindow(startsAt: string | null, endsAt: string | null) {
  const start = startsAt ? new Date(startsAt) : null
  const end = endsAt ? new Date(endsAt) : null
  if (start && end) {
    const sameDay = start.toDateString() === end.toDateString()
    return `${dayTime.format(start)} – ${sameDay ? time.format(end) : dayTime.format(end)}`
  }
  if (start) return `From ${dayTime.format(start)}`
  return null
}

/** "until 3:30 pm" / "until Mon 8 Dec, 9:00 am". */
export function formatUntil(until: string | null) {
  if (!until) return null
  const d = new Date(until)
  if (Number.isNaN(d.getTime())) return null
  return d.toDateString() === new Date().toDateString()
    ? time.format(d)
    : dayTime.format(d)
}
