"use client";

import * as React from "react";
import { CalendarClock } from "lucide-react";
import { useUpdateEvent } from "../config";
import { useEventT } from "../create-wizard/i18n";
import { useCan } from "../lib/manageAccess";
import type { EventSignup } from "./api";
import { formatDay } from "./format";
import { UndatedTermsWindow } from "./UndatedTermsWindow";

/**
 * Manage > Pricing, taking money before the date is set. One note, three
 * states: the offer to agree to the terms, the deadline once agreed, and, on an
 * event that has its date now, when it must be over. Nothing at all on every
 * other event, and on a backend older than the feature (`undatedTerms` absent).
 */
export function UndatedSalesNote({ event, communityTag, takesDonations, onUpdate, showToast }: {
  event: { id: string; startDate?: string | null; timezone?: string | null; signup?: EventSignup };
  communityTag: string;
  takesDonations: boolean;
  onUpdate: () => void;
  showToast: (msg: string) => void;
}) {
  const t = useEventT("eventsUi.manageUi.undatedSales");
  const updateEvent = useUpdateEvent();
  // The server takes the agreement from the Owner or a Co-host only.
  const canAgree = useCan("publish");
  const [open, setOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const s = event.signup;
  if (!s || typeof s.undatedTerms !== "boolean") return null;
  const day = (iso: string) => formatDay(iso, event.timezone);

  let title: string;
  let body: string;
  let offer = false;
  if (event.startDate) {
    if (!s.endBy) return null;
    title = t("endByTitle", { endBy: day(s.endBy) });
    body = t("endByBody");
  } else if (s.undatedTerms) {
    title = t("onTitle");
    body = s.setDateBy && s.endBy ? t("onSetBy", { setBy: day(s.setDateBy), endBy: day(s.endBy) }) : t("onNoSales");
  } else {
    if (!canAgree || !(s.needsDate === true || takesDonations)) return null;
    offer = true;
    title = t("offerTitle");
    body = t("offerBody");
  }

  async function agree() {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await updateEvent(communityTag, event.id, { acceptUndatedTerms: true });
      setOpen(false);
      showToast(t("accepted"));
      onUpdate();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div data-testid="undated-sales-note" className="flex flex-col gap-3 rounded-[14px] border border-black/[.08] bg-white px-[18px] py-4 sm:flex-row sm:items-center">
      <span className="flex min-w-0 flex-1 items-start gap-3">
        <CalendarClock className="mt-0.5 h-[18px] w-[18px] shrink-0 text-zinc-600" aria-hidden />
        <span className="min-w-0">
          <span className="block text-[15px] font-semibold text-zinc-900">{title}</span>
          <span className="mt-0.5 block text-[13.5px] leading-relaxed text-zinc-600">{body}</span>
        </span>
      </span>
      {offer && (
        <button type="button" onClick={() => { setError(null); setOpen(true); }} data-testid="undated-offer"
          className="inline-flex h-11 shrink-0 items-center justify-center rounded-[10px] bg-zinc-900 px-4 text-[14px] font-medium text-white cursor-pointer transition-colors hover:bg-zinc-800">
          {t("offerButton")}
        </button>
      )}
      {open && <UndatedTermsWindow onAgree={agree} onClose={() => setOpen(false)} saving={saving} error={error} />}
    </div>
  );
}
