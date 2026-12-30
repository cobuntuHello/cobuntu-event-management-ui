"use client";

import * as React from "react";
import { CalendarClock, CalendarDays, Check, Hand, Zap } from "lucide-react";
import { ModalShell as SharedModalShell, V2WindowProvider, WizardMotionStyles } from "@cobuntu/management-ui-shared";
import { useEventT } from "../create-wizard/i18n";
import { choiceOf, type SignupChoice, type SignupDraft } from "./api";

/**
 * "Sign-up opens": when tickets go on sale (tickets soon,
 * docs/features/tickets-soon.md in the backend). Opened from the row on the
 * wizard's Tickets & sign-up step and from the tile on Manage > Pricing; the
 * same window as Event capacity, so the step keeps its one-row-per-setting
 * look (board TsSignupOpens).
 *
 * Three answers to one question: Now (today's behaviour), On a date (opens by
 * itself), When I open it (from Manage). Below them, the interest list switch:
 * a "Notify me" button on the event page while it is closed.
 *
 * Save hands the draft back; the caller decides what saving means (the wizard
 * keeps it for the create call, Manage PUTs it). `opening` lets Manage say
 * that saving "Now" on a closed event opens sign-up and emails the list.
 */
export function SignupOpensWindow({
  value,
  onSave,
  onClose,
  opening,
  saving,
  error,
}: {
  value: SignupDraft;
  onSave: (next: SignupDraft) => void;
  onClose: () => void;
  /** Manage, event closed: how many people the list holds (Now opens it). */
  opening?: { listCount: number } | null;
  saving?: boolean;
  error?: string | null;
}) {
  const t = useEventT("eventsUi.manageUi.signupOpens");
  const [choice, setChoice] = React.useState<SignupChoice>(value.priceTba && choiceOf(value) === "now" ? "manual" : choiceOf(value));
  const [when, setWhen] = React.useState<string>(value.opensAt ? toLocalInput(value.opensAt) : "");
  const [interestList, setInterestList] = React.useState<boolean>(value.interestList);

  const at = choice === "date" && when ? fromLocalInput(when) : null;
  const dateMissing = choice === "date" && !at;
  const datePast = choice === "date" && !!at && new Date(at).getTime() <= Date.now();
  const opensNow = !!opening && choice === "now";
  // Price to be announced: sign-up can't open "Now" (it opens after the
  // price is announced), so that answer is left out.
  const priceTba = value.priceTba === true;

  const options: Array<{ id: SignupChoice; icon: React.ReactNode; title: string; sub: string }> = [
    ...(priceTba ? [] : [{ id: "now" as const, icon: <Zap size={19} strokeWidth={1.9} />, title: t("now"), sub: t("nowSub") }]),
    { id: "date", icon: <CalendarClock size={19} strokeWidth={1.9} />, title: t("onDate"), sub: t("onDateSub") },
    { id: "manual", icon: <Hand size={19} strokeWidth={1.9} />, title: t("manual"), sub: t("manualSub") },
  ];

  function save() {
    if (dateMissing || datePast) return;
    onSave({
      opensLater: choice !== "now",
      opensAt: choice === "date" ? at : null,
      interestList,
      // Kept as it came in: the Price setting has its own window. Sent only
      // when on, so a plain sign-up save carries just the sign-up fields.
      ...(value.priceTba ? { priceTba: true } : {}),
    });
  }

  // V2WindowProvider + the motion styles: the wizard's window look on Manage
  // too (the same pairing as ActionDialog). Inside the wizard both are already
  // there; React de-duplicates the hoisted <style>.
  return (
    <V2WindowProvider>
    <WizardMotionStyles />
    <SharedModalShell onClose={onClose} width="w-full sm:w-[520px]" icon={<CalendarDays />} title={t("title")} subtitle={t("subtitle")} maxHeight="90vh" footer={
      <div className="flex items-center gap-3">
        <span className="flex-1 text-xs text-zinc-500">{opensNow ? t("openNowFoot", { count: opening!.listCount }) : t("foot")}</span>
        <button type="button" onClick={save} disabled={saving || dateMissing || datePast} className="cw2-pribtn" data-testid="signup-opens-save">
          {opensNow ? t("openNowButton") : t("save")}
        </button>
      </div>
    }>
      <div data-testid="signup-opens-window" className="cw2-wrise">
        <div role="radiogroup" aria-label={t("title")} className="mt-5 flex flex-col gap-2.5">
          {options.map((o) => {
            const picked = o.id === choice;
            return (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={picked}
                data-testid={`signup-choice-${o.id}`}
                onClick={() => setChoice(o.id)}
                className="cw2-tile"
              >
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

        {choice === "date" && (
          <label className="mt-3 block">
            <span className="mb-1.5 block text-[13px] font-medium text-zinc-700">{t("dateLabel")}</span>
            <input
              type="datetime-local"
              data-testid="signup-opens-at"
              value={when}
              min={toLocalInput(new Date().toISOString())}
              onChange={(e) => setWhen(e.target.value)}
              className="h-11 w-full rounded-[10px] border border-black/[.12] bg-[color:var(--mg-paper,#fff)] px-3 text-[15px] outline-none focus:border-zinc-400"
            />
            {datePast && <span className="mt-1.5 block text-[13px] text-[color:var(--mg-danger,#b42318)]" data-testid="signup-opens-past">{t("datePast")}</span>}
          </label>
        )}

        {choice !== "now" && (
          <button
            type="button" role="switch" aria-checked={interestList} className="cw2-tile mt-4"
            data-testid="signup-interest-switch"
            onClick={() => setInterestList(!interestList)}
          >
            <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
              <span className="text-[15px] font-medium">{t("interestList")}</span>
              <span className="text-[13px] text-zinc-500">{t("interestListSub")}</span>
            </span>
            <span aria-hidden className="relative h-6 w-10 flex-none rounded-full transition-colors" style={{ background: interestList ? "var(--primary-btn-bg, var(--brand-color, #cc8450))" : "var(--mg-track,#d4d4d8)" }}>
              {/* fixed-colour: the dot is white off, and what reads on the brand colour on */}
              <span className="absolute top-[3px] h-[18px] w-[18px] rounded-full transition-all" style={{ background: interestList ? "var(--brand-contrast,#fff)" : "#fff", left: interestList ? 19 : 3 }} />
            </span>
          </button>
        )}

        {choice !== "now" && <p className="mx-0.5 mt-3 text-xs leading-relaxed text-zinc-500">{priceTba ? t("closedNotePriceTba") : t("closedNote")}</p>}
        {error && <p className="mx-0.5 mt-3 text-[13px] text-[color:var(--mg-danger,#b42318)]" role="alert">{error}</p>}
      </div>
    </SharedModalShell>
    </V2WindowProvider>
  );
}

/** "2027-02-05T18:00" in the viewer's zone, for a datetime-local input. */
export function toLocalInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** The input's local value back to ISO, or null. */
export function fromLocalInput(v: string): string | null {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
