"use client";

import * as React from "react";
import { useEventManagementConfig } from "../config";
import { useIntegrationsApi, IntegrationsApiError, type TabPlatform, type TabView } from "./api";
import { IntegrationsOverview } from "./IntegrationsOverview";
import { Slide } from "./Slide";
import { ConnectLumaWindow, CreateOnLumaWindow, HistoryWindow, LinkLumaWindow, StopDetailsWindow, UnlinkWindow } from "./lumaWindows";
import { ConnectGoogleWindow, ConnectShotgunWindow, GoogleResultWindow, type GoogleWhich } from "./otherWindows";
import { LumaPage, ShotgunPage } from "./PlatformPages";
import { Btn, FILL, SOFT } from "./ui";
import { useErrorText, useT } from "./windowBits";

export interface IntegrationsTabProps {
  event: { id: string };
  communityTag: string;
  showToast: (msg: string) => void;
  /** "All 14 in Attendees". */
  onOpenAttendees: () => void;
}

type Open =
  | { kind: "connectLuma" | "replaceKey" | "createOnLuma" | "linkLuma" | "unlink" | "connectShotgun" }
  | { kind: "stopDetails" | "history"; platform: TabPlatform }
  | { kind: "google"; which: GoogleWhich }
  | { kind: "googleResult"; which: GoogleWhich; result: "connected" | "permission" | { error: string } };

const GOOGLE_PARAMS = ["gcal_code", "gcal_state", "gcal_error", "gcal_for"];

/** The address to come back to after Google: this tab, saying which calendar. */
function returnPath(which: GoogleWhich): string {
  const url = new URL(window.location.href);
  for (const k of GOOGLE_PARAMS) url.searchParams.delete(k);
  url.searchParams.set("view", "integrations");
  url.searchParams.set("gcal_for", which);
  return `${url.pathname}${url.search}`;
}

/**
 * The manage page's Integrations tab: this event on Luma, Shotgun and Google
 * Calendar. The accounts belong to whoever owns the event; the backend decides
 * who may change them and who sees money (`viewer.canManage`).
 */
export function IntegrationsTab({ event, communityTag, showToast, onOpenAttendees }: IntegrationsTabProps) {
  const t = useT();
  const config = useEventManagementConfig();
  const errorText = useErrorText();
  const api = useIntegrationsApi(communityTag, event.id);
  const [view, setView] = React.useState<TabView | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [page, setPage] = React.useState<TabPlatform | null>(null);
  const [open, setOpen] = React.useState<Open | null>(null);
  const [checking, setChecking] = React.useState(false);
  const returned = React.useRef(false);
  const surface = config.integrationsSurface ?? "app";

  const reload = React.useCallback(async () => {
    const next = await api.view();
    setView(next);
    setFailed(false);
  }, [api]);

  const load = React.useCallback(() => {
    setFailed(false);
    reload().catch(() => setFailed(true));
  }, [reload]);

  React.useEffect(() => { load(); }, [load]);

  // Back from Google: take the one-time code out of the address at once (a
  // refresh must not replay it), then confirm it under this session.
  React.useEffect(() => {
    if (returned.current) return;
    const url = new URL(window.location.href);
    const code = url.searchParams.get("gcal_code");
    const state = url.searchParams.get("gcal_state");
    const refused = url.searchParams.get("gcal_error");
    const which: GoogleWhich = url.searchParams.get("gcal_for") === "house" ? "house" : "mine";
    if (!refused && (!code || !state)) return;
    returned.current = true;
    for (const k of GOOGLE_PARAMS) url.searchParams.delete(k);
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    if (refused) {
      setOpen({ kind: "googleResult", which, result: { error: t("googleCancelled") } });
      return;
    }
    void (async () => {
      try {
        await api.confirmGoogle(which, code!, state!);
        setOpen({ kind: "googleResult", which, result: "connected" });
        await reload();
      } catch (err) {
        const denied = err instanceof IntegrationsApiError && err.code === "SCOPE_DENIED";
        setOpen({ kind: "googleResult", which, result: denied ? "permission" : { error: errorText(err) } });
      }
    })();
  }, [api, reload, errorText, t]);

  const attempt = async (job: () => Promise<unknown>) => {
    try {
      await job();
      await reload();
    } catch (err) {
      showToast(errorText(err));
    }
  };

  if (!view) {
    return failed ? (
      <div className="flex flex-col items-start gap-3">
        <p className="text-[14px]" style={{ color: SOFT }}>{t("loadFailed")}</p>
        <Btn onClick={load}>{t("retry")}</Btn>
      </div>
    ) : (
      <div aria-busy="true" className="flex flex-col gap-4">
        {[200, 84, 120].map((h) => <div key={h} className="animate-pulse rounded-2xl" style={{ height: h, background: FILL }} />)}
      </div>
    );
  }

  const settingsUrl = (platform?: TabPlatform) =>
    view.viewer.canManage
      ? config.integrationsSettingsUrl?.({ ownerKind: view.owner.kind, communityTag, platform }) ?? null
      : null;

  const checkNow = async (platform: TabPlatform) => {
    setChecking(true);
    await attempt(() => api.check(platform));
    setChecking(false);
  };

  const close = () => setOpen(null);
  const shared = { api, view, onClose: close, reload };
  const pageActions = (platform: TabPlatform) => ({
    back: () => setPage(null),
    checkNow: () => { void checkNow(platform); },
    checking,
    setDetails: (on: boolean) => {
      // Stopping is asked first; starting again is not a thing to confirm.
      if (!on) setOpen({ kind: "stopDetails", platform });
      else void attempt(() => api.setDetails(platform, false));
    },
    history: () => setOpen({ kind: "history", platform }),
    unlink: () => setOpen({ kind: "unlink" }),
    replaceKey: () => setOpen({ kind: "replaceKey" }),
    manageUrl: settingsUrl(platform),
    openAttendees: onOpenAttendees,
  });

  const startGoogle = async (which: GoogleWhich) => {
    const { authUrl } = await api.startGoogle(which, returnPath(which), surface);
    window.location.assign(authUrl);
  };

  const shown = (page === "luma" && view.luma.link) || (page === "shotgun" && view.shotgun.link) ? page : null;

  return (
    <>
      <Slide pageKey={shown ?? "overview"} from={shown ? "right" : "left"}>
      {page === "luma" && view.luma.link ? (
        <LumaPage view={view} actions={pageActions("luma")} />
      ) : page === "shotgun" && view.shotgun.link ? (
        <ShotgunPage view={view} actions={pageActions("shotgun")} />
      ) : (
        <IntegrationsOverview
          view={view}
          actions={{
            openPlatform: setPage,
            connectLuma: () => setOpen({ kind: "connectLuma" }),
            replaceKey: () => setOpen({ kind: "replaceKey" }),
            createOnLuma: () => setOpen({ kind: "createOnLuma" }),
            linkLuma: () => setOpen({ kind: "linkLuma" }),
            keepOff: () => { void attempt(() => api.keepOff(true)); },
            connectShotgun: () => setOpen({ kind: "connectShotgun" }),
            connectGoogle: (which) => setOpen({ kind: "google", which }),
            manageUrl: settingsUrl(),
          }}
        />
      )}
      </Slide>

      {open?.kind === "connectLuma" ? <ConnectLumaWindow {...shared} /> : null}
      {open?.kind === "replaceKey" ? <ConnectLumaWindow {...shared} replace /> : null}
      {open?.kind === "createOnLuma" ? <CreateOnLumaWindow {...shared} /> : null}
      {open?.kind === "linkLuma" ? <LinkLumaWindow {...shared} /> : null}
      {open?.kind === "unlink" ? <UnlinkWindow {...shared} /> : null}
      {open?.kind === "stopDetails" ? <StopDetailsWindow {...shared} platform={open.platform} /> : null}
      {open?.kind === "history" ? <HistoryWindow {...shared} platform={open.platform} /> : null}
      {open?.kind === "connectShotgun" ? <ConnectShotgunWindow {...shared} /> : null}
      {open?.kind === "google" ? (
        <ConnectGoogleWindow view={view} which={open.which} onClose={close} onContinue={() => startGoogle(open.which)} />
      ) : null}
      {open?.kind === "googleResult" ? (
        <GoogleResultWindow result={open.result} onClose={close} onRetry={() => setOpen({ kind: "google", which: open.which })} />
      ) : null}
    </>
  );
}
