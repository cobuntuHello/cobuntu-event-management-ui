"use client";

import * as React from "react";
import { Check, Eye, Tag } from "lucide-react";
import { ModalShell as SharedModalShell, V2WindowProvider, WizardMotionStyles } from "@cobuntu/management-ui-shared";
import { useEventT } from "../create-wizard/i18n";

/**
 * "Price": show the ticket prices, or keep them to be announced (board
 * PtPrice, docs/features/price-tba.md in the backend). Opened from the Price
 * tile on Manage > Pricing.
 *
 * Two answers to one question. Showing the prices does not open sign-up:
 * that still follows "Sign-up opens", which the note names so the host knows
 * what happens next. Nobody is emailed either way.
 */
export function PriceWindow({
  priceTba,
  shownPrice,
  signupSetting,
  onSave,
  onClose,
  saving,
  error,
}: {
  priceTba: boolean;
  /** The cheapest ticket, formatted ("€8"), or null with no priced ticket. */
  shownPrice: string | null;
  /** What "Sign-up opens" is set to, as its tile says it ("When I open it"). */
  signupSetting: string;
  onSave: (priceTba: boolean) => void;
  onClose: () => void;
  saving?: boolean;
  error?: string | null;
}) {
  const t = useEventT("eventsUi.manageUi.priceTba");
  const [tba, setTba] = React.useState<boolean>(priceTba);

  const options: Array<{ tba: boolean; icon: React.ReactNode; title: string; sub: string; testId: string }> = [
    {
      tba: false, icon: <Eye size={19} strokeWidth={1.9} />, title: t("show"),
      sub: shownPrice ? t("showSub", { price: shownPrice }) : t("showSubNoPrice"), testId: "price-choice-show",
    },
    { tba: true, icon: <Tag size={19} strokeWidth={1.9} />, title: t("tba"), sub: t("tbaSub"), testId: "price-choice-tba" },
  ];

  return (
    <V2WindowProvider>
    <WizardMotionStyles />
    <SharedModalShell onClose={onClose} width="w-full sm:w-[520px]" icon={<Tag />} title={t("title")} subtitle={t("subtitle")} maxHeight="90vh" footer={
      <div className="flex items-center gap-3">
        <span className="flex-1 text-xs text-zinc-500">{t("foot")}</span>
        <button type="button" onClick={() => onSave(tba)} disabled={saving} className="cw2-pribtn" data-testid="price-save">
          {t("save")}
        </button>
      </div>
    }>
      <div data-testid="price-window" className="cw2-wrise">
        <div role="radiogroup" aria-label={t("title")} className="mt-5 flex flex-col gap-2.5">
          {options.map((o) => {
            const picked = o.tba === tba;
            return (
              <button key={o.testId} type="button" role="radio" aria-checked={picked} data-testid={o.testId}
                onClick={() => setTba(o.tba)} className="cw2-tile">
                {/* The picked answer's icon becomes a check. */}
                <span aria-hidden className="flex h-10 w-10 flex-none items-center justify-center rounded-[13px]" style={picked ? { background: "var(--text-color, #18181b)", color: "var(--bg-color, #fff)" } : { background: "var(--mg-well-flat,#f4f4f5)", color: "var(--mg-ink2,#3f3f46)" }}>
                  {picked ? <Check size={18} strokeWidth={2.6} /> : o.icon}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
                  <span className="text-[15px] font-medium">{o.title}</span>
                  <span className="text-[13px] text-zinc-500">{o.sub}</span>
                </span>
              </button>
            );
          })}
        </div>
        <p className="mx-0.5 mt-3 text-xs leading-relaxed text-zinc-500" data-testid="price-note">{t("note", { setting: signupSetting })}</p>
        {error && <p className="mx-0.5 mt-3 text-[13px] text-[color:var(--mg-danger,#b42318)]" role="alert">{error}</p>}
      </div>
    </SharedModalShell>
    </V2WindowProvider>
  );
}
