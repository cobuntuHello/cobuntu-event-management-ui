"use client";

import * as React from "react";
import { useEventManagementConfig, useEventManageClient } from "../../config";
import { useEventT } from "../../create-wizard/i18n";
import { ActionDialog, DialogButton, DialogButtons, DialogNote } from "../../components/ActionDialog";
import { eventManageOwner, eventManageRelationship, type ManageViewer } from "../manageOwner";

/**
 * "Listed on <community>": one row above the quick actions, on a member's event
 * opened INSIDE a community that carries it.
 *
 * Why it exists (22 Dec 2026): a community leader opened a member's event
 * listed on her community, saw Cancel and Delete greyed out with no reason,
 * and could not find the way to take it off her calendar (Remove listing, two
 * clicks deep in the Communities tab). The rule did not change: the member
 * owns the event (cancel, delete), the community owns its listing. The page
 * now says so, and puts each side's listing actions where people look.
 *
 * It is CONTEXT driven, not person driven. The context is `communityTag`, the
 * community the page is opened in (a community site, tejahouse.com, the admin
 * of that community). A host app with no community around the page (the
 * platform host, app.cobuntu.com) turns the row off with EventManagePage's
 * `listingRow={false}`.
 *
 * Shown only when, in that community:
 *   - the event has a live or paused listing there, and
 *   - that community does not own the event (its own events have no separate
 *     listing to manage), and
 *   - the viewer is either the event's owner side (its creator, or a leader of
 *     the community that owns it) or a leader of this community.
 * A co-host, a visitor or an unknown viewer sees nothing.
 *
 * The actions are the listing's existing ones (EventListingService):
 *   - Pause / Resume: the visibility toggle, open to both sides. Paused is off
 *     the community's calendar AND off sale; nobody is refunded or told.
 *   - Remove (community side): status REVOKED; the owner is emailed by the
 *     backend ("listing deactivated").
 *   - Withdraw (owner side): status CANCELLED; the leaders are emailed.
 * Closing a listing never refunds: each sale keeps the community and
 * commission it was made with. Only the owner's Cancel event refunds.
 */

export type ListingSide = "community" | "owner";

export interface ListingContext {
  side: ListingSide;
  listingId: string;
  paused: boolean;
  communityName: string;
  communityIcon: string | null;
  ownerName: string;
  /** The owner's photo (a member) or logo (an owning community), for the Owner cell. */
  ownerImage: string | null;
  ownerIsCommunity: boolean;
}

/** Which version of the row this viewer gets here, or null for none. Pure, so the rule is tested on its own. */
export function listingContextOf(event: any, communityTag: string | null | undefined, viewer: ManageViewer | null | undefined): ListingContext | null {
  const tag = (communityTag ?? "").toLowerCase();
  if (!event || !tag) return null;
  const rows: any[] = Array.isArray(event.communities) ? event.communities : [];
  const listing = rows.find(
    (r) => !r?.otherCommunity && r?.id && String(r?.community?.communityTag ?? r?.community?.tagLower ?? "").toLowerCase() === tag,
  );
  if (!listing) return null;
  const status = String(listing.status ?? "");
  if (status !== "ACTIVE" && status !== "PAUSED") return null;
  // This community's own event: nothing separate to manage.
  if (event.communityId && listing.communityId === event.communityId) return null;

  const v: ManageViewer = { ...(viewer ?? {}), communityTag: tag };
  const owner = eventManageOwner(event);
  /*
   * The owner side: the member who created a member's event, or a leader of
   * the OTHER community that owns a community event. Not the relationship's
   * "leaderHosting": without the owning community's tag in the payload it
   * falls back to this page's community, which would hand this community's
   * leaders the owner's Withdraw.
   */
  const owningTag = owner?.kind === "community" ? (owner.communityTag ?? "").toLowerCase() : "";
  const ownerSide = event.communityId
    ? !!owningTag && owningTag !== tag && !!v.leads?.(owningTag)
    : eventManageRelationship(event, v) === "owner";
  const leadsHere = !!v.leads?.(tag);
  const side: ListingSide | null = ownerSide ? "owner" : leadsHere ? "community" : null;
  if (!side) return null;

  return {
    side,
    listingId: String(listing.id),
    paused: status === "PAUSED" || listing.isHidden === true,
    communityName: String(listing.community?.name ?? tag),
    communityIcon: typeof listing.community?.iconUrl === "string" && listing.community.iconUrl ? listing.community.iconUrl : null,
    ownerName: owner?.name ?? "",
    ownerImage: owner ? (owner.kind === "community" ? owner.iconUrl : owner.profileImage) : null,
    ownerIsCommunity: owner?.kind === "community",
  };
}

type Action = "pause" | "resume" | "remove" | "withdraw";

interface Props {
  event: any;
  communityTag: string;
  viewer: ManageViewer | null | undefined;
  onUpdate: () => void;
  showToast: (msg: string) => void;
  /** After Remove or Withdraw: the listing is gone from this community. */
  onListingClosed?: () => void;
}

export function ListingContextRow({ event, communityTag, viewer, onUpdate, showToast, onListingClosed }: Props) {
  const ctx = listingContextOf(event, communityTag, viewer);
  const t = useEventT("eventsUi.manageUi.listingRow");
  const tc = useEventT("eventsUi.manageUi.overviewCommon");
  const client = useEventManageClient();
  const { authHeaders, listingManageUrl, navigate } = useEventManagementConfig();
  const [open, setOpen] = React.useState(false);
  const [confirm, setConfirm] = React.useState<Action | null>(null);
  const [sold, setSold] = React.useState<number | null>(null);
  const [saving, setSaving] = React.useState(false);
  const wrapRef = React.useRef<HTMLDivElement>(null);

  // Close the menu on an outside click or Escape.
  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!wrapRef.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  // Closing a listing: how many bought through it, from the Overview read the
  // Communities tab uses. Unknown (an older API, or a read the viewer may not
  // make) leaves the line out rather than guessing.
  React.useEffect(() => {
    if (!ctx || (confirm !== "remove" && confirm !== "withdraw")) return;
    let cancelled = false;
    setSold(null);
    client.fetch("event.overview", { communityTag, eventId: event.id }, { headers: authHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: any) => {
        if (cancelled || !d) return;
        const row = (Array.isArray(d.listings) ? d.listings : []).find((l: any) => l?.listingId === ctx.listingId);
        if (row && typeof row.sold === "number") setSold(row.sold);
      })
      .catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirm, ctx?.listingId]);

  if (!ctx) return null;
  const vars = { community: ctx.communityName, owner: ctx.ownerName };
  const manageHref = listingManageUrl?.({ eventId: event.id, eventSlug: event?.slug ?? null, listingId: ctx.listingId, communityTag }) ?? null;

  async function run(action: Action) {
    setSaving(true);
    try {
      const isToggle = action === "pause" || action === "resume";
      const res = isToggle
        ? await client.fetch("listing.setVisibility", { communityTag, listingId: ctx!.listingId }, {
            method: "PATCH",
            headers: { ...authHeaders(), "Content-Type": "application/json" },
            body: JSON.stringify({ isHidden: action === "pause" }),
          })
        : await client.fetch("listing.setStatus", { communityTag, listingId: ctx!.listingId }, {
            method: "PATCH",
            headers: { ...authHeaders(), "Content-Type": "application/json" },
            // The community's power is REVOKED, the seller's is CANCELLED: the
            // backend emails the other side on each.
            body: JSON.stringify({ status: action === "remove" ? "REVOKED" : "CANCELLED" }),
          });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        showToast(typeof body?.error === "string" && body.error ? body.error : t("failed"));
        return;
      }
      const toast = { pause: "toastPaused", resume: "toastResumed", remove: "toastRemoved", withdraw: "toastWithdrawn" }[action];
      showToast(t(toast, vars));
      setConfirm(null);
      if (isToggle) onUpdate();
      else if (onListingClosed) onListingClosed();
      else onUpdate();
    } catch {
      showToast(t("failed"));
    } finally {
      setSaving(false);
    }
  }

  const choose = (a: Action) => {
    setOpen(false);
    // Resuming puts it back as it was: nothing to warn about.
    if (a === "resume") void run("resume");
    else setConfirm(a);
  };

  const items: { key: string; icon: React.ReactNode; label: string; hint: string; danger?: boolean; onClick: () => void }[] = [];
  if (manageHref) {
    items.push({ key: "manage", icon: ICON.ext, label: t("manage"), hint: t("manageHint"), onClick: () => { setOpen(false); navigate(manageHref); } });
  }
  items.push(ctx.paused
    ? { key: "resume", icon: ICON.play, label: t("resume"), hint: t("resumeHint", vars), onClick: () => choose("resume") }
    : { key: "pause", icon: ICON.pause, label: t("pause"), hint: t("pauseHint", vars), onClick: () => choose("pause") });
  items.push(ctx.side === "community"
    ? { key: "remove", icon: ICON.close, label: t("remove", vars), hint: t("removeHint", vars), danger: true, onClick: () => choose("remove") }
    : { key: "withdraw", icon: ICON.close, label: t("withdraw", vars), hint: t("withdrawHint", vars), danger: true, onClick: () => choose("withdraw") });

  /*
   * A facts strip in the page's own access-grid language (Owner | Listed on |
   * what this side can do), not a notice: who owns the event and what the
   * viewer may do here read in one glance, without a sentence to parse.
   */
  const initial = (name: string) => (name.trim().slice(0, 1) || "?").toUpperCase();
  const canLabel = ctx.side === "community" ? t("communityCan", vars) : t("youCan");
  const canValue = ctx.side === "community" ? t("communityCanValue") : t("ownerCanValue");
  const canNote = ctx.side === "community" ? t("communityCanNote", vars) : t("ownerCanNote", vars);

  return (
    <>
      <style>{LISTING_ROW_CSS}</style>
      <div className="emui-lr" data-emui="listing-row" data-side={ctx.side} data-state={ctx.paused ? "paused" : "live"}>
        <div className="emui-lr-cell" data-cell="owner">
          <span className="emui-lr-k">{t("ownerLabel")}</span>
          <span className="emui-lr-v">
            {ctx.ownerImage
              ? <img className={`emui-lr-av${ctx.ownerIsCommunity ? " emui-lr-sq" : ""}`} src={ctx.ownerImage} alt="" />
              : <span className={`emui-lr-av emui-lr-mono${ctx.ownerIsCommunity ? " emui-lr-sq" : ""}`} aria-hidden="true">{initial(ctx.ownerName)}</span>}
            <span className="emui-lr-name">{ctx.side === "owner" && !ctx.ownerIsCommunity ? t("you") : ctx.ownerName}</span>
          </span>
        </div>
        <div className="emui-lr-cell" data-cell="listed">
          <span className="emui-lr-k">{t("listedOnLabel")}</span>
          <span className="emui-lr-v">
            {ctx.communityIcon
              ? <img className="emui-lr-av emui-lr-sq" src={ctx.communityIcon} alt="" />
              : <span className="emui-lr-av emui-lr-mono emui-lr-sq" aria-hidden="true">{initial(ctx.communityName)}</span>}
            <span className="emui-lr-name">{ctx.communityName}</span>
            <span className="emui-lr-state"><span className={`emui-lr-dot${ctx.paused ? " is-paused" : ""}`} aria-hidden="true" />{ctx.paused ? t("paused") : t("live")}</span>
          </span>
        </div>
        <div className="emui-lr-cell emui-lr-grow" data-cell="can">
          <span className="emui-lr-k">{canLabel}</span>
          <span className="emui-lr-v emui-lr-can"><span>{canValue}</span><span className="emui-lr-note">{canNote}</span></span>
        </div>
        <div className="emui-lr-menuwrap" ref={wrapRef}>
          <button type="button" className="emui-hd-btn emui-lr-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} data-testid="listing-row-menu">
            {t("menu")}{ICON.chev}
          </button>
          {open && (
            <div className="emui-lr-menu" role="menu">
              {items.map((it, i) => (
                <button
                  key={it.key}
                  type="button"
                  role="menuitem"
                  className={`emui-lr-item${it.danger ? " is-danger" : ""}${it.danger && i > 0 ? " has-rule" : ""}`}
                  data-action={it.key}
                  onClick={it.onClick}
                >
                  <span className="emui-lr-ico" aria-hidden="true">{it.icon}</span>
                  <span className="min-w-0"><span className="emui-lr-il">{it.label}</span><span className="emui-lr-ih">{it.hint}</span></span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {confirm && confirm !== "resume" && (
        <ActionDialog
          tone={confirm === "pause" ? "pause" : "delete"}
          title={t(confirm === "pause" ? "pauseTitle" : confirm === "remove" ? "removeTitle" : "withdrawTitle", vars)}
          subtitle={String(event?.name ?? "")}
          onClose={() => { if (!saving) setConfirm(null); }}
          footer={
            <DialogButtons>
              <DialogButton onClick={() => setConfirm(null)} disabled={saving}>{tc("cancel")}</DialogButton>
              <DialogButton variant={confirm === "pause" ? "warn" : "danger"} onClick={() => void run(confirm)} disabled={saving}>
                {saving ? t("working") : t(confirm === "pause" ? "confirmPause" : confirm === "remove" ? "confirmRemove" : "confirmWithdraw")}
              </DialogButton>
            </DialogButtons>
          }
        >
          {confirm === "pause" ? (
            <div className="emui-lr-notes">
              <DialogNote tone="neutral" icon={ICON.pause} title={t("pauseLine1", vars)} />
              <DialogNote tone="green" icon={ICON.people} title={t("pauseLine2")} />
              <DialogNote tone="neutral" icon={ICON.play} title={t("pauseLine3")} />
            </div>
          ) : (
            <div className="emui-lr-notes">
              <DialogNote tone="neutral" icon={ICON.close} title={t("closeLine1", vars)} />
              {typeof sold === "number" && sold > 0 && (
                <DialogNote tone="green" icon={ICON.people} title={t("soldLine", { ...vars, count: sold })} />
              )}
              {confirm === "remove" ? (
                <>
                  <DialogNote tone="amber" icon={ICON.info} title={t("removeLine3", vars)} />
                  <DialogNote tone="neutral" icon={ICON.mail} title={t("removeLine4", vars)} />
                </>
              ) : (
                <DialogNote tone="neutral" icon={ICON.mail} title={t("withdrawLine3", vars)} />
              )}
            </div>
          )}
        </ActionDialog>
      )}
    </>
  );
}

const svg = (size: number, children: React.ReactNode) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const ICON = {
  chev: svg(16, <path d="m6 9 6 6 6-6" />),
  ext: svg(18, <><path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></>),
  pause: svg(18, <><rect x="14" y="4" width="4" height="16" rx="1" /><rect x="6" y="4" width="4" height="16" rx="1" /></>),
  play: svg(18, <path d="M6 4v16l14-8z" />),
  close: svg(18, <><rect width="18" height="18" x="3" y="4" rx="2" /><path d="M16 2v4" /><path d="M8 2v4" /><path d="M3 10h18" /><path d="m14 14-4 4" /><path d="m10 14 4 4" /></>),
  people: svg(16, <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /></>),
  info: svg(16, <><circle cx="12" cy="12" r="10" /><path d="M12 16v-4" /><path d="M12 8h.01" /></>),
  mail: svg(16, <><rect width="20" height="16" x="2" y="4" rx="2" /><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" /></>),
};

/*
 * The row wears the page's own card language: the raised surface, hairline and
 * shadow of the access grid and the KPI card (management-ui-shared's
 * manageDepth variables, with flat fallbacks where the raised look is off),
 * the header's button for Listing ▾, and the quick actions' icon wells in the
 * menu. Nothing is tinted: the state is a dot and a word, never a pill.
 */
export const LISTING_ROW_CSS = `
.emui-lr{display:flex;align-items:stretch;margin:0 0 20px;border-radius:14px;background:var(--mg-surf,#fff);border:var(--mg-hair,1px solid color-mix(in srgb,var(--mg-ink,#18181b) 10%,transparent));box-shadow:var(--mg-raised,none);position:relative}
.emui-lr-cell{display:flex;flex-direction:column;justify-content:center;gap:5px;padding:14px 22px;min-width:0;border-right:1px solid color-mix(in srgb,var(--mg-ink,#18181b) 8%,transparent)}
.emui-lr-grow{flex:1;border-right:0}
.emui-lr-k{font-size:12.5px;font-weight:500;color:#a1a1aa;white-space:nowrap}
.emui-lr-v{display:flex;align-items:center;gap:9px;min-width:0;font-size:15px;font-weight:600;color:var(--mg-ink,#18181b);white-space:nowrap}
.emui-lr-name{overflow:hidden;text-overflow:ellipsis}
.emui-lr-av{width:26px;height:26px;border-radius:50%;flex:none;object-fit:cover;border:1px solid color-mix(in srgb,var(--mg-ink,#18181b) 8%,transparent);background:var(--mg-paper,#fff)}
.emui-lr-av.emui-lr-sq{border-radius:7px}
.emui-lr-mono{display:inline-flex;align-items:center;justify-content:center;background:var(--mg-well,color-mix(in srgb,var(--mg-ink,#151515) 5%,transparent));color:var(--mg-ink2,#52525b);font-size:12px;font-weight:600}
.emui-lr-state{display:inline-flex;align-items:center;gap:7px;font-size:13.5px;font-weight:400;color:#71717a}
.emui-lr-dot{width:8px;height:8px;border-radius:50%;background:#22a447;box-shadow:0 0 0 3px rgba(34,164,71,.14)}
.emui-lr-dot.is-paused{background:#a1a1aa;box-shadow:0 0 0 3px rgba(161,161,170,.18)}
.emui-lr-can{font-weight:500;font-size:14.5px;white-space:normal;flex-wrap:wrap;gap:2px 8px}
.emui-lr-note{font-weight:400;font-size:13.5px;color:#71717a}
.emui-lr-note::before{content:"·";margin-right:8px;color:var(--mg-track,#d4d4d8)}
.emui-lr-menuwrap{position:relative;flex:none;display:flex;align-items:center;padding:0 14px 0 4px}
.emui-lr-btn{display:inline-flex;align-items:center;gap:8px;height:44px;padding:0 14px 0 18px;border-radius:10px;font:inherit;font-size:14px;font-weight:500;color:var(--mg-ink,#151515);cursor:pointer}
.emui-lr-btn svg{color:#71717a;transition:transform .15s ease}
.emui-lr-btn[aria-expanded="true"] svg{transform:rotate(180deg)}
.emui-lr-btn:focus-visible,.emui-lr-item:focus-visible{outline:2px solid var(--brand-color,#18181b);outline-offset:2px}
.emui-lr-menu{position:absolute;right:14px;top:calc(100% + 4px);z-index:30;width:340px;max-width:calc(100vw - 32px);background:var(--mg-paper,#fff);border:1px solid color-mix(in srgb,var(--mg-ink,#18181b) 10%,transparent);border-radius:14px;box-shadow:0 1px 2px rgba(24,24,27,.06),0 16px 36px -12px rgba(24,24,27,.24);padding:6px;box-sizing:border-box}
.emui-lr-item{display:flex;gap:12px;align-items:center;width:100%;min-height:56px;padding:8px 10px;border:0;border-radius:10px;background:transparent;text-align:left;font:inherit;color:var(--mg-ink,#18181b);cursor:pointer;box-sizing:border-box}
.emui-lr-item:hover{background:rgba(24,24,27,.04)}
.emui-lr-item.has-rule{margin-top:6px;position:relative}
.emui-lr-item.has-rule::before{content:"";position:absolute;left:10px;right:10px;top:-4px;height:1px;background:rgba(24,24,27,.08)}
.emui-lr-ico{width:36px;height:36px;border-radius:10px;flex:none;display:flex;align-items:center;justify-content:center;background:var(--mg-well-flat,linear-gradient(180deg,#fafafa,#ececee));color:var(--mg-ink2,#52525b);box-shadow:0 1px 0 var(--mg-shine,rgba(255,255,255,.9)) inset,0 1px 2px rgba(24,24,27,.08)}
.emui-lr-item.is-danger{color:var(--mg-danger,#b42318)}
.emui-lr-item.is-danger .emui-lr-ico{background:var(--mg-danger-wash,#fdecea);color:var(--mg-danger,#b42318);box-shadow:none}
.emui-lr-item.is-danger:hover{background:rgba(180,35,24,.05)}
.emui-lr-il{display:block;font-size:14.5px;font-weight:600}
.emui-lr-ih{display:block;margin-top:2px;font-size:12.5px;line-height:1.4;color:#71717a}
.emui-lr-item.is-danger .emui-lr-ih{color:rgba(180,35,24,.7)}
.emui-lr-notes{display:flex;flex-direction:column;gap:10px}
@media (max-width:899px){
  .emui-lr{flex-wrap:wrap}
  .emui-lr-cell[data-cell="owner"],.emui-lr-cell[data-cell="listed"]{flex:1 1 50%;border-bottom:1px solid color-mix(in srgb,var(--mg-ink,#18181b) 8%,transparent)}
  .emui-lr-cell[data-cell="listed"]{border-right:0}
  .emui-lr-grow{flex:1 1 0}
}
@media (max-width:639px){
  .emui-lr{flex-direction:column}
  .emui-lr-cell{border-right:0;border-bottom:1px solid color-mix(in srgb,var(--mg-ink,#18181b) 8%,transparent);padding:12px 16px}
  .emui-lr-cell[data-cell="owner"],.emui-lr-cell[data-cell="listed"]{flex:none}
  .emui-lr-can{flex-direction:column;align-items:flex-start}
  .emui-lr-note::before{display:none}
  .emui-lr-menuwrap{padding:12px 16px 14px}
  .emui-lr-btn{width:100%;justify-content:center}
  .emui-lr-menu{left:16px;right:16px;width:auto}
}
`;
