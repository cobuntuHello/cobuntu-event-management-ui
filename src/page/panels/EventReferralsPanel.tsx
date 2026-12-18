"use client";

import * as React from "react";
import { InviteReferrerModal, ManageReferrals, type ArtifactReferralLink } from "@cobuntu/management-ui-shared";
import { useEventManageClient, useEventManagementConfig } from "../../config";
import { PartnerSharedRoutes } from "../../client/PartnerSharedRoutes";
import { PanelFailed, PanelNotice, PanelSkeleton, errorOf, panelTranslator, usePanelRead, type PanelT } from "./panelParts";

const EN: Record<string, string> = {
  affiliatesLoadFailed: "Could not load affiliate links.",
  affiliatesRetry: "Try again",
  affiliatesTurnOffFailed: "Could not turn that link off. Please try again.",
  affiliatesTurnOnFailed: "Could not turn that link back on. Please try again.",
  affiliatesInviteFailed: "Could not send that invite. Please try again.",
  affiliatesLinkCopied: "Link copied.",
  affiliatesReadOnly: "Affiliate links are handed out by the event's team.",
};

export interface EventReferralsPanelProps {
  communityTag: string;
  eventId: string;
  /**
   * This panel's own words (the app's `misc.listingDetail` affiliates* keys).
   * The list and the invite window read `shared.managementUi.referrals`
   * through the host's ManagementCopyProvider, as in the app.
   */
  t?: PanelT;
  /**
   * Whether the viewer may hand out links: the event's team. False draws a
   * one-line note and reads nothing (the list answers 403 to a community that
   * only carries the event). A 403 on the read draws the same note.
   */
  canManage?: boolean;
  /** What a sale is called: "tickets". */
  unit?: string;
  currency?: string;
  /** The seller, excluded from the picker: no self-dealing. */
  sellerUserId?: string | null;
  /** The ticket price, so a rate also reads in money. */
  priceCents?: number | null;
  /** The event's total places, beside the tickets affiliates sold. */
  capacity?: number | null;
  /** Who keeps the rest of a sale, named in the invite's split. */
  sellerName?: string | null;
  /** An event that is over: no Invite. Existing links stay listed. */
  ended?: boolean;
  /**
   * A link's share URL, given its code (and the link, which names the
   * community it sells on). Null or absent: no URL is shown or copied.
   */
  linkUrlFor?: ((code: string, link: ArtifactReferralLink) => string | null | undefined) | null;
  /** Opens the Overview tab, where communities that list the event live. */
  onOpenOverview?: () => void;
}

/**
 * The manage page's Affiliates tab (Referrals), fetched and rendered: the
 * community app's ReferralsSlot, exported so a partner site mounts the same
 * panel. Every write re-reads the list rather than guessing its new state.
 */
export function EventReferralsPanel(props: EventReferralsPanelProps) {
  const tt = React.useMemo(() => panelTranslator(props.t, EN), [props.t]);
  if (props.canManage === false) return <ReadOnlyNote text={tt("affiliatesReadOnly")} />;
  return <Editable {...props} tt={tt} />;
}

function ReadOnlyNote({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-zinc-200 p-4 text-[13px] text-zinc-500" data-emui="card" data-panel="referrals" data-testid="referrals-read-only">
      {text}
    </div>
  );
}

function Editable({
  communityTag, eventId, unit = "tickets", currency, sellerUserId, priceCents, capacity, sellerName,
  ended = false, linkUrlFor = null, onOpenOverview, tt,
}: EventReferralsPanelProps & { tt: PanelT }) {
  const client = useEventManageClient();
  const config = useEventManagementConfig();
  const authRef = React.useRef(config.authHeaders);
  authRef.current = config.authHeaders;
  // Stable identity: the invite window's search keys on it.
  const authHeaders = React.useCallback(() => authRef.current(), []);

  const params = { communityTag, eventId };
  const { data: links, failed, status, load } = usePanelRead<ArtifactReferralLink[]>(
    `${communityTag}/${eventId}`,
    () => client.fetch("referrals.list", params, { cache: "no-store" }),
    (b) => ((b as { links?: ArtifactReferralLink[] } | null)?.links ?? []),
  );
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [inviting, setInviting] = React.useState(false);

  const urlFor = React.useCallback(
    (link: ArtifactReferralLink) => (link.code && linkUrlFor ? linkUrlFor(link.code, link) ?? null : null),
    [linkUrlFor],
  );

  async function toggle(linkId: string, on: boolean) {
    setBusyId(linkId);
    try {
      const res = await client.fetch(on ? "referrals.enable" : "referrals.disable", { ...params, linkId });
      if (!res.ok) {
        const { error } = await errorOf(res);
        setNotice((on && error) || tt(on ? "affiliatesTurnOnFailed" : "affiliatesTurnOffFailed"));
        return;
      }
      await load();
    } catch {
      setNotice(tt(on ? "affiliatesTurnOnFailed" : "affiliatesTurnOffFailed"));
    } finally {
      setBusyId(null);
    }
  }

  async function invite(input: { ownerUserId: string; commissionPct: number; label: string | null }) {
    const res = await client.fetch("referrals.create", params, { method: "POST", body: JSON.stringify(input) });
    // The server's own words: it knows WHY (self-dealing, a duplicate link).
    if (!res.ok) throw new Error((await errorOf(res)).error || tt("affiliatesInviteFailed"));
    await load();
  }

  async function copyLink(link: ArtifactReferralLink) {
    const url = urlFor(link);
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setNotice(tt("affiliatesLinkCopied"));
    } catch {
      // Clipboard refused: show the URL so it can be selected by hand.
      setNotice(url);
    }
  }

  if (!links && failed && status === 403) return <ReadOnlyNote text={tt("affiliatesReadOnly")} />;
  if (!links && !failed) return <PanelSkeleton />;
  if (!links) return <PanelFailed message={tt("affiliatesLoadFailed")} retry={tt("affiliatesRetry")} onRetry={() => void load()} />;

  return (
    <div className="space-y-3" data-panel="referrals">
      {notice ? <PanelNotice>{notice}</PanelNotice> : null}
      <ManageReferrals
        links={links}
        copy={{ unit }}
        currency={currency}
        canManage
        busyId={busyId}
        onDisable={(id) => void toggle(id, false)}
        onEnable={(id) => void toggle(id, true)}
        onCopyLink={linkUrlFor ? (link) => void copyLink(link) : undefined}
        onInvite={ended ? undefined : () => setInviting(true)}
        priceCents={priceCents ?? null}
        capacity={capacity ?? null}
        linkUrlFor={urlFor}
        onOpenOverview={onOpenOverview}
      />
      {/* On a partner site the invite window's people search goes to the contract. */}
      <PartnerSharedRoutes communityTag={communityTag} eventId={eventId}>
        <InviteReferrerModal
          isOpen={inviting}
          onClose={() => setInviting(false)}
          apiBaseUrl={config.apiBaseUrl ?? ""}
          authHeaders={authHeaders}
          communityTag={communityTag}
          currentUserId={sellerUserId ?? null}
          excludeUserIds={links.map((l) => l.owner.id)}
          unit={unit}
          currency={currency}
          priceCents={priceCents ?? null}
          sellerName={sellerName ?? null}
          onInvite={invite}
        />
      </PartnerSharedRoutes>
    </div>
  );
}
