"use client";

import * as React from "react";
import { Lock, Minus, Plus, Ticket } from "lucide-react";
import { WizardMotionStyles } from "@cobuntu/management-ui-shared";
import { useEventT } from "../../create-wizard/i18n";
import { parseCapacity } from "./capacity";

/**
 * "Places" on the Edit ticket window (T-449, boards T449-PlacesUnlimited and
 * T449-PlacesLimitedZero): an explicit Unlimited | Limited choice, and the
 * stepper only once Limited is picked.
 *
 * It replaces an input whose EMPTY value meant unlimited. That made 0
 * impossible to say (an empty box and a 0 looked like the same thing to every
 * check downstream) and made "unlimited" something a host had to infer from a
 * placeholder.
 *
 * `limited` is local state, not derived from `value`: while Limited is picked
 * the box never goes blank (a cleared box reads as 0), so a host retyping a
 * number cannot flip the ticket to unlimited by accident. Unlimited stores "",
 * Limited stores the digits, 0 included.
 */
export interface PlacesFieldProps {
  /** The draft's capacity: "" = unlimited, digits = limited (0 allowed). */
  value: string;
  onChange: (next: string) => void;
  /** The floor: tickets already sold (a limit can never drop below them). */
  min?: number;
  /** The ceiling: the event's shared places, when the event has a capacity. */
  max?: number;
  /** Shown under the title while Unlimited, in place of the default line. */
  unlimitedSub?: React.ReactNode;
  /** data-testid on the line under the title. */
  subTestId?: string;
}

const SEG_BTN: React.CSSProperties = {
  height: 38,
  minWidth: 92,
  padding: "0 14px",
  border: 0,
  borderRadius: 9,
  background: "transparent",
  font: "inherit",
  fontSize: 14,
  fontWeight: 500,
  color: "var(--mg-ink2,#52525b)",
  cursor: "pointer",
};
const SEG_ON: React.CSSProperties = {
  background: "var(--mg-paper,#fff)",
  color: "var(--mg-ink,#18181b)",
  fontWeight: 600,
  boxShadow: "0 1px 2px rgba(0,0,0,.08), 0 0 0 1px rgba(21,21,21,.12)",
};
const STEP_BTN: React.CSSProperties = {
  display: "flex",
  height: 44,
  width: 44,
  alignItems: "center",
  justifyContent: "center",
  border: 0,
  background: "transparent",
  color: "var(--mg-ink2,#3f3f46)",
  cursor: "pointer",
};

export function PlacesField({ value, onChange, min = 0, max, unlimitedSub, subTestId }: PlacesFieldProps) {
  const tx = useEventT("eventsUi.manageUi.tierEditView");
  const [limited, setLimited] = React.useState(() => parseCapacity(value) != null);
  // The last limit typed, so Unlimited then Limited again brings it back.
  const lastLimit = React.useRef<string>(parseCapacity(value) != null ? String(parseCapacity(value)) : "");

  const clamp = (n: number) => {
    const floored = Math.max(min, n);
    return max != null ? Math.min(max, floored) : floored;
  };
  const current = parseCapacity(value);

  const pick = (next: boolean) => {
    if (next === limited) return;
    setLimited(next);
    if (!next) {
      if (current != null) lastLimit.current = String(current);
      onChange("");
      return;
    }
    const back = parseCapacity(lastLimit.current);
    onChange(String(clamp(back ?? min)));
  };

  const setNumber = (n: number) => {
    const next = String(clamp(n));
    lastLimit.current = next;
    onChange(next);
  };

  const n = current ?? min;
  const atFloor = n <= min;
  const atCeil = max != null && n >= max;
  const soldOut = limited && current != null && current <= min;

  return (
    <div
      className="cw2-tile"
      style={{ cursor: "default", display: "block", padding: "12px 12px 12px 16px" }}
      data-testid="places-field"
    >
      {/* The tile look lives in the wizard's stylesheet; the manage page's
          editor has no wizard around it, so bring it along (React de-dupes it). */}
      <WizardMotionStyles />
      <div className="flex items-center gap-[14px]">
        <span className="cw2-ico"><Ticket size={18} /></span>
        <span className="cw2-tt">
          <b>{tx("places")}</b>
          <span data-testid={subTestId}>
            {limited ? tx("placesLimitedSub") : unlimitedSub ?? tx("placesUnlimitedSub")}
          </span>
        </span>
        <span
          role="group"
          aria-label={tx("places")}
          className="flex-none"
          style={{ display: "inline-flex", alignItems: "center", gap: 2, padding: 3, borderRadius: 12, background: "var(--mg-well-flat,#f4f4f5)" }}
        >
          <button
            type="button"
            aria-pressed={!limited}
            onClick={() => pick(false)}
            style={{ ...SEG_BTN, ...(!limited ? SEG_ON : null) }}
          >
            {tx("unlimited")}
          </button>
          <button
            type="button"
            aria-pressed={limited}
            onClick={() => pick(true)}
            style={{ ...SEG_BTN, ...(limited ? SEG_ON : null) }}
          >
            {tx("limited")}
          </button>
        </span>
      </div>
      {limited && (
        <div className="flex flex-wrap items-center gap-x-[14px] gap-y-2" style={{ marginTop: 10, paddingLeft: 32 }}>
          <span style={{ display: "inline-flex", alignItems: "center", borderRadius: 10, background: "var(--mg-well-flat,#f4f4f5)", flex: "none" }}>
            <button
              type="button"
              aria-label={tx("oneFewer")}
              disabled={atFloor}
              onClick={() => setNumber(n - 1)}
              style={{ ...STEP_BTN, color: atFloor ? "var(--mg-track,#d4d4d8)" : "var(--mg-ink2,#3f3f46)", cursor: atFloor ? "default" : "pointer" }}
            >
              <Minus className="h-4 w-4" />
            </button>
            <input
              aria-label={tx("places")}
              inputMode="numeric"
              value={value}
              onChange={(e) => {
                // A cleared box is 0, never "": blank would read as unlimited.
                const digits = e.target.value.replace(/[^0-9]/g, "");
                const typed = digits === "" ? 0 : parseInt(digits, 10);
                const next = String(max != null ? Math.min(max, typed) : typed);
                lastLimit.current = next;
                onChange(next);
              }}
              // The floor applies once the host stops typing, so "1" on the way
              // to "12" is not bumped up to what is already sold.
              onBlur={() => { if (current != null && current < min) setNumber(min); }}
              className="cw2-bare"
              style={{ width: 64, textAlign: "center", fontSize: 16, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}
            />
            <button
              type="button"
              aria-label={tx("oneMore")}
              disabled={atCeil}
              onClick={() => setNumber(n + 1)}
              style={{ ...STEP_BTN, color: atCeil ? "var(--mg-track,#d4d4d8)" : "var(--mg-ink2,#3f3f46)", cursor: atCeil ? "default" : "pointer" }}
            >
              <Plus className="h-4 w-4" />
            </button>
          </span>
          {soldOut && (
            <span
              className="flex items-center gap-2"
              style={{ fontSize: 13, color: "var(--mg-warn,#b45309)", fontWeight: 500 }}
              data-testid="places-sold-out"
            >
              <Lock size={15} color="#b45309" aria-hidden />
              {tx("placesSoldOut")}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
