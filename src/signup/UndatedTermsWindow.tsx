"use client";

import * as React from "react";
import { CalendarClock, CalendarX, Landmark, Undo2 } from "lucide-react";
import { ModalShell as SharedModalShell, V2WindowProvider, WizardMotionStyles } from "@cobuntu/management-ui-shared";
import { useEventT } from "../create-wizard/i18n";

/**
 * The terms for taking money before an event has a date
 * (docs/features/dateless-signup.md in the backend, Release 3). Nothing sells
 * without a date until the Owner or a Co-host agrees here: the server keeps who
 * and when, and refuses the sale otherwise.
 *
 * The 60, 85, 7 and 14 days are the server's (packages/refund-math undatedEvents.ts).
 */
export function UndatedTermsWindow({ onAgree, onClose, saving, error, removesDate }: {
  onAgree: () => void;
  onClose: () => void;
  saving?: boolean;
  error?: string | null;
  /** Agreeing also takes the date off the event (the date dialog). */
  removesDate?: boolean;
}) {
  const t = useEventT("eventsUi.manageUi.undatedSales");
  const terms = [
    { icon: <Landmark size={19} strokeWidth={1.9} />, title: t("holdTitle"), body: t("holdBody") },
    { icon: <CalendarClock size={19} strokeWidth={1.9} />, title: t("deadlineTitle"), body: t("deadlineBody") },
    { icon: <Undo2 size={19} strokeWidth={1.9} />, title: t("refundTitle"), body: t("refundBody") },
    { icon: <CalendarX size={19} strokeWidth={1.9} />, title: t("missedTitle"), body: t("missedBody") },
  ];
  return (
    <V2WindowProvider>
      <WizardMotionStyles />
      <SharedModalShell onClose={onClose} width="w-full sm:w-[520px]" icon={<CalendarClock />} title={t("title")} subtitle={t("subtitle")} maxHeight="90vh" footer={
        <div className="flex items-center justify-end gap-3">
          <button type="button" onClick={onAgree} disabled={saving} className="cw2-pribtn" data-testid="undated-agree">
            {removesDate ? t("agreeAndSave") : t("agree")}
          </button>
        </div>
      }>
        <div data-testid="undated-terms-window" className="cw2-wrise">
          <ul className="mt-5 flex flex-col gap-4">
            {terms.map((term) => (
              <li key={term.title} className="flex items-start gap-3">
                <span aria-hidden className="flex h-10 w-10 flex-none items-center justify-center rounded-[13px]" style={{ background: "var(--mg-well-flat,#f4f4f5)", color: "var(--mg-ink2,#3f3f46)" }}>{term.icon}</span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-[15px] font-medium text-zinc-900">{term.title}</span>
                  <span className="text-[13.5px] leading-relaxed text-zinc-600">{term.body}</span>
                </span>
              </li>
            ))}
          </ul>
          {error && <p className="mx-0.5 mt-4 text-[13px] text-[color:var(--mg-danger,#b42318)]" role="alert">{error}</p>}
        </div>
      </SharedModalShell>
    </V2WindowProvider>
  );
}
