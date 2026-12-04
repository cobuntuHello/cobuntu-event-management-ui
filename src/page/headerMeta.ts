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

export interface HeaderMeta {
  when: string | null;
  places: HeaderPlace[];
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
 * read from New York is still at 09:00).
 */
export function formatEventWhen(start: unknown, end?: unknown, timeZone?: string | null): string | null {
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

  if (!e) return `${day(s)} · ${time(s)}`;
  if (dayKey(s) === dayKey(e)) return `${day(s)} · ${time(s)}–${time(e)}`;
  return `${day(s)}, ${time(s)} – ${day(e)}, ${time(e)}`;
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

export function eventHeaderMeta(event: any): HeaderMeta {
  return {
    when: formatEventWhen(event?.startDate, event?.endDate, event?.timezone ?? event?.timeZone ?? null),
    places: eventPlaces(event),
  };
}
