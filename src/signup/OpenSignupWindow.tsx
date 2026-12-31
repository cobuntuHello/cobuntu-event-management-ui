"use client";

import * as React from "react";
import { CalendarClock, Check, Zap } from "lucide-react";
import { ModalShell as SharedModalShell, V2WindowProvider, WizardMotionStyles } from "@cobuntu/management-ui-shared";
import { useEventT } from "../create-wizard/i18n";
import { EmailPreviewFrame } from "../components/EmailPreviewFrame";
import { SignupApiError, type EventSignup, type SignupApi } from "./api";
import { formatOpensAt } from "./format";
import { fromLocalInput, toLocalInput } from "./SignupOpensWindow";

/**
 * "Open sign-up" (tickets soon, board TsOpenSignup): open now or on a date,
 * and whether the interest list gets its one email, with that email shown as
 * they will get it (the community's own template, so its wording is edited in
 * the community's email settings, like every other platform email).
 */
export function OpenSignupWindow({
  api,
  signup,
  timezone,
  onDone,
  onClose,
}: {
  api: SignupApi;
  signup: EventSignup;
  timezone?: string | null;
  /** After opening or scheduling: the message to toast. */
  onDone: (message: string) => void;
  onClose: () => void;
}) {
  const t = useEventT("eventsUi.manageUi.signupOpens");
  const listCount = signup.interestList ? signup.interest?.total ?? 0 : 0;
  const [when, setWhen] = React.useState<"now" | "date">(signup.opensAt ? "date" : "now");
  const [at, setAt] = React.useState<string>(signup.opensAt ? toLocalInput(signup.opensAt) : "");
  const [notify, setNotify] = React.useState<boolean>(signup.notifyList);
  const [preview, setPreview] = React.useState<{ subject: string; html: string } | "loading" | "failed">("loading");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (listCount === 0) return;
    let cancelled = false;
    api.preview()
      .then((p) => { if (!cancelled) setPreview({ subject: p.subject, html: p.html }); })
      .catch(() => { if (!cancelled) setPreview("failed"); });
    return () => { cancelled = true; };
  }, [api, listCount]);

  const atIso = when === "date" && at ? fromLocalInput(at) : null;
  const badDate = when === "date" && (!atIso || new Date(atIso).getTime() <= Date.now());
  // Price to be announced: sign-up can't open until the price is shown
  // (the backend answers 409 PRICE_NOT_ANNOUNCED). Say so before they try.
  const priceHidden = signup.priceTba === true;

  async function go() {
    if (busy || badDate || priceHidden) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.open({ at: when === "date" ? atIso : null, notifyList: notify });
      onDone(res.scheduledFor ? t("scheduled", { date: formatOpensAt(res.scheduledFor, timezone) })
        : res.notified > 0 ? t("openedEmailed", { count: res.notified }) : t("opened"));
    } catch (e) {
      setError(e instanceof SignupApiError && e.code === "NO_TICKETS" ? t("needsTicket")
        : e instanceof SignupApiError && e.code === "PRICE_NOT_ANNOUNCED" ? t("needsPrice")
        // No date and a paid ticket: opening would email the list about a page that is still closed.
        : e instanceof SignupApiError && e.code === "EVENT_NOT_SCHEDULED" ? t("needsDate")
        : e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const choices: Array<{ id: "now" | "date"; icon: React.ReactNode; title: string; sub: string }> = [
    { id: "now", icon: <Zap size={19} strokeWidth={1.9} />, title: t("openWhenNow"), sub: t("openWhenNowSub") },
    { id: "date", icon: <CalendarClock size={19} strokeWidth={1.9} />, title: t("openWhenDate"), sub: t("openWhenDateSub") },
  ];

  return (
    <V2WindowProvider>
    <WizardMotionStyles />
    <SharedModalShell onClose={onClose} width="w-full sm:w-[560px]" icon={<CalendarClock />} title={t("openTitle")} subtitle={t("openSubtitle")} maxHeight="90vh" footer={
      <div className="flex items-center justify-end gap-3">
        <button type="button" onClick={go} disabled={busy || badDate || priceHidden} className="cw2-pribtn" data-testid="open-signup-go">
          {when === "date" ? t("scheduleButton") : t("openButton")}
        </button>
      </div>
    }>
      <div data-testid="open-signup-window" className="cw2-wrise">
        <div role="radiogroup" aria-label={t("openTitle")} className="mt-5 flex flex-col gap-2.5">
          {choices.map((c) => {
            const picked = c.id === when;
            return (
              <button key={c.id} type="button" role="radio" aria-checked={picked} className="cw2-tile"
                data-testid={`open-signup-${c.id}`} onClick={() => setWhen(c.id)}>
                <span aria-hidden className="flex h-10 w-10 flex-none items-center justify-center rounded-[13px]"
                  style={picked ? { background: "var(--text-color, #18181b)", color: "var(--bg-color, #fff)" } : { background: "var(--mg-well-flat,#f4f4f5)", color: "var(--mg-ink2,#3f3f46)" }}>
                  {picked ? <Check size={18} strokeWidth={2.6} /> : c.icon}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
                  <span className="text-[15px] font-medium">{c.title}</span>
                  <span className="text-[13px] text-zinc-500">{c.sub}</span>
                </span>
              </button>
            );
          })}
        </div>

        {when === "date" && (
          <label className="mt-3 block">
            <span className="mb-1.5 block text-[13px] font-medium text-zinc-700">{t("dateLabel")}</span>
            <input type="datetime-local" value={at} min={toLocalInput(new Date().toISOString())}
              onChange={(e) => setAt(e.target.value)} data-testid="open-signup-at"
              className="h-11 w-full rounded-[10px] border border-black/[.12] bg-[color:var(--mg-paper,#fff)] px-3 text-[15px] outline-none focus:border-zinc-400" />
            {at && badDate && <span className="mt-1.5 block text-[13px] text-[color:var(--mg-danger,#b42318)]">{t("datePast")}</span>}
          </label>
        )}

        {signup.interestList && (
          <button type="button" role="switch" aria-checked={notify} className="cw2-tile mt-4"
            data-testid="open-signup-notify" onClick={() => setNotify(!notify)} disabled={listCount === 0}>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
              <span className="text-[15px] font-medium">{t("emailList")}</span>
              <span className="text-[13px] text-zinc-500">{t("emailListSub", { count: listCount })}</span>
            </span>
            <span aria-hidden className="relative h-6 w-10 flex-none rounded-full transition-colors" style={{ background: notify && listCount > 0 ? "var(--primary-btn-bg, var(--brand-color, #cc8450))" : "var(--mg-track,#d4d4d8)" }}>
              {/* fixed-colour: the dot is white off, and what reads on the brand colour on */}
              <span className="absolute top-[3px] h-[18px] w-[18px] rounded-full transition-all" style={{ background: notify && listCount > 0 ? "var(--brand-contrast,#fff)" : "#fff", left: notify && listCount > 0 ? 19 : 3 }} />
            </span>
          </button>
        )}

        {notify && listCount > 0 && (
          <div className="mt-4" data-testid="open-signup-preview">
            <p className="mb-1.5 text-[12.5px] font-medium text-zinc-500">{t("previewTitle")}</p>
            {preview === "loading" ? (
              <p className="text-[13px] text-zinc-500">{t("previewLoading")}</p>
            ) : preview === "failed" ? (
              <p className="text-[13px] text-zinc-500">{t("previewFailed")}</p>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-black/[.08] bg-[color:var(--mg-paper,#fff)]">
                <p className="truncate border-b border-black/[.07] px-4 py-2.5 text-[13.5px] font-semibold text-zinc-900">{preview.subject}</p>
                <EmailPreviewFrame title={preview.subject} html={preview.html} className="h-80" />
              </div>
            )}
            <p className="mx-0.5 mt-2 text-xs leading-relaxed text-zinc-500">{t("previewEdit")}</p>
          </div>
        )}

        {priceHidden && !error && <p className="mx-0.5 mt-3 text-[13px] text-[color:var(--mg-warn,#b45309)]" data-testid="open-signup-needs-price">{t("needsPrice")}</p>}
        {error && <p className="mx-0.5 mt-3 text-[13px] text-[color:var(--mg-danger,#b42318)]" role="alert" data-testid="open-signup-error">{error}</p>}
      </div>
    </SharedModalShell>
    </V2WindowProvider>
  );
}
