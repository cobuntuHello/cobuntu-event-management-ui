import { eventDateLocale } from "./helpers";

/**
 * The facts the manage header shows under the title: when, and where.
 *
 * Kept out of the header component so the header stays a dumb renderer the
 * apps can feed themselves, and so the rules (multi-day, several locations,
 * online) are testable without rendering anything.
 */

export interface HeaderPlace {
  kind: "PHYSICAL" | "ONLINE";
  /** The address, or the empty string for an online place (the header says "Online"). */
  label: string;
}

/**
 * When, in the pieces the header's date tile draws: the month and day on the
 * tile, then two lines beside it ("Sunday, November 29" over "5:00–6:00 PM").
 */
export interface HeaderWhen {
  month: string;
  day: string;
  primary: string;
  secondary: string | null;
}

export interface HeaderMeta {
  /** The one-line form, for an app that draws when itself. */
  when: string | null;
  /** The tile form. Absent (an app's own meta): the header draws `when` beside a clock. */
  date?: HeaderWhen | null;
  places: HeaderPlace[];
  /**
   * The day it ended, beside the header's "Ended" ("3 Nov 2026"), in the host's
   * language and the event's own time zone. Null until the end has passed.
   */
  endedOn?: string | null;
}

function validDate(v: unknown): Date | null {
  if (typeof v !== "string" && !(v instanceof Date)) return null;
  const d = new Date(v as string);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * "Sun 13 Dec · 09:00–11:00" on one day; "Sun 13 Dec, 09:00 – Mon 14 Dec, 11:00"
 * across days. In the host's language and its own clock (English says 9:00 AM),
 * and in the event's own time zone when the payload names one (a Lisbon event
 * read from New York is still at 09:00). With no hour yet (`noHour`), the days
 * alone: "Sun 13 Dec", "Sun 13 Dec – Mon 14 Dec".
 */
export function formatEventWhen(start: unknown, end?: unknown, timeZone?: string | null, noHour = false): string | null {
  const s = validDate(start);
  if (!s) return null;
  const e = validDate(end);
  const locale = eventDateLocale();
  const tz = typeof timeZone === "string" && timeZone ? timeZone : undefined;
  const day = (d: Date) =>
    new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", timeZone: tz })
      .format(d)
      .replace(/,/g, "");
  const time = (d: Date) => new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: tz }).format(d);
  const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: tz }).format(d);

  if (noHour) return !e || dayKey(s) === dayKey(e) ? day(s) : `${day(s)} – ${day(e)}`;
  if (!e) return `${day(s)} · ${time(s)}`;
  if (dayKey(s) === dayKey(e)) return `${day(s)} · ${time(s)}–${time(e)}`;
  return `${day(s)}, ${time(s)} – ${day(e)}, ${time(e)}`;
}

/**
 * The same moment as formatEventWhen, in the date tile's pieces: "NOV" and
 * "29" on the tile, "Sunday, November 29" and "5:00–6:00 PM" beside it. Across
 * days the second line carries the end: "9:00 AM – Mon 14 Dec, 11:00 AM".
 * Same language, clock, time zone and `noHour` rules as formatEventWhen.
 */
export function eventWhenParts(start: unknown, end?: unknown, timeZone?: string | null, noHour = false): HeaderWhen | null {
  const s = validDate(start);
  if (!s) return null;
  const e = validDate(end);
  const locale = eventDateLocale();
  const tz = typeof timeZone === "string" && timeZone ? timeZone : undefined;
  const fmt = (o: Intl.DateTimeFormatOptions) => (d: Date) => new Intl.DateTimeFormat(locale, { ...o, timeZone: tz }).format(d);
  const time = fmt({ hour: "numeric", minute: "2-digit" });
  const shortDay = (d: Date) => fmt({ weekday: "short", day: "numeric", month: "short" })(d).replace(/,/g, "");
  const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: tz }).format(d);
  const month = fmt({ month: "short" })(s).replace(/\.$/, "").toLocaleUpperCase(locale);
  const secondary = noHour ? (e && dayKey(s) !== dayKey(e) ? `– ${shortDay(e)}` : null) : !e ? time(s) : dayKey(s) === dayKey(e) ? `${time(s)}–${time(e)}` : `${time(s)} – ${shortDay(e)}, ${time(e)}`;
  return {
    month,
    day: fmt({ day: "numeric" })(s),
    primary: fmt({ weekday: "long", day: "numeric", month: "long" })(s),
    secondary,
  };
}

/**
 * Every place the event happens, the primary one first: `locations[]` when the
 * payload has it, else the legacy flat fields (one address, one online URL).
 */
export function eventPlaces(event: any): HeaderPlace[] {
  const rows: any[] = Array.isArray(event?.locations) ? event.locations : [];
  if (rows.length > 0) {
    return [...rows]
      .sort((a, b) => Number(!!b?.isPrimary) - Number(!!a?.isPrimary))
      .map((l): HeaderPlace | null => {
        if (l?.kind === "ONLINE") return { kind: "ONLINE", label: "" };
        const address = typeof l?.address === "string" ? l.address.trim() : "";
        return address ? { kind: "PHYSICAL", label: address } : null;
      })
      .filter((p): p is HeaderPlace => !!p);
  }
  const out: HeaderPlace[] = [];
  const address = typeof event?.physicalLocation === "string" ? event.physicalLocation.trim() : "";
  if (address) out.push({ kind: "PHYSICAL", label: address });
  if (typeof event?.onlineUrl === "string" && event.onlineUrl.trim()) out.push({ kind: "ONLINE", label: "" });
  return out;
}

export function eventHeaderMeta(event: any, now: Date = new Date()): HeaderMeta {
  const tz = event?.timezone ?? event?.timeZone ?? null;
  const noHour = event?.timeToBeAnnounced === true;
  return {
    when: formatEventWhen(event?.startDate, event?.endDate, tz, noHour),
    date: eventWhenParts(event?.startDate, event?.endDate, tz, noHour),
    places: eventPlaces(event),
    endedOn: formatEndedOn(event?.endDate, tz, now),
  };
}

/** "3 Nov 2026": the day an event ended, or null while it has not. */
export function formatEndedOn(end: unknown, timeZone?: string | null, now: Date = new Date()): string | null {
  const e = validDate(end);
  if (!e || e >= now) return null;
  try {
    return new Intl.DateTimeFormat(eventDateLocale(), { day: "numeric", month: "short", year: "numeric", timeZone: timeZone || undefined }).format(e);
  } catch {
    return new Intl.DateTimeFormat(eventDateLocale(), { day: "numeric", month: "short", year: "numeric" }).format(e);
  }
}

/**
 * An address as the place tile's two lines: the venue, then the rest
 * ("Impact Hub Lisboa" over "Penha de França"). One part only: one line.
 */
export function splitPlace(label: string): { primary: string; secondary: string | null } {
  const at = label.indexOf(",");
  if (at <= 0) return { primary: label, secondary: null };
  const rest = label.slice(at + 1).trim();
  return { primary: label.slice(0, at).trim(), secondary: rest || null };
}
