/**
 * A ticket's own limit ("Places"), as the editor stores it and the server
 * reads it.
 *
 * The draft keeps it as a string: "" is Unlimited, any digits are Limited.
 * "0" is a real limit (T-449): a host can stop a ticket from selling without
 * deleting or unpublishing it, and the server answers it as sold out. So 0 must
 * never be read as "no limit". The old checks (`capacity > 0`, `|| undefined`,
 * `cap ? ... : null` on a number) all did, which turned a sold-out ticket into
 * an unlimited one on the next save.
 */

/** "" (or blank / not a number) is no limit; "0" is a limit of 0. */
export function parseCapacity(raw: string | null | undefined): number | null {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (s === "") return null;
  const n = parseInt(s, 10);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** What a create or update body carries: null for Unlimited, the number (0 included) otherwise. */
export function capacityToSend(raw: string | null | undefined): number | null {
  return parseCapacity(raw);
}

/** A limited ticket with no places left: its limit is at or below what it has sold. */
export function isSoldOutByLimit(raw: string | null | undefined, sold = 0): boolean {
  const cap = parseCapacity(raw);
  return cap != null && cap <= sold;
}

type T = (key: string, values?: Record<string, number>) => string;

/**
 * The "how many" line on a ticket row of the Tickets step (namespace
 * eventsUi.manageUi.eventForm): "Unlimited", "40 spots", "Up to 26 of the
 * event's 30", and for a limit of 0 "0 left, sold out" rather than "Unlimited".
 */
export function ticketLimitLabel(raw: string | null | undefined, eventCapacity: number | null, tf: T): string {
  const cap = parseCapacity(raw);
  if (cap === 0) return tf("soldOutZero");
  if (eventCapacity != null && Number.isFinite(eventCapacity)) {
    return cap != null
      ? tf("spotsOfEvent", { count: Math.min(cap, eventCapacity), total: eventCapacity })
      : tf("anyOfEvent", { total: eventCapacity });
  }
  return cap != null ? tf("spots", { count: cap }) : tf("unlimited");
}
