/**
 * The door's calls (core's check-in module, docs/features/door-check-in.md).
 * Every route needs the `checkin` capability on the event.
 */

export interface CheckInSummary {
  tickets: number;
  checkedIn: number;
  toCome: number;
  startDate: string | null;
  endDate: string | null;
  ended: boolean;
}

export interface ScanTicket {
  attendanceId: string;
  name: string;
  tierName: string | null;
  companion: boolean;
}

export type ScanResult = { summary: CheckInSummary } & (
  | { result: "CHECKED_IN"; ticket: ScanTicket; checkedInAt: string; buyerToCome: ScanTicket[] }
  | { result: "ALREADY_IN"; ticket: ScanTicket; checkedInAt: string; checkedInByName: string | null; source: "LIST" | "SCAN" | "LUMA"; buyerToCome: ScanTicket[] }
  | { result: "CANCELLED"; ticket: ScanTicket; refunded: boolean }
  | { result: "PENDING"; ticket: ScanTicket }
  | { result: "OTHER_EVENT"; event: { id: string; title: string; startDate: string | null } }
  | { result: "NOT_FOUND" }
);

export class CheckInApiError extends Error {
  constructor(public status: number, public code: string | null, message: string) {
    super(message);
  }
}

export interface CheckInApi {
  summary(): Promise<CheckInSummary>;
  checkIn(attendanceIds: string[]): Promise<{ checkedIn: string[]; alreadyIn: string[]; at: string; summary: CheckInSummary }>;
  undo(attendanceIds: string[]): Promise<{ undone: string[]; summary: CheckInSummary }>;
  scan(code: string): Promise<ScanResult>;
}

export function checkInApi(opts: {
  apiBaseUrl: string;
  authHeaders: () => Record<string, string>;
  communityTag: string;
  eventId: string;
  fetchImpl?: typeof fetch;
}): CheckInApi {
  const f = opts.fetchImpl ?? fetch;
  const base = `${opts.apiBaseUrl}/api/communities/${encodeURIComponent(opts.communityTag)}/events/${encodeURIComponent(opts.eventId)}/check-in`;
  async function call<T>(path: string, body?: unknown): Promise<T> {
    const res = await f(`${base}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...opts.authHeaders() },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new CheckInApiError(res.status, data?.code ?? null, data?.error || "Something went wrong. Try again.");
    return data as T;
  }
  return {
    summary: () => call("/summary"),
    checkIn: (attendanceIds) => call("", { attendanceIds }),
    undo: (attendanceIds) => call("/undo", { attendanceIds }),
    scan: (code) => call("/scan", { code }),
  };
}
