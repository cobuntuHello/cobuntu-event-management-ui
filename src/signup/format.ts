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

/** The new event's default: sign-up opens with the event, as today. */
export const SIGNUP_DEFAULT: SignupDraft = { opensLater: false, opensAt: null, interestList: true };
