"use client";

import * as React from "react";
import { setGoogleMapsApiKey } from "./lib/google-maps";
import { WizardCopyProvider, useEventT, type DeepPartial, type EventCreateWizardCopy, type WizardTranslate, type WizardTranslateRich } from "./create-wizard/i18n";
import type { EVENT_MANAGEMENT_MESSAGES_EN } from "./i18n/messages.en";
import { eventImageAspectOf, readEventImageRules, type EventImageRules, type UploadEventImage, type UploadedEventImage } from "./lib/eventImages";
import { uploadEventVideoWith, type UploadEventVideo } from "./lib/eventVideos";
import { partnerClient, platformClient, type EventManageClient } from "./client/eventManageClient";

/**
 * The auth-injection contract between the shared event-management UI and
 * its consuming apps. Each app has its own way of computing the API base
 * URL, the Authorization header, and the path to its Stripe connect flow.
 * Rather than baking any of that into the shared components, we accept it
 * as React context.
 *
 * Wrap the event-management UI surface in `<EventManagementConfigProvider
 * value={...}>` in each app's root (or in the layout that contains the
 * /manage page).
 */
export interface EventManagementConfig {
  /**
   * Base URL of the Cobuntu API (no trailing slash), e.g. "https://api.cobuntu.com"
   * or "http://localhost:4000" in dev.
   */
  apiBaseUrl: string;
  /**
   * Which API the manage pages call (T-518). Left out: Cobuntu's own app
   * routes on `apiBaseUrl`, as the community app and the admin always have. A
   * partner site passes `{ kind: "partner", base }`: every call then goes to
   * the v1 partner contract under `base(communityTag)` (its own server proxy,
   * which adds the secret key and the member's session), and the controls the
   * contract has no route for are hidden. See src/client/eventManageClient.ts.
   */
  api?: { kind: "partner"; base: (communityTag: string) => string };
  /**
   * Seconds a host has to Undo after Add people / Send a gift before anyone is
   * emailed (docs/features/add-vs-gift.md phase 5). Default 8; 0 turns the
   * window off (tests).
   */
  undoSeconds?: number;

  /**
   * Returns the Authorization headers to attach to API requests. Called once
   * per request; should be cheap. Typically `{ Authorization: \`Bearer ${token}\` }`.
   * Return an empty object when no auth is available (the components will
   * still attempt the request and handle the 401).
   */
  authHeaders: () => Record<string, string>;

  /**
   * Builds the public community-app URL for a tag, e.g. the "view it live"
   * link. Injected because the two host apps sit on different origins — the
   * admin app links OUT to the community app, the community app links to
   * itself.
   */
  communityAppUrl?: (communityTag: string) => string;

  /**
   * Builds the URL to send the host to when they need to connect Stripe.
   * The community-leader-facing admin app uses `/${communityTag}/connect-stripe`;
   * the host-facing community app may use a different path (e.g. the
   * `/c/${communityTag}/settings/payments` flow inside the community
   * storefront).
   */
  stripeConnectUrl: (communityTag: string) => string;
  /**
   * Open `stripeConnectUrl` in a new tab (the create wizard's
   * `navigation.connectStripeInNewTab`). Unset: the same tab, as before.
   */
  stripeConnectNewTab?: boolean;

  /**
   * Optional override for the Stripe-status endpoint the paid-tier gate
   * hits. Defaults to
   * `${apiBaseUrl}/api/communities/${communityTag}/stripe/connected` — the
   * COMMUNITY's Stripe, used by the admin (community-leader) flow where the
   * community collects. The community app's member "host an event" flow
   * overrides this to the MEMBER's own Stripe
   * (`${apiBaseUrl}/api/users/me/stripe/status`), since paid member events
   * pay out to the member's Connect account. Must return a full URL and the
   * endpoint must respond `{ connected, chargesEnabled }`.
   */
  stripeStatusUrl?: (communityTag: string) => string;

  /**
   * Navigation callback used by components that take the host to
   * another page (e.g. AttendeesAndInvitationsSection's "Add Attendees"
   * + "Invite" buttons). Each app injects its own router — admin uses
   * Next.js `router.push`, community-app may use a different wrapper.
   *
   * Required from the moment AttendeesAndInvitationsSection is mounted.
   * Components that don't navigate ignore this field.
   */
  navigate: (path: string) => void;

  /**
   * Opens a direct-message conversation with a member. Drives the host
   * panel's "Message" button (Hosts tab). Injected because only the host app
   * knows its messaging (the community app has `useOpenDm`; the admin app may
   * have none). Omitted, the button is not shown.
   */
  onMessageUser?: (userId: string) => void;

  /**
   * The URL of a member's public profile, by @usertag. Drives the host
   * panel's "View profile" link. Injected for the same reason as
   * `communityAppUrl`: the admin app links OUT to the community app, the
   * community app links to its own `/members/:usertag`. An absolute URL opens
   * in a new tab. Omitted (or a member with no usertag), the link is hidden.
   */
  memberProfileUrl?: (usertag: string) => string;

  /**
   * Where one listing of this event is managed (its terms, requests,
   * accept/decline): the Communities tab's rows open it. The community app
   * has `/events/:slug/manage/listing/:listingId`; the admin app may have
   * none. Omitted (or null for a row), the row is not a link.
   */
  listingManageUrl?: (p: { eventId: string; eventSlug: string | null; listingId: string; communityTag: string }) => string | null;

  /**
   * Component slot for rendering user avatars. Each app has its own
   * style (admin uses a seeded-persona fallback; community-app may use
   * a different placeholder). Defaults to a minimal initials fallback
   * if not provided — components stay functional in a fresh consumer
   * without forcing them to wire this up just to render an empty list.
   *
   * Required-ish: optional in the type, but the AttendeesAndInvitationsSection
   * will use the built-in fallback if absent. Pass your app's component
   * to keep visual consistency with the rest of the surface.
   */
  /**
   * Which of the two apps this is, so connecting Google Calendar from the
   * Integrations tab comes back to the same one. Default "app".
   */
  integrationsSurface?: "app" | "admin";
  /**
   * Where an account's own settings live (disconnect, what syncs), for the
   * Integrations tab's "Manage accounts" link. Null or omitted hides it.
   */
  integrationsSettingsUrl?: (p: { ownerKind: "community" | "user"; communityTag: string; platform?: "luma" | "shotgun" }) => string | null;

  /**
   * Network overrides for an embedding host (embed-event-wizard, phase 2).
   *
   * Each, when set, replaces the URL-built fetch the component would otherwise
   * make against `apiBaseUrl`, so a host whose API is NOT the app's same-origin
   * `/api/*` (Cobuntu Embed's public v1 routes) can plug its own calls in.
   * Unset, behaviour is exactly as before.
   */
  searchTags?: (query: string) => Promise<Array<{ id: string; name: string; searchName?: string }>>;
  createTag?: (name: string) => Promise<{ id: string; name: string; searchName?: string }>;
  /** Replaces the Stripe-status fetch behind useStripeStatus. Must resolve `{ connected, chargesEnabled }`. */
  stripeStatus?: (communityTag: string) => Promise<{ connected: boolean; chargesEnabled: boolean }>;
  /**
   * Uploads one cropped event image (a data URL) and resolves its hosted URL
   * (backend POST /communities/:tag/event-images, or the v1 embed twin).
   * Replaces the default `${apiBaseUrl}/api/communities/:tag/event-images`
   * fetch (apiBaseUrl "" = same origin), like searchTags above. `null` says
   * this host has NO upload route (the wizard on a transport without one):
   * event images then stay the single inline cover (EventImagesEditor).
   */
  uploadEventImage?: UploadEventImage | null;
  /**
   * Uploads one gallery video (lib/eventVideos.ts). Unset, the page uses the
   * community's video routes (the app's, or the partner contract's
   * me/event-videos on a partner site); `null` turns gallery videos off.
   */
  uploadEventVideo?: UploadEventVideo | null;
  /**
   * The community's rules for event images (its storefront config's
   * eventImageRules, see readEventImageRules), or null for none.
   */
  eventImageRules?: EventImageRules | null;
  /**
   * The shape every event image is framed to, width / height: 0.8 frames
   * them 4:5 portrait (Instagram's portrait post), 1 square. Unset, or
   * anything but a positive number, keeps the square every event image
   * always had, so an app that does not pass it sees no change. Images saved
   * before keep their own shape; only new framing follows it.
   */
  eventImageAspect?: number;
  /**
   * Google Maps JavaScript API key for location autocomplete and maps.
   * Overrides `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, which only exists in a Next
   * build; a site that is not one passes the key here.
   */
  googleMapsApiKey?: string;

  /**
   * The host's translator, for every string the manage surface renders.
   *
   * Same contract as the create wizard's `copy.t`: components ask for FULLY
   * QUALIFIED keys ("eventsUi.manageUi.agendaView.title"), so the community app
   * passes next-intl's ROOT `useTranslations()` and every locale it ships
   * works. Omitted, the package renders its built-in English
   * (EVENT_MANAGEMENT_MESSAGES_EN), which is what a host without i18n wants.
   */
  t?: WizardTranslate;
  /** `t.rich` for the few messages that carry <b>/<link> tags. Optional. */
  rich?: WizardTranslateRich;
  /**
   * Words to change on top of the built-in English, without bringing a whole
   * translator: a host that only renames a few things (tejahouse.com calls
   * Attendees "Guests") passes just those keys, e.g.
   * `{ eventsUi: { manageUi: { sectionsNav: { attendees: "Guests" } } } }`.
   * Ignored when `t` is given, which already answers every key.
   */
  messages?: DeepPartial<typeof EVENT_MANAGEMENT_MESSAGES_EN>;

  UserAvatar?: React.ComponentType<{
    user: {
      name?: string | null;
      imageUrl?: string | null;
      profileImage?: string | null;
      usertag?: string | null;
      email?: string | null;
      id?: string | null;
    };
    className?: string;
  }>;
}

const Ctx = React.createContext<EventManagementConfig | null>(null);

/*
 * The SAME config, reachable without a hook.
 *
 * The page shell moved in from the admin app brings module-level helpers with
 * it — `authHeaders()`, `jsonHeaders()` — that are imported by views and
 * modals alike. Rewriting each into a hook would mean restructuring six files
 * whose only sin is not being components, for no behavioural gain.
 *
 * The provider mirrors its value here on render, so a plain function can read
 * the host app's auth exactly like a component does. It is deliberately a
 * mirror and not the source of truth: components still read the CONTEXT, so
 * nothing changes for them, and two providers on one page (which does not
 * happen, but could) leave the hooks correct.
 */
let currentConfig: EventManagementConfig | null = null;

/** Non-hook accessor for module-level helpers. Throws the same way the hook does. */
export function getEventManagementConfig(): EventManagementConfig {
  if (!currentConfig) {
    throw new Error(
      "getEventManagementConfig() called before <EventManagementConfigProvider> rendered",
    );
  }
  return currentConfig;
}

export function EventManagementConfigProvider({
  value,
  children,
}: {
  value: EventManagementConfig;
  children: React.ReactNode;
}) {
  // Mirror for module-level helpers (see getEventManagementConfig). Assigned
  // during render rather than in an effect so a helper called by a child's
  // first render already sees it.
  currentConfig = value;
  if (value.googleMapsApiKey) setGoogleMapsApiKey(value.googleMapsApiKey);
  /*
   * Only a provider that BRINGS a translator installs one. The create wizard
   * mounts this provider inside its own copy provider (which already carries
   * the host's copy.t); an unconditional wrapper here would reset everything
   * under it to English.
   */
  const copy = React.useMemo(
    () => (value.t
      ? { t: value.t, rich: value.rich }
      // The built-in English with the host's words over it (see `messages`).
      : value.messages ? { messages: value.messages as EventCreateWizardCopy["messages"] } : undefined),
    [value.t, value.rich, value.messages],
  );
  const inner = <Ctx.Provider value={value}>{children}</Ctx.Provider>;
  return copy ? <WizardCopyProvider copy={copy}>{inner}</WizardCopyProvider> : inner;
}

/**
 * Hook accessor used inside the shared components. Throws if a component
 * renders outside the provider — surfaces wiring mistakes loudly rather than
 * silently falling back to localhost.
 */
export function useEventManagementConfig(): EventManagementConfig {
  const ctx = React.useContext(Ctx);
  if (!ctx) {
    throw new Error(
      "useEventManagementConfig: missing <EventManagementConfigProvider value={...}>. " +
        "Wrap your event-management surface (e.g. the /manage layout) with the provider.",
    );
  }
  return ctx;
}

/** The client for this config: the partner contract when `api` says so, else the app's routes. */
export function clientFor(config: Pick<EventManagementConfig, "api" | "apiBaseUrl" | "authHeaders">): EventManageClient {
  return config.api?.kind === "partner"
    ? partnerClient({ base: config.api.base, authHeaders: () => config.authHeaders() })
    : platformClient({ apiBaseUrl: config.apiBaseUrl ?? "", authHeaders: () => config.authHeaders() });
}

/**
 * The manage pages' API client (src/client/eventManageClient.ts). Every call
 * goes through it; nothing in a component builds a URL.
 *
 * Reads the config through a ref, so a host that writes `authHeaders` inline
 * (a new function each render) does not hand out a new client each render and
 * refetch forever.
 */
export function useEventManageClient(): EventManageClient {
  const config = useEventManagementConfig();
  const ref = React.useRef(config);
  ref.current = config;
  const partnerBase = config.api?.kind === "partner" ? config.api.base : null;
  return React.useMemo(
    () => clientFor({
      api: partnerBase ? { kind: "partner", base: (tag: string) => (ref.current.api?.base ?? partnerBase)(tag) } : undefined,
      apiBaseUrl: config.apiBaseUrl,
      authHeaders: () => ref.current.authHeaders(),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [config.apiBaseUrl, !!partnerBase],
  );
}

/** The same client for module-level helpers (see getEventManagementConfig). */
export function getEventManageClient(): EventManageClient {
  return clientFor(getEventManagementConfig());
}

/**
 * Convenience: returns `{ "Content-Type": "application/json", ...auth }`.
 * Used for PUT/POST/DELETE bodies. Matches the legacy `jsonHeaders()` helper
 * shape each app used to define locally.
 */
export function useJsonHeaders(): () => Record<string, string> {
  const { authHeaders } = useEventManagementConfig();
  return React.useCallback(
    () => ({ "Content-Type": "application/json", ...authHeaders() }),
    [authHeaders],
  );
}

/**
 * The event-image upload to use: the host's `uploadEventImage` when it gave
 * one; none when it said `null` (no upload route: the single inline cover);
 * else a fetch to `${apiBaseUrl}/api/communities/:tag/event-images`, where an
 * empty apiBaseUrl is the same origin (the community app's manage page). The
 * wizard routes calls through its transport and passes `null` when the
 * transport cannot upload, so an Embed site never falls through to a
 * same-origin route it does not have. Errors carry the backend's message
 * (e.g. "This image is 800 × 800 pixels…") and `code`.
 */
export function useUploadEventImage(communityTag?: string | null): UploadEventImage | undefined {
  const { uploadEventImage } = useEventManagementConfig();
  const client = useEventManageClient();
  return React.useMemo(() => {
    if (uploadEventImage) return uploadEventImage;
    // A partner site supplies its own upload (or null); the app route is Cobuntu's.
    if (uploadEventImage === null || !communityTag || !client.supports("community.uploadEventImage")) return undefined;
    return async (image: string, opts: { confirmed: boolean }): Promise<UploadedEventImage> => {
      const res = await client.fetch("community.uploadEventImage", { communityTag }, { body: JSON.stringify({ image, confirmed: opts.confirmed }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw Object.assign(new Error(body.error || "Upload failed"), { code: body.code });
      return body as UploadedEventImage;
    };
  }, [uploadEventImage, client, communityTag]);
}

/**
 * The gallery-video upload to use: the host's `uploadEventVideo`; none when it
 * said `null`, or where no photo can be uploaded either (a video only joins a
 * gallery that photos can); else the community's two video routes, through
 * the client, so the app and a partner site each reach their own. Errors
 * carry the backend's message ("This video is 4 minutes long…") and `code`.
 */
export function useUploadEventVideo(communityTag?: string | null): UploadEventVideo | undefined {
  const { uploadEventVideo } = useEventManagementConfig();
  const client = useEventManageClient();
  const uploadImage = useUploadEventImage(communityTag);
  return React.useMemo(() => {
    if (uploadEventVideo) return uploadEventVideo;
    if (uploadEventVideo === null || !uploadImage || !communityTag) return undefined;
    if (!client.supports("community.eventVideoSession") || !client.supports("community.eventVideoComplete")) return undefined;
    const call = async (name: "community.eventVideoSession" | "community.eventVideoComplete", body: Record<string, unknown>) => {
      const res = await client.fetch(name, { communityTag }, { body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw Object.assign(new Error(data.error || "Upload failed"), { code: data.code });
      return data;
    };
    return (file, opts) => uploadEventVideoWith({
      session: (body) => call("community.eventVideoSession", body),
      complete: (body) => call("community.eventVideoComplete", body),
    }, file, opts);
  }, [uploadEventVideo, uploadImage, client, communityTag]);
}

/**
 * The community's rules for event images: `config.eventImageRules` when the
 * host passed them (the wizard always does, from its community prop), else
 * GET `${apiBaseUrl}/api/communities/:tag/event-image-rules` (an empty
 * apiBaseUrl is the same origin), else none.
 * `undefined` while that request is in flight: callers hold the image editor
 * disabled until then, so a photo is never checked against "no rules" by
 * mistake (the server checks again either way).
 */
export function useEventImageRules(communityTag?: string | null): EventImageRules | null | undefined {
  const { eventImageRules } = useEventManagementConfig();
  const client = useEventManageClient();
  const given = eventImageRules !== undefined;
  const [fetched, setFetched] = React.useState<EventImageRules | null | undefined>(undefined);
  React.useEffect(() => {
    if (given) return;
    if (!communityTag || !client.supports("community.eventImageRules")) { setFetched(null); return; }
    let live = true;
    client.fetch("community.eventImageRules", { communityTag })
      .then((r) => (r.ok ? r.json() : { rules: null }))
      .then((b) => { if (live) setFetched(readEventImageRules({ eventImageRules: b?.rules ?? null })); })
      .catch(() => { if (live) setFetched(null); });
    return () => { live = false; };
  }, [given, client, communityTag]);
  return given ? eventImageRules : fetched;
}

/** The frame shape for event images (`config.eventImageAspect`); 1, square, when unset. */
export function useEventImageAspect(): number {
  return eventImageAspectOf(useEventManagementConfig().eventImageAspect);
}

/**
 * Shared PUT helper for `/api/communities/:tag/events/:id`. Each sub-modal
 * uses this — pulls apiBaseUrl + json headers from context, throws with
 * the backend's error message on non-2xx.
 *
 * `keepalive` is for a save made while the page is going away (the Details
 * tab's description autosave flushes on pagehide): without it the browser
 * cancels the request along with the page.
 */
export function useUpdateEvent(): (
  communityTag: string,
  eventId: string,
  body: Record<string, unknown>,
  init?: { keepalive?: boolean },
) => Promise<any> {
  const client = useEventManageClient();
  const t = useEventT("eventsUi.manageUi.config");
  return React.useCallback(
    async (communityTag, eventId, body, init) => {
      const res = await client.fetch("event.update", { communityTag, eventId }, { body: JSON.stringify(body), ...(init?.keepalive ? { keepalive: true } : {}) });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        // `code` for the callers that answer one (UNDATED_TERMS_REQUIRED in the date dialog).
        throw Object.assign(new Error(err.error || t("failedToUpdate")), { code: err.code ?? null });
      }
      return res.json();
    },
    [client, t],
  );
}
