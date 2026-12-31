import * as React from "react";
import { useEventManageClient } from "../config";
import type { HttpMethod } from "../client/eventManageClient";

/*
 * The Integrations tab's calls. The response shapes are the backend's
 * (domains/events/modules/event-integrations/types.ts; the plan is
 * docs/features/event-integrations-tab.md in the backend repo).
 */

export type TabPlatform = "luma" | "shotgun";
export type CopyState = "linked" | "kept_off" | "on_publish" | "off" | "no_hour" | "started" | "elsewhere";

export interface AccountView {
  accountName: string | null;
  status: string;
  lastError: string | null;
  lastCheckedAt: string | null;
  scope?: "all" | "chosen";
}

export interface LinkView {
  externalId: string;
  url: string | null;
  bornOn: "cobuntu" | "platform";
  coHosted: boolean;
  detailsPaused: boolean;
  pausedAt: string | null;
  lastSyncedAt: string | null;
  seatsLeft: number | null;
}

export interface CalendarView {
  connected: boolean;
  accountName: string | null;
  calendarName: string | null;
  status: string | null;
  entry: "in" | "removed" | "none";
}

export interface TicketLine {
  typeId: string | null;
  name: string;
  priceMinor: number | null;
  sold: number;
  salesMinor: number | null;
}

export interface TabView {
  owner: { kind: "community" | "user"; name: string };
  viewer: { canManage: boolean };
  event: { name: string; started: boolean; published: boolean };
  currency: string;
  capacity: { limit: number | null; limitFrom: "cobuntu" | "platform" | null; taken: number; left: number | null };
  cobuntu: { sold: number; salesMinor: number | null };
  luma: {
    account: AccountView | null;
    state: CopyState | null;
    link: LinkView | null;
    sales: {
      tickets: number;
      refundedTickets: number;
      salesMinor: number | null;
      refundedMinor: number | null;
      currency: string | null;
      lines: TicketLine[];
    } | null;
  };
  shotgun: {
    account: AccountView | null;
    link: LinkView | null;
    waves?: Array<{ tierId: string; name: string; priceMinor: number; sold: number; state: "sold_out" | "on_sale" | "next" }>;
  };
  calendars: { house: CalendarView | null; mine: CalendarView };
}

export interface LinkCandidate {
  externalId: string;
  name: string;
  startAt: string | null;
  url: string | null;
  sameNight: boolean;
  linkedEventName: string | null;
}

export interface CandidateDetail {
  externalId: string;
  name: string;
  startAt: string | null;
  guests: number;
  ticketTypes: Array<{ id: string; name: string; priceMinor: number | null; sold: number; suggestedTierId: string | null }>;
  tiers: Array<{ id: string; name: string; priceMinor: number }>;
}

export interface CreatePreview {
  tickets: Array<{ name: string; capacity: number | null; priceMinor: number; currency: string }>;
  /** An event with a similar name that night, which creating would duplicate. */
  sameNight: Array<{ name: string; where: "luma" | "cobuntu" }>;
}

export interface HistoryEntry {
  id: string;
  kind: string;
  detail: Record<string, unknown> | null;
  createdAt: string;
}

export interface ShotgunNight {
  id: string;
  name: string;
  startTime: string | null;
  published: boolean;
  cancelled: boolean;
  importedEventId: string | null;
}

export class IntegrationsApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
    this.name = "IntegrationsApiError";
  }
}

export function useIntegrationsApi(communityTag: string, eventId: string) {
  // Through a ref: a host that writes authHeaders inline hands a new function
  // on every render, which would rebuild the API and refetch forever.
  const client = useEventManageClient();
  const ref = React.useRef(client);
  ref.current = client;

  return React.useMemo(() => {
    /*
     * Every call names its operation, so the same tab runs on the Cobuntu app
     * (its own routes) and on a partner site (the v1 contract). Connecting an
     * account (Shotgun, Google Calendar) has no partner route: there it
     * answers NOT_SUPPORTED, which the tab shows as "connect it in Cobuntu".
     */
    type Op = "integrations.tab" | "integrations.communityPlatforms" | "integrations.myAccount";
    const call = async <T,>(op: Op, method: HttpMethod, path: string, body?: unknown): Promise<T> => {
      const res = await ref.current.fetch(op, { communityTag, eventId, path }, {
        method,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const data = (await res.json().catch(() => ({}))) as any;
      if (!res.ok) throw new IntegrationsApiError(res.status, data?.code ?? "FAILED", data?.error ?? "");
      return data as T;
    };
    const tab = <T,>(method: HttpMethod, path: string, body?: unknown) => call<T>("integrations.tab", method, path, body);
    const account = <T,>(owner: "community" | "user", method: HttpMethod, path: string, body?: unknown) =>
      call<T>(owner === "community" ? "integrations.communityPlatforms" : "integrations.myAccount", method, path, body);

    return {
      view: () => tab<TabView>("GET", ""),
      connectLuma: (apiKey: string) => tab<{ accountName: string | null }>("POST", "/luma/connect", { apiKey }),
      setScope: (scope: "all" | "chosen") => tab("PUT", "/luma/scope", { scope }),
      createPreview: () => tab<CreatePreview>("GET", "/luma/create-preview"),
      createOnLuma: () => tab<{ outcome: "linked" | "on_publish" }>("POST", "/luma/create", {}),
      keepOff: (keptOff: boolean) => tab("POST", "/luma/keep-off", { keptOff }),
      candidates: () => tab<{ events: LinkCandidate[] }>("GET", "/luma/candidates"),
      candidate: (externalId: string) => tab<CandidateDetail>("GET", `/luma/candidates/${encodeURIComponent(externalId)}`),
      link: (externalId: string, matches: Array<{ ticketTypeId: string; tierId: string }>) =>
        tab("POST", "/luma/link", { externalId, matches }),
      unlink: () => tab("POST", "/luma/unlink", {}),
      setDetails: (platform: TabPlatform, paused: boolean) => tab("POST", `/${platform}/details`, { paused }),
      check: (platform: TabPlatform) => tab("POST", `/${platform}/check`, {}),
      history: (platform: TabPlatform) => tab<{ entries: HistoryEntry[] }>("GET", `/${platform}/history`),

      // Shotgun and Google Calendar are connected on the account itself: the
      // community's own routes, or the signed-in person's.
      shotgunPreview: (owner: "community" | "user", creds: { organizerId: string; key: string }) =>
        account<{ organizerName: string | null; events: ShotgunNight[] }>(owner, "POST", "/shotgun/preview", creds),
      connectShotgun: (owner: "community" | "user", creds: { organizerId: string; key: string }, settings: Record<string, unknown>) =>
        account(owner, "POST", "/shotgun", { ...creds, settings }),
      startGoogle: (which: "house" | "mine", returnPath: string, from: "app" | "admin") =>
        which === "house"
          ? account<{ authUrl: string }>("community", "POST", "/google-calendar/start", { returnPath, from })
          : account<{ authUrl: string }>("user", "POST", "/google-calendar/start", { communityTag, returnPath, from }),
      confirmGoogle: (which: "house" | "mine", code: string, state: string) =>
        account(which === "house" ? "community" : "user", "POST", "/google-calendar/confirm", { code, state }),
    };
  }, [communityTag, eventId]);
}

export type IntegrationsApi = ReturnType<typeof useIntegrationsApi>;
