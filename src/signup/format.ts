import type { SignupDraft } from "./api";

/** The page's language (the app sets <html lang>), as EventCurrencyWindow reads it. */
function pageLang(): string {
  return typeof document !== "undefined" && document.documentElement.lang ? document.documentElement.lang : "en";
}

/** "Fri 23 Jan, 18:00" in the page's language and the event's zone. */
export function formatOpensAt(iso: string, timeZone?: string | null): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(pageLang(), {
      weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false,
      ...(timeZone ? { timeZone } : {}),
    }).format(d);
  } catch {
    return d.toLocaleString();
  }
}

/** "12 March 2027" in the page's language and the event's zone. */
export function formatDay(iso: string, timeZone?: string | null): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const style = { day: "numeric", month: "long", year: "numeric" } as const;
  try {
    return new Intl.DateTimeFormat(pageLang(), { ...style, ...(timeZone ? { timeZone } : {}) }).format(d);
  } catch {
    return new Intl.DateTimeFormat("en", style).format(d);
  }
}

/** The new event's default: sign-up opens with the event, as today. */
export const SIGNUP_DEFAULT: SignupDraft = { opensLater: false, opensAt: null, interestList: true, priceTba: false };

/**
 * Turning "Price to be announced" on or off in the wizard. On: sign-up
 * waits (keeping a chosen date). Off: the timing stays as the host left it,
 * as the Price window on Manage does.
 */
export function withPriceTba(d: SignupDraft, on: boolean): SignupDraft {
  return on ? { ...d, priceTba: true, opensLater: true } : { ...d, priceTba: false };
}
