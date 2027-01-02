/**
 * The one date style of the new look: "Sat 8 Mar 2031", with a time
 * "Sat 8 Mar 2031, 18:00 SAST". Names are written here, so that the server and
 * every browser, whatever its language or ICU version, write the same thing.
 * Pages reach it through lib/bff-client.ts, which picks it when restyled().
 *
 * Without a zone it is UTC, never the zone of the machine that draws the page:
 * the server and the browser would write different times for one moment. For
 * the same reason a time with no offset names no moment. What
 * isn't a real date reads "Invalid Date", as the old formats do, and never
 * throws or rolls over into another day (30 February is not 2 March).
 */
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const INVALID = "Invalid Date";

/** "2031-03-08", or with a time and its offset: "2031-03-08T16:00:00.000Z". */
const ISO =
  /^(\d{4}-\d{2}-\d{2})([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}(:?\d{2})?))?$/;

/** The moment a text names, or nothing when it names none. */
function read(iso: string): Date | undefined {
  const day = ISO.exec(iso)?.[1];
  if (!day) return undefined;
  const at = new Date(iso);
  const midnight = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(at.getTime()) || Number.isNaN(midnight.getTime())) return undefined;
  return midnight.toISOString().startsWith(day) ? at : undefined;
}

/** The calendar date and clock of a moment in a zone. */
function parts(at: Date, timeZone: string) {
  const fields = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).formatToParts(at);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    fields.find((p) => p.type === type)!.value;
  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    time: `${get("hour")}:${get("minute")}`,
  };
}

function dateText({ year, month, day }: ReturnType<typeof parts>): string {
  const weekday = WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  return `${weekday} ${day} ${MONTHS[month - 1]} ${year}`;
}

/** "SAST", or "GMT-5" where the zone has no short name here. */
function zoneName(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-ZA", {
    timeZoneName: "short",
    timeZone,
  })
    .formatToParts(at)
    .find((p) => p.type === "timeZoneName")!.value;
}

/** A date with no time, from "2027-02-28": the same day for every viewer. */
export function dayText(day: string): string {
  const at = /^\d{4}-\d{2}-\d{2}$/.test(day) ? read(day) : undefined;
  return at ? dateText(parts(at, "UTC")) : INVALID;
}

/** The date alone that a moment falls on in a zone. */
export function dateOf(iso: string, timeZone = "UTC"): string {
  const at = read(iso);
  return at ? dateText(parts(at, timeZone)) : INVALID;
}

/** A moment: date, time and zone. `timeZone` must be one Intl knows. */
export function momentText(iso: string, timeZone = "UTC"): string {
  const at = read(iso);
  if (!at) return INVALID;
  const clock = parts(at, timeZone);
  return `${dateText(clock)}, ${clock.time} ${zoneName(at, timeZone)}`;
}

/** Start to end: one date and "09:00 – 15:00" within a day, both dates otherwise. */
export function rangeText(startIso: string, endIso: string, timeZone = "UTC"): string {
  const [start, end] = [read(startIso), read(endIso)];
  if (start && end) {
    const [from, to] = [parts(start, timeZone), parts(end, timeZone)];
    const [zoneFrom, zoneTo] = [zoneName(start, timeZone), zoneName(end, timeZone)];
    // The clocks changing in between: both zones are said.
    if (dateText(from) === dateText(to) && zoneFrom === zoneTo) {
      return `${dateText(from)}, ${from.time} – ${to.time} ${zoneTo}`;
    }
  }
  return `${momentText(startIso, timeZone)} – ${momentText(endIso, timeZone)}`;
}
