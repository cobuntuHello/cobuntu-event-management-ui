/**
 * Tickets soon (docs/features/tickets-soon.md in the backend): the "Sign-up
 * opens" setting, opening sign-up, the email preview and the interest list.
 * Every call needs the `pricing` capability on the event, the list `guests`.
 */

import type { EventManageClient } from "../client/eventManageClient";

/** The event read's `signup` block (core's signupView + the counts). */
export interface EventSignup {
  opensLater: boolean;
  /** ISO, only while closed with a date set. */
  opensAt: string | null;
  interestList: boolean;
  notifyList: boolean;
  openedAt: string | null;
  /**
   * Price to be announced (docs/features/price-tba.md in the backend): the
   * ticket prices are hidden from everyone but the event's team, and nobody
   * can sign up until the host announces them. Always comes with opensLater.
   * Absent on a backend older than the feature: read as false.
   */
  priceTba?: boolean;
  /** The missing date is what closes sign-up. */
  needsDate?: boolean;
  /**
   * The host agreed to take money before there is a date
   * (docs/features/dateless-signup.md, Release 3). Absent on an older backend.
   */
  undatedTerms?: boolean;
  /** Hosts, once money came in without a date: the last day to set one, and when the event must be over. */
  setDateBy?: string | null;
  endBy?: string | null;
  /** Public: hidden (null) below 5. */
  interestCount?: number | null;
  viewerOnList?: boolean;
  /** Hosts only. */
  interest?: { total: number; thisWeek: number };
}

/** What the window edits: the three choices fold into these two fields. */
export interface SignupDraft {
  opensLater: boolean;
  opensAt: string | null;
  interestList: boolean;
  /** Price to be announced. Turning it on also means opensLater. */
  priceTba?: boolean;
}

export interface InterestEntry {
  email: string;
  /** The account's name when they joined signed in. */
  name: string | null;
  joinedAt: string;
  notifiedAt: string | null;
}

export class SignupApiError extends Error {
  constructor(public status: number, public code: string | null, message: string) {
    super(message);
  }
}

export interface SignupApi {
  /**
   * Saves what is sent and nothing else: the Price window sends only
   * `priceTba`, which leaves when sign-up opens as it is.
   */
  update(draft: Partial<SignupDraft>): Promise<unknown>;
  open(opts: { at?: string | null; notifyList?: boolean }): Promise<{ opened: boolean; scheduledFor: string | null; notified: number }>;
  preview(): Promise<{ from: string; subject: string; html: string }>;
  list(): Promise<{ entries: InterestEntry[]; count: number; thisWeek: number }>;
}

export function signupApi(opts: { client: EventManageClient; communityTag: string; eventId: string }): SignupApi {
  const params = { communityTag: opts.communityTag, eventId: opts.eventId };
  async function call<T>(op: "signup.update" | "signup.open" | "signup.preview" | "signup.interestList", body?: unknown): Promise<T> {
    const res = await opts.client.fetch(op, params, body === undefined ? {} : { body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new SignupApiError(res.status, data?.code ?? null, data?.error || "Something went wrong. Try again.");
    return data as T;
  }
  return {
    update: (draft) => call("signup.update", draft),
    open: ({ at, notifyList }) => call("signup.open", { ...(at ? { at } : {}), ...(notifyList === false ? { notifyList: false } : {}) }),
    preview: () => call("signup.preview", {}),
    list: () => call("signup.interestList"),
  };
}

/** Which of the window's three choices a draft is. */
export type SignupChoice = "now" | "date" | "manual";

export function choiceOf(d: Pick<SignupDraft, "opensLater" | "opensAt">): SignupChoice {
  return !d.opensLater ? "now" : d.opensAt ? "date" : "manual";
}
