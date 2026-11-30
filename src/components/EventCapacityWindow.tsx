"use client";

import * as React from "react";
import { Info, Minus, Plus, Ticket, Users } from "lucide-react";
import { ModalShell } from "../ui/modal-shell";
import { useEventT } from "../create-wizard/i18n";
import { capacityOutcome } from "./PriceEditModal/EventCapacitySection";

/**
 * The event's places, in a window of their own, opened from the "Event
 * capacity" row on the Tickets & sign-up step (T-422 / creation wizard v2).
 *
 * It used to be a section buried inside the ticket list's modal, which is
 * where nobody looked: the row on the step is what makes it findable. The
 * control, its hints and the "which fills first" sentence are the section's own,
 * unchanged. This only gives them a window, with Save holding the change until
 * it is pressed, so closing the window leaves the event as it was.
 *
 * `taken` is the floor: places already sold cannot be taken away. A new event
 * has sold none.
 */
export function EventCapacityWindow({
  value,
  taken,
  tickets,
  onSave,
  onClose,
}: {
  /** The number as typed; "" = not set. */
  value: string;
  taken: number;
  /** The tickets' own limits (null = a ticket with none). */
  tickets: Array<{ name: string; capacity: number | null }>;
  onSave: (next: string) => void;
  onClose: () => void;
}) {
  const t = useEventT("eventsUi.manageUi.eventForm");
  const tcap = useEventT("eventsUi.manageUi.eventCapacitySection");
  const [draft, setDraft] = React.useState(value);
  const on = draft.trim() !== "";
  const n = parseInt(draft, 10);
  const set = on && Number.isFinite(n);
  const floor = Math.max(1, taken);
  const bump = (dir: number) => setDraft(String(Math.max(floor, (set ? n : floor) + dir)));
  const caps = tickets.map((x) => x.capacity);
  const outcome = set ? capacityOutcome(n, caps) : null;
  const stepBtn = "flex h-11 w-10 items-center justify-center border-0 bg-transparent text-zinc-700 cursor-pointer";
  const tile = "cw2-row flex items-center gap-3.5 rounded-xl bg-white px-4 py-2.5 min-h-[64px] w-full text-left";

  return (
    <ModalShell onClose={onClose} width="w-full sm:w-[520px]" icon={<Users size={22} strokeWidth={1.75} />}>
      <div className="px-5 pb-1 pt-6" data-testid="capacity-window-v2">
        <h3 className="text-[22px] font-bold tracking-tight text-zinc-900">{t("capacityRowTitle")}</h3>
        <p className="mt-1.5 text-[14px] leading-relaxed text-zinc-600">{tcap("help")}</p>

        <button
          type="button" role="switch" aria-checked={on} className={`${tile} mt-5`}
          onClick={() => setDraft(on ? "" : String(Math.max(floor, caps.every((c) => c != null) ? (caps as number[]).reduce((a, c) => a + c, 0) : floor)))}
        >
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[15px] font-medium">{tcap("limitTitle")}</span>
            <span className="text-[13px] text-zinc-500">{on ? tcap("limitOnHint") : tcap("limitOffHint")}</span>
          </span>
          <span aria-hidden className="relative h-6 w-10 flex-none rounded-full transition-colors" style={{ background: on ? "var(--primary-btn-bg, var(--brand-color, #cc8450))" : "#d4d4d8" }}>
            <span className="absolute top-[3px] h-[18px] w-[18px] rounded-full bg-[#fff] transition-all" style={{ left: on ? 19 : 3 }} />
          </span>
        </button>

        {on && (
          <div className={`${tile} mt-2.5`}>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[15px] font-medium">{tcap("placesTitle")}</span>
              <span className="text-[13px] text-zinc-500" data-testid="event-capacity-status">
                {tcap("placesHint")}{taken > 0 ? `. ${tcap("taken", { taken })}` : ""}
              </span>
            </span>
            <span className="flex flex-none items-center rounded-[10px] bg-zinc-100">
              <button type="button" aria-label={tcap("oneFewer")} className={stepBtn} onClick={() => bump(-1)}><Minus className="h-4 w-4" /></button>
              <input
                aria-label={tcap("placesTitle")} value={draft} inputMode="numeric"
                onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, ""))}
                className="!border-0 !bg-transparent !shadow-none !rounded-none !h-auto !min-h-0 !ring-0 !px-0 w-12 p-0 text-center text-[17px] font-bold outline-none"
              />
              <button type="button" aria-label={tcap("oneMore")} className={stepBtn} onClick={() => bump(1)}><Plus className="h-4 w-4" /></button>
            </span>
          </div>
        )}

        {on && tickets.length > 0 && (
          <div className="mt-[18px] rounded-[14px] bg-white px-4 pb-1 pt-1.5 shadow-sm">
            <p className="mb-1.5 mt-2.5 text-[11px] font-semibold uppercase tracking-[.07em] text-zinc-500">{tcap("fitTitle")}</p>
            {tickets.map((x, i) => (
              <div key={i} className="flex items-center gap-3 border-t border-zinc-100 py-3">
                <Ticket className="h-4 w-4 shrink-0 text-zinc-400" />
                <span className="flex min-w-0 flex-1 flex-col gap-px">
                  <span className="truncate text-sm font-medium">{x.name}</span>
                  <span className="text-xs text-zinc-500">{x.capacity != null ? tcap("fitOwn", { capacity: set ? n : 0 }) : tcap("fitNoLimit")}</span>
                </span>
                <b className="text-sm tabular-nums">{x.capacity != null ? tcap("upTo", { n: x.capacity }) : tcap("noLimit")}</b>
              </div>
            ))}
            {outcome && outcome.kind !== "exact" && (
              <div className="flex items-start gap-2.5 border-t border-zinc-100 py-3">
                <Info className="mt-px h-4 w-4 shrink-0 text-[#a65a2a]" />
                <span className="text-[13px] leading-relaxed text-zinc-700">
                  {outcome.kind === "over" ? tcap("outcomeOver", { total: outcome.total, capacity: outcome.capacity })
                    : outcome.kind === "under" ? tcap("outcomeUnder", { total: outcome.total, capacity: outcome.capacity })
                    : tcap("outcomeUncapped", { capacity: outcome.capacity })}
                </span>
              </div>
            )}
          </div>
        )}
        {on && <p className="mx-0.5 mt-3 text-xs leading-relaxed text-zinc-500">{tcap("ceilingNote")}</p>}
      </div>
      <div className="mt-6 flex items-center justify-between gap-3 border-t border-zinc-200/70 px-5 py-4">
        <span className="text-[12px] text-zinc-500">{t("capacityWindowFoot")}</span>
        <button
          type="button"
          onClick={() => onSave(draft)}
          className="rounded-[10px] px-6 py-2.5 text-[15px] font-semibold"
          style={{ background: "var(--primary-btn-bg, var(--brand-color, #cc8450))", color: "var(--brand-contrast, #fff)" }}
        >
          {t("save")}
        </button>
      </div>
    </ModalShell>
  );
}
