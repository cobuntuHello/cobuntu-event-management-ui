"use client";

import { useScrollLock } from "@cobuntu/management-ui-shared";
import * as React from "react";
import { useEventManagementConfig, useEventManageClient } from "../config";
import { useEventT } from "../create-wizard/i18n";
import { portalTo } from "../ui/portal-to";
import { StripeOwnerNotice, useStripeOwner } from "../ui/stripe-owner";

export interface StripeStatus {
  connected: boolean;
  chargesEnabled: boolean;
  loading: boolean;
  /**
   * True only when the server actually ANSWERED. False while loading, and
   * false when the request failed for any reason.
   *
   * ── Why this field exists ──────────────────────────────────────────────
   *
   * Every failure path here collapses to `connected: false`, which reads as
   * the business fact "this account is not connected" when it may only mean
   * "you were not allowed to ask". The default endpoint
   * (`/stripe/connected`) is gated on ACCESS_ADMIN_APP, so an ordinary member
   * got a 403 and was told the community had no payment account whether or
   * not it had one. That is the same confusion the backend's
   * `derivePaymentsCapability` / `CommunitySearchResult.payments` was added to
   * escape, and it is documented there as having already been got wrong.
   *
   * `connected: false` is kept as-is so every existing caller behaves exactly
   * as before: refusing in the conservative direction is the right default
   * for a GATE. But anything that shows the viewer a CLAIM about their
   * account must check `known` first, because an unproven claim shown to
   * someone who cannot act on it is worse than saying nothing.
   */
  known: boolean;
}

/**
 * Caches Stripe status per communityTag for the lifetime of the page so
 * re-mounts (e.g. opening + closing the price modal repeatedly) don't
 * re-hit the API. Matches the legacy stripeCache behavior.
 */
const stripeCache = new Map<string, { connected: boolean; chargesEnabled: boolean }>();

/**
 * Empties the status cache. For TESTS only.
 *
 * The cache is module-level and keyed only by communityTag, so it outlives
 * every component AND every test in a file. A suite that renders one tag with
 * `{connected: false}` and then mocks a 403 for the same tag gets the first
 * answer back from cache, and the second case silently never runs: it passes
 * or fails on the previous test's data. That is exactly how it behaved before
 * this helper existed, and it made three cases in the no-gate guard
 * order-dependent.
 *
 * Nothing in the app calls this. Within a single page load a cached answer IS
 * the real answer, which is the whole point of the cache.
 */
export function __resetStripeStatusCache() {
  stripeCache.clear();
}

/**
 * Forget the cached answers, so the next editor that asks asks Stripe again.
 * The one case where a cached answer stops being the real one inside a page
 * load: Stripe was connected in another tab (`stripeConnectNewTab`), and the
 * wizard has just seen the account turn ready.
 */
export function forgetStripeStatus() {
  stripeCache.clear();
}

/** Link attributes for "Connect Stripe": a new tab when the host asked for one. */
function connectLinkTarget(newTab: boolean | undefined) {
  return newTab ? { target: "_blank", rel: "noopener" } : {};
}

export function useStripeStatus(communityTag: string, opts: { enabled?: boolean } = {}): StripeStatus {
  const { authHeaders, stripeStatusUrl, stripeStatus: stripeStatusFn } = useEventManagementConfig();
  const client = useEventManageClient();
  const enabled = opts.enabled ?? true;
  const [status, setStatus] = React.useState<StripeStatus>({
    connected: false,
    chargesEnabled: false,
    loading: enabled,
    known: false,
  });

  React.useEffect(() => {
    if (!enabled) {
      // Never asked, so nothing is known.
      setStatus({ connected: false, chargesEnabled: false, loading: false, known: false });
      return;
    }
    if (!communityTag) {
      setStatus({ connected: false, chargesEnabled: false, loading: false, known: false });
      return;
    }
    const cached = stripeCache.get(communityTag);
    if (cached) {
      // Only answers are cached, so a cache hit is by definition known.
      setStatus({ ...cached, loading: false, known: true });
      return;
    }

    (async () => {
      if (stripeStatusFn) {
        try {
          const data = await stripeStatusFn(communityTag);
          const result = { connected: !!data?.connected, chargesEnabled: !!data?.chargesEnabled };
          stripeCache.set(communityTag, result);
          setStatus({ ...result, loading: false, known: true });
        } catch {
          setStatus({ connected: false, chargesEnabled: false, loading: false, known: false });
        }
        return;
      }
      try {
        // Default: /stripe/connected (NOT /stripe/status) — gated on
        // ACCESS_ADMIN_APP so non-financial admins can read the boolean to
        // gate paid-tier edit flows. The community app's member flow
        // overrides this to the member's own Stripe via config.stripeStatusUrl.
        // A partner site has no default route: without its own
        // stripeStatusUrl or stripeStatus the client answers NOT_SUPPORTED,
        // which lands below as "not known".
        const res = stripeStatusUrl
          ? await fetch(stripeStatusUrl(communityTag), { headers: authHeaders() })
          : await client.fetch("community.stripeConnected", { communityTag });
        if (res.ok) {
          const data = await res.json();
          const result = { connected: !!data.connected, chargesEnabled: !!data.chargesEnabled };
          stripeCache.set(communityTag, result);
          setStatus({ ...result, loading: false, known: true });
        } else {
          /*
           * A 403 here is a PERMISSION answer, not a payments answer. Keeping
           * `connected: false` preserves the conservative behaviour every
           * existing gate relies on; `known: false` is what stops a UI from
           * telling the viewer something the server never said.
           */
          setStatus({ connected: false, chargesEnabled: false, loading: false, known: false });
        }
      } catch {
        setStatus({ connected: false, chargesEnabled: false, loading: false, known: false });
      }
    })();
  }, [communityTag, client, authHeaders, stripeStatusUrl, stripeStatusFn, enabled]);

  return status;
}

/**
 * An INLINE, non-blocking notice that no payment account is connected yet.
 *
 * ── Why this is not `StripeRequiredWarning` ────────────────────────────────
 *
 * It is the opposite shape. That one is a modal that REPLACES paid-tier
 * editing: it stops you, and it was removed from the tier editor because
 * configuring a price is not when money moves (see `openTierModal`). This one
 * stops nothing. The host sets whatever price they like and saves the draft;
 * it only tells them, at the moment they type an amount, about a requirement
 * they would otherwise meet for the first time as a save failure.
 *
 * ── What it cost to not have it ────────────────────────────────────────────
 *
 * A community leader setting up ticket tiers hit the server's gate five times
 * in eight minutes and wrote in asking why creating an event was broken. The
 * server's refusal is now a 400 carrying its message, so the save at least
 * explains itself — but the earliest honest place to say it is here, beside
 * the field that triggers it.
 *
 * ── It renders only on a PROVEN answer ─────────────────────────────────────
 *
 * Callers must pass `known` through from `useStripeStatus`. A failed or
 * forbidden status request leaves `connected: false`, and showing this on
 * that basis would tell a host their community has no payment account because
 * THEY were not allowed to ask — the exact confusion documented on
 * `StripeStatus.known`.
 *
 * Whose account it names is deliberately left vague: the config context
 * points `stripeStatusUrl` and `stripeConnectUrl` at the community's account
 * in the admin app and at the member's own in the community app, and the copy
 * has to be true in both. Saying "the community's" here would be wrong in one
 * of them — and offering a link that cannot clear the condition it describes
 * is the second mistake the removed gate made.
 */
export function StripePayoutNotice({
  communityTag,
  known,
  connected,
}: {
  communityTag: string;
  known: boolean;
  connected: boolean;
}) {
  const { stripeConnectUrl, stripeConnectNewTab } = useEventManagementConfig();
  const t = useEventT("eventsUi.manageUi.stripeStatus");
  // In the creation wizard the notice says WHOSE account it is, with the owner's icon.
  const owner = useStripeOwner();
  // `known` is also the "this ticket has a price" guard (the lookup is only enabled for a
  // priced ticket); in the wizard the owner's own `connected` decides, because the lookup
  // answers for whichever account the host app wired, which is the member's.
  if (!known || (owner ? owner.connected : connected)) return null;
  if (owner) return <StripeOwnerNotice owner={owner} />;
  return (
    <div className="mt-2 rounded-lg bg-amber-50 px-3 py-2.5 ring-1 ring-amber-200/70">
      <p className="text-[12px] font-medium text-amber-900">
        {t("noAccountTitle")}
      </p>
      <p className="mt-0.5 text-[12px] leading-relaxed text-amber-800">
        {t("noAccountBody")}
      </p>
      <a
        href={stripeConnectUrl(communityTag)}
        {...connectLinkTarget(stripeConnectNewTab)}
        className="mt-1.5 inline-block text-[12px] font-medium text-amber-900 underline underline-offset-2 hover:text-amber-950"
      >
        {t("connectStripe")}
      </a>
    </div>
  );
}

/**
 * Modal shown in place of paid-tier editing when the community hasn't
 * connected Stripe yet. The connect-link target is supplied by the host
 * app via `stripeConnectUrl` in the config context — the admin app and
 * the community app point at different paths.
 */
export function StripeRequiredWarning({
  communityTag,
  onClose,
}: {
  communityTag: string;
  onClose: () => void;
}) {
  const { stripeConnectUrl, stripeConnectNewTab } = useEventManagementConfig();
  const t = useEventT("eventsUi.manageUi.stripeStatus");
  // T-450: the page behind does not scroll while this is open (iOS included).
  useScrollLock(true);
  if (typeof document === "undefined") return null;
  return portalTo(
    <div data-window-dim=""
      className="fixed inset-0 bg-black/40 flex items-center justify-center z-[120] text-zinc-900"
      onClick={onClose}
    >
      <div data-window=""
        className="bg-white rounded-xl shadow-xl w-[calc(100vw-2rem)] md:w-[420px] p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-12 h-12 rounded-xl bg-zinc-100 flex items-center justify-center mb-4">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-zinc-500">
            <rect x="1" y="4" width="22" height="16" rx="2" />
            <line x1="1" y1="10" x2="23" y2="10" />
          </svg>
        </div>
        <h3 className="text-[15px] font-semibold text-zinc-900 mb-2">{t("connectStripe")}</h3>
        <p className="text-[13px] text-zinc-500 mb-1">
          {t("noCommunityAccount")}
        </p>
        <p className="text-[13px] text-zinc-500 mb-5">
          {t("weUseStripe")}
        </p>
        <div className="flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2 text-[13px] text-zinc-500 rounded-lg hover:bg-zinc-100 cursor-pointer"
          >
            {t("cancel")}
          </button>
          <a
            href={stripeConnectUrl(communityTag)}
            {...connectLinkTarget(stripeConnectNewTab)}
            className="px-4 py-2 text-[13px] font-medium bg-zinc-900 text-white rounded-lg hover:bg-zinc-800 no-underline cursor-pointer"
          >
            {t("connectStripe")}
          </a>
        </div>
      </div>
    </div>
  );
}
