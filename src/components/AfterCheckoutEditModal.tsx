"use client";

import { useEffect, useState } from "react";
import { Select } from "@cobuntu/management-ui-shared";
import { ModalShell } from "../ui/modal-shell";
import { useEventManagementConfig, useJsonHeaders, useEventManageClient } from "../config";
import { useEventT } from "../create-wizard/i18n";
import { CircleCheck } from "lucide-react";
import { ModalHeading, MODAL_BUTTON_PRIMARY, MODAL_BUTTON_PRIMARY_STYLE, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE } from "../ui/modal-heading";

export interface AfterCheckoutEditModalProps {
  event: any;
  communityTag: string;
  /**
   * Offer the membership upsell. It is a community's offer, so only a leader
   * of the community that owns the event may set it (`viewerCanUseUpsell` on
   * the event read). Without it the choices are the normal confirmation and
   * sending the buyer to a page, which a member may set on their own event.
   * Defaults to true, today's behaviour for the hosts that do not pass it.
   */
  allowUpsell?: boolean;
  onClose: () => void;
  onSaved: () => void;
  showToast: (msg: string) => void;
}

type Mode = "NATIVE" | "MEMBERSHIP_UPSELL" | "EXTERNAL";
interface Segment { id: string; name: string }

/**
 * After checkout — feat/purchase-flow-upsell.
 *
 * Per-event choice of what a buyer sees AFTER paying: the normal Cobuntu
 * confirmation (NATIVE), a membership upsell to a promoted tier
 * (MEMBERSHIP_UPSELL), or a 302 to the seller's own post-checkout page
 * (EXTERNAL, "Send to a page"). Distinct from the landing page, which is the
 * PRE-purchase detail page.
 *
 * On a community's own event a leader with EVENTS_MANAGE sets all three. On a
 * member's own event the member sets NATIVE or EXTERNAL; the upsell stays
 * community-only (`allowUpsell`). The after-checkout route enforces the same.
 */
export function AfterCheckoutEditModal({
  event,
  communityTag,
  allowUpsell = true,
  onClose,
  onSaved,
  showToast,
}: AfterCheckoutEditModalProps) {
  const client = useEventManageClient();
  const { apiBaseUrl } = useEventManagementConfig();
  const jsonHeaders = useJsonHeaders();
  const t = useEventT("eventsUi.manageUi.afterCheckoutEditModal");
  const tc = useEventT("eventsUi.manageUi.overviewCommon");

  const [mode, setMode] = useState<Mode>(
    event.afterCheckoutMode === "EXTERNAL" || (allowUpsell && event.afterCheckoutMode === "MEMBERSHIP_UPSELL")
      ? event.afterCheckoutMode
      : "NATIVE",
  );
  const [segmentId, setSegmentId] = useState<string>(event.upsellSegmentId || "");
  const [headline, setHeadline] = useState<string>(event.upsellHeadline || "");
  const [ctaLabel, setCtaLabel] = useState<string>(event.upsellCtaLabel || "");
  const [postCheckoutUrl, setPostCheckoutUrl] = useState<string>(event.postCheckoutUrl || "");
  const [segments, setSegments] = useState<Segment[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // The tiers are only for the upsell; without it there is nothing to load.
    if (!allowUpsell) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await client.fetch("community.segments", { communityTag, eventId: event.id }, { headers: jsonHeaders() });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        const list = Array.isArray(data) ? data : data?.segments || [];
        if (!cancelled) setSegments(list.map((s: any) => ({ id: s.id, name: s.name })));
      } catch { /* leave empty */ }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const urlValid = mode !== "EXTERNAL" || /^https:\/\/[^\s]+$/.test(postCheckoutUrl.trim());
  const segmentValid = mode !== "MEMBERSHIP_UPSELL" || !!segmentId;

  async function save() {
    if (!urlValid) { showToast(t("urlInvalidToast")); return; }
    if (!segmentValid) { showToast(t("chooseTierToast")); return; }
    setSaving(true);
    try {
      const res = await client.fetch("event.setAfterCheckout", { communityTag, eventId: event.id }, {
        method: "PUT",
        headers: jsonHeaders(),
        body: JSON.stringify({
          afterCheckoutMode: mode,
          upsellSegmentId: mode === "MEMBERSHIP_UPSELL" ? segmentId : null,
          upsellHeadline: mode === "MEMBERSHIP_UPSELL" ? headline.trim() || null : null,
          upsellCtaLabel: mode === "MEMBERSHIP_UPSELL" ? ctaLabel.trim() || null : null,
          postCheckoutUrl: mode === "EXTERNAL" ? postCheckoutUrl.trim() : null,
        }),
      });
      if (res.ok) {
        showToast(t("updated"));
        onSaved();
      } else {
        const err = await res.json().catch(() => ({}));
        showToast(err.error || t("failed"));
      }
    } catch {
      showToast(tc("failedToUpdate"));
    } finally {
      setSaving(false);
    }
  }

  const input = "w-full px-3 py-2 text-[13px] border rounded-lg focus:outline-none focus:ring-2 focus:ring-zinc-900/10 placeholder:text-zinc-400 border-zinc-200 focus:border-zinc-400";

  return (
    <ModalShell onClose={onClose} width="w-full sm:w-[560px]">
      <ModalHeading onClose={onClose} icon={<CircleCheck />} title={t("title")} subtitle={t("subtitle")} className="mb-4" />

      <div role="radiogroup" aria-label={t("title")} className="grid grid-cols-1 gap-2">
        {([
          { v: "NATIVE", title: t("nativeTitle"), description: t("nativeBody") },
          { v: "MEMBERSHIP_UPSELL", title: t("upsellTitle"), description: t("upsellBody") },
          { v: "EXTERNAL", title: t("externalTitle"), description: t("externalBody") },
        ] as const).filter((opt) => allowUpsell || opt.v !== "MEMBERSHIP_UPSELL").map((opt) => (
          <label
            key={opt.v}
            className={`relative flex gap-3 px-4 py-3 rounded-xl border-2 cursor-pointer transition-colors ${
              mode === opt.v ? "border-zinc-900 bg-zinc-50" : "border-zinc-200 bg-white hover:bg-zinc-50/60"
            }`}
          >
            <input type="radio" name="afterCheckoutMode" value={opt.v} checked={mode === opt.v} onChange={() => setMode(opt.v)} className="sr-only" />
            <span className={`mt-0.5 w-4 h-4 shrink-0 rounded-full border-2 flex items-center justify-center ${mode === opt.v ? "border-zinc-900" : "border-zinc-300"}`}>
              {mode === opt.v && <span className="w-2 h-2 rounded-full bg-zinc-900" />}
            </span>
            <span>
              <span className="block text-[13px] font-semibold text-zinc-900">{opt.title}</span>
              <span className="block text-[11.5px] text-zinc-500 mt-0.5 leading-snug">{opt.description}</span>
            </span>
          </label>
        ))}
      </div>

      {mode === "MEMBERSHIP_UPSELL" && (
        <div className="mt-4 space-y-2 border-t border-zinc-100 pt-4">
          <label className="block text-[12px] font-medium text-zinc-700">{t("promotedTier")}</label>
          {/* The shared Select, not the OS picker (T-456). */}
          <Select
            value={segmentId}
            onChange={setSegmentId}
            placeholder={t("chooseTier")}
            ariaLabel={t("promotedTier")}
            className="w-full text-[13px]"
            options={segments.map((s) => ({ value: s.id, label: s.name }))}
          />
          <input value={headline} onChange={(e) => setHeadline(e.target.value)} placeholder={t("headlinePlaceholder")} maxLength={140} className={input} />
          <input value={ctaLabel} onChange={(e) => setCtaLabel(e.target.value)} placeholder={t("ctaPlaceholder")} maxLength={40} className={input} />
        </div>
      )}

      {mode === "EXTERNAL" && (
        <div className="mt-4 border-t border-zinc-100 pt-4">
          <label className="block text-[12px] font-medium text-zinc-700 mb-1.5">{t("urlLabel")}</label>
          <input
            type="url"
            value={postCheckoutUrl}
            onChange={(e) => setPostCheckoutUrl(e.target.value)}
            placeholder="https://your-site.com/thank-you"
            className={`w-full px-3 py-2 text-[13px] font-mono border rounded-lg focus:outline-none focus:ring-2 focus:ring-zinc-900/10 placeholder:text-zinc-400 ${
              postCheckoutUrl && !urlValid ? "border-red-300 focus:border-red-400" : "border-zinc-200 focus:border-zinc-400"
            }`}
          />
          {postCheckoutUrl && !urlValid && <p className="text-[11px] text-red-600 mt-1">{t("urlInvalid")}</p>}
        </div>
      )}

      <div className="flex justify-end gap-2 mt-4">
        <button onClick={onClose} className={MODAL_BUTTON_SECONDARY} style={MODAL_BUTTON_SECONDARY_STYLE}>{tc("cancel")}</button>
        <button
          onClick={save}
          disabled={saving || !urlValid || !segmentValid}
          className={MODAL_BUTTON_PRIMARY} style={MODAL_BUTTON_PRIMARY_STYLE}
        >
          {saving ? tc("savingDots") : tc("save")}
        </button>
      </div>
    </ModalShell>
  );
}
