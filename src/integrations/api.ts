import * as React from "react";
import { useEventManagementConfig } from "../config";

/*
 * The Integrations tab's calls. The response shapes are the backend's
 * (domains/events/modules/event-integrations/types.ts; the plan is
 * docs/features/event-integrations-tab.md in the backend repo).
 */

export type TabPlatform = "luma" | "shotgun";
export type CopyState = "linked" | "kept_off" | "on_publish" | "off" | "started" | "elsewhere";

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
  const config = useEventManagementConfig();
  // Through a ref: a host that writes authHeaders inline hands a new function
  // on every render, which would rebuild the client and refetch forever.
  const ref = React.useRef(config);
  ref.current = config;

  return React.useMemo(() => {
    const call = async <T,>(method: string, path: string, body?: unknown): Promise<T> => {
      const c = ref.current;
      const res = await fetch(`${c.apiBaseUrl ?? ""}${path}`, {
        method,
        headers: { "Content-Type": "application/json", ...c.authHeaders() },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const data = (await res.json().catch(() => ({}))) as any;
      if (!res.ok) throw new IntegrationsApiError(res.status, data?.code ?? "FAILED", data?.error ?? "");
      return data as T;
    };
    const tag = encodeURIComponent(communityTag);
    const tab = `/api/communities/${tag}/events/${encodeURIComponent(eventId)}/integrations`;
    const platforms = `/api/communities/${tag}/event-platforms`;
    const me = "/api/users/me/integrations";

    return {
      view: () => call<TabView>("GET", tab),
      connectLuma: (apiKey: string) => call<{ accountName: string | null }>("POST", `${tab}/luma/connect`, { apiKey }),
      setScope: (scope: "all" | "chosen") => call("PUT", `${tab}/luma/scope`, { scope }),
      createPreview: () => call<CreatePreview>("GET", `${tab}/luma/create-preview`),
      createOnLuma: () => call<{ outcome: "linked" | "on_publish" }>("POST", `${tab}/luma/create`, {}),
      keepOff: (keptOff: boolean) => call("POST", `${tab}/luma/keep-off`, { keptOff }),
      candidates: () => call<{ events: LinkCandidate[] }>("GET", `${tab}/luma/candidates`),
      candidate: (externalId: string) => call<CandidateDetail>("GET", `${tab}/luma/candidates/${encodeURIComponent(externalId)}`),
      link: (externalId: string, matches: Array<{ ticketTypeId: string; tierId: string }>) =>
        call("POST", `${tab}/luma/link`, { externalId, matches }),
      unlink: () => call("POST", `${tab}/luma/unlink`, {}),
      setDetails: (platform: TabPlatform, paused: boolean) => call("POST", `${tab}/${platform}/details`, { paused }),
      check: (platform: TabPlatform) => call("POST", `${tab}/${platform}/check`, {}),
      history: (platform: TabPlatform) => call<{ entries: HistoryEntry[] }>("GET", `${tab}/${platform}/history`),

      // Shotgun and Google Calendar are connected on the account itself: the
      // community's own routes, or the signed-in person's.
      shotgunPreview: (owner: "community" | "user", creds: { organizerId: string; key: string }) =>
        call<{ organizerName: string | null; events: ShotgunNight[] }>(
          "POST", owner === "community" ? `${platforms}/shotgun/preview` : `${me}/shotgun/preview`, creds),
      connectShotgun: (owner: "community" | "user", creds: { organizerId: string; key: string }, settings: Record<string, unknown>) =>
        call("POST", owner === "community" ? `${platforms}/shotgun` : `${me}/shotgun`, { ...creds, settings }),
      startGoogle: (which: "house" | "mine", returnPath: string, from: "app" | "admin") =>
        which === "house"
          ? call<{ authUrl: string }>("POST", `${platforms}/google-calendar/start`, { returnPath, from })
          : call<{ authUrl: string }>("POST", `${me}/google-calendar/start`, { communityTag, returnPath, from }),
      confirmGoogle: (which: "house" | "mine", code: string, state: string) =>
        call("POST", which === "house" ? `${platforms}/google-calendar/confirm` : `${me}/google-calendar/confirm`, { code, state }),
    };
  }, [communityTag, eventId]);
}

export type IntegrationsApi = ReturnType<typeof useIntegrationsApi>;
