"use client";

import * as React from "react";
import { Banknote, Check } from "lucide-react";
import { ModalShell as SharedModalShell } from "@cobuntu/management-ui-shared";
import { useEventT } from "../create-wizard/i18n";
import { SUPPORTED_CURRENCIES } from "./PriceEditModal/types";

/**
 * The currency's name in the page's language, from the browser, so the picker
 * needs no copy per currency per locale. Falls back to the ISO code.
 *
 * A local copy of product-management-ui's helper: the two packages are
 * siblings and neither depends on the other (same reason as useStripeStatus).
 */
export function currencyDisplayName(code: string): string {
  try {
    const lang = typeof document !== "undefined" && document.documentElement.lang ? document.documentElement.lang : "en";
    const name = new Intl.DisplayNames([lang], { type: "currency" }).of(code);
    return name ? name.charAt(0).toUpperCase() + name.slice(1) : code;
  } catch {
    return code;
  }
}

export function currencySymbolOf(code: string): string {
  return SUPPORTED_CURRENCIES.find((c) => c.code === code)?.symbol || code;
}

/**
 * ONE currency for the whole event (T-519), opened from the "Currency" row on
 * the Tickets & sign-up step. Every ticket, member price and donation follows
 * it, so a checkout never mixes currencies. Save holds the choice until
 * pressed, as the capacity window does. The manage page opens it too, from
 * the Tickets header, and saves through PUT /events/:id/currency. Per-ticket
 * currencies are a later step.
 */
export function EventCurrencyWindow({
  value, onSave, onClose, saving = false,
}: {
  value: string;
  onSave: (next: string) => void;
  onClose: () => void;
  /** /manage: the change is being saved to the server; Save waits. */
  saving?: boolean;
}) {
  const tf = useEventT("eventsUi.manageUi.eventForm");
  const tb = useEventT("eventsUi.manageUi.basicsStep");
  const [draft, setDraft] = React.useState(value);
  return (
    <SharedModalShell
      onClose={onClose} width="w-full sm:w-[520px]" maxHeight="90vh" icon={<Banknote />}
      title={tf("currencyRowTitle")}
      subtitle={tf("currencyWindowSub")}
      footer={
        <div className="flex items-center gap-3">
          <span className="flex-1 text-xs text-zinc-500">{tf("currencyWindowFoot")}</span>
          <button type="button" onClick={() => onSave(draft)} disabled={saving} aria-busy={saving || undefined} className="cw2-pribtn" data-testid="currency-save">{tf("save")}</button>
        </div>
      }
    >
      <div className="cw2-wrise flex flex-col gap-0.5" role="radiogroup" aria-label={tf("currencyRowTitle")}>
        {SUPPORTED_CURRENCIES.map((c) => {
          const picked = c.code === draft;
          return (
            <button
              key={c.code}
              type="button"
              role="radio"
              aria-checked={picked}
              onClick={() => setDraft(c.code)}
              data-testid={`currency-option-${c.code}`}
              className="flex min-h-[52px] w-full items-center gap-3.5 rounded-[14px] px-3.5 text-left transition-colors"
              style={picked ? { background: "color-mix(in srgb, var(--cw2-accent, #cc8450) 14%, var(--mg-paper,#fff))" } : undefined}
            >
              {/* Picked: the leading symbol becomes the check. */}
              <span
                aria-hidden
                className="flex h-10 w-10 flex-none items-center justify-center rounded-full text-[14px] font-bold"
                style={picked ? { background: "var(--mg-paper,#fff)", color: "var(--cw2-edge, #3f5a46)" } : { background: "var(--mg-well-flat,#f4f4f5)", color: "var(--mg-ink2,#3f3f46)" }}
              >
                {picked ? <Check size={18} strokeWidth={2.4} /> : c.symbol}
              </span>
              <span className={`flex-1 text-[15px] text-zinc-900 ${picked ? "font-semibold" : "font-medium"}`}>{currencyDisplayName(c.code)}</span>
              <span className="text-[13px] text-zinc-500">{c.code}</span>
            </button>
          );
        })}
        {/* Away from the euro, the note the price field carries (multi-currency
            MC-D3, Terms 12.1: understandable and not hidden). */}
        {draft.toUpperCase() !== "EUR" && (
          <p className="mt-1.5 px-3.5 text-[11.5px] leading-snug text-zinc-500" data-testid="payouts-in-euros-note">
            {tb("payoutsInEuros")}
          </p>
        )}
      </div>
    </SharedModalShell>
  );
}
