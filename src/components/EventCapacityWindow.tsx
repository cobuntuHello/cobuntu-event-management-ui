"use client";

import * as React from "react";
import { Users } from "lucide-react";
import { ModalShell } from "../ui/modal-shell";
import { useEventT } from "../create-wizard/i18n";
import { EventCapacitySection } from "./PriceEditModal/EventCapacitySection";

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

  return (
    <ModalShell onClose={onClose} width="w-full sm:w-[520px]">
      <div className="px-5 pb-1 pt-6">
        <span className="flex h-[52px] w-[52px] items-center justify-center rounded-full bg-zinc-100 text-zinc-700" aria-hidden>
          <Users size={22} strokeWidth={1.75} />
        </span>
        <h3 className="mt-4 text-[22px] font-bold tracking-tight text-zinc-900">{t("capacityRowTitle")}</h3>
        <p className="mt-1.5 text-[14px] leading-relaxed text-zinc-600">{tcap("help")}</p>
        <div className="mt-5">
          <EventCapacitySection
            value={draft}
            onChange={setDraft}
            taken={taken}
            ticketCapacities={tickets.map((x) => x.capacity)}
          />
        </div>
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
