/**
 * Door check-in on the manage page (T-516; the backend's
 * docs/features/door-check-in.md). Pure helpers: no React, no fetch.
 */

/** Where the event is in its life, for the door. */
export type DoorPhase = "before" | "day" | "after";

/**
 * "before": not the event day yet. "day": from midnight of the start day (in
 * the event's time zone) until the event ends. "after": ended. With no end
 * date, the day of the start counts as the event (until its midnight).
 */
export function doorPhase(
  event: { startDate?: string | Date | null; endDate?: string | Date | null; timezone?: string | null },
  now: Date = new Date(),
): DoorPhase {
  const start = event.startDate ? new Date(event.startDate) : null;
  const end = event.endDate ? new Date(event.endDate) : null;
  if (end && now.getTime() > end.getTime()) return "after";
  if (!start) return "before";
  const tz = event.timezone || undefined;
  const dayOf = (d: Date) => {
    try {
      return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
    } catch {
      return d.toISOString().slice(0, 10);
    }
  };
  if (now.getTime() >= start.getTime()) {
    // Started and no end: the start's day is the event.
    if (!end && dayOf(now) !== dayOf(start)) return "after";
    return "day";
  }
  return dayOf(now) === dayOf(start) ? "day" : "before";
}

/** A ticket's check-in as the attendee list carries it (normalizeAttendees.checkIn). */
export interface CheckIn {
  at: string;
  by: string | null;
  source: "LIST" | "SCAN" | "LUMA";
  late: boolean;
}

/** The attendee rows the door works with: live (approved) tickets only. */
export function liveTickets<T extends { status?: string }>(attendees: T[]): T[] {
  return attendees.filter((a) => !a.status || a.status === "APPROVED");
}

export function isIn(a: { checkIn?: CheckIn | null }): boolean {
  return !!a.checkIn;
}

/**
 * The buyer a ticket belongs to: its holder for an own place, the purchaser
 * for a companion (the same key Attendees' By buyer grouping uses).
 */
export function buyerKeyOf(a: {
  id: string;
  type?: string;
  user?: { id?: string | null } | null;
  email?: string | null;
  companion?: boolean;
  purchaserUserId?: string | null;
  purchaserEmail?: string | null;
}): string {
  if (a.companion) {
    if (a.purchaserUserId) return `u:${a.purchaserUserId}`;
    if (a.purchaserEmail) return `e:${a.purchaserEmail.toLowerCase()}`;
    return `a:${a.id}`;
  }
  if (a.type === "user" && a.user?.id) return `u:${a.user.id}`;
  if (a.email) return `e:${a.email.toLowerCase()}`;
  return `a:${a.id}`;
}

export interface DoorGroup<T> {
  key: string;
  /** The buyer's own ticket when they hold one, else the first ticket. */
  lead: T;
  tickets: T[];
  inCount: number;
}

/** Tickets grouped by buyer, lead first, in the list's order. */
export function groupByBuyer<T extends { id: string; companion?: boolean; checkIn?: CheckIn | null }>(
  tickets: T[],
  keyOf: (t: T) => string,
): DoorGroup<T>[] {
  const map = new Map<string, T[]>();
  for (const t of tickets) {
    const k = keyOf(t);
    const list = map.get(k);
    if (list) list.push(t); else map.set(k, [t]);
  }
  return [...map.entries()].map(([key, list]) => {
    const own = list.find((t) => !t.companion);
    const ordered = own ? [own, ...list.filter((t) => t !== own)] : list;
    return { key, lead: ordered[0], tickets: ordered, inCount: ordered.filter(isIn).length };
  });
}

/** Search a door list by name or email, accents and case ignored. */
export function matchesSearch(a: { name?: string | null; email?: string | null }, q: string): boolean {
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const needle = norm(q.trim());
  if (!needle) return true;
  return norm(`${a.name ?? ""} ${a.email ?? ""}`).includes(needle);
}

/** "21:06" in the event's time zone. */
export function timeOf(at: string | Date, timezone?: string | null, locale = "en-GB"): string {
  const d = new Date(at);
  try {
    return new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", timeZone: timezone || undefined }).format(d);
  } catch {
    return d.toISOString().slice(11, 16);
  }
}
