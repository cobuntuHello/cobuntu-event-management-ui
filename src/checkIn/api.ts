/**
 * The door's calls (core's check-in module, docs/features/door-check-in.md).
 * Every route needs the `checkin` capability on the event. The client picks
 * the app's routes or a partner site's v1 contract.
 */

import type { EventManageClient } from "../client/eventManageClient";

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
  client: EventManageClient;
  communityTag: string;
  eventId: string;
}): CheckInApi {
  const params = { communityTag: opts.communityTag, eventId: opts.eventId };
  async function call<T>(op: "checkIn.summary" | "checkIn.checkIn" | "checkIn.undo" | "checkIn.scan", body?: unknown): Promise<T> {
    const res = await opts.client.fetch(op, params, body === undefined ? {} : { body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new CheckInApiError(res.status, data?.code ?? null, data?.error || "Something went wrong. Try again.");
    return data as T;
  }
  return {
    summary: () => call("checkIn.summary"),
    checkIn: (attendanceIds) => call("checkIn.checkIn", { attendanceIds }),
    undo: (attendanceIds) => call("checkIn.undo", { attendanceIds }),
    scan: (code) => call("checkIn.scan", { code }),
  };
}
