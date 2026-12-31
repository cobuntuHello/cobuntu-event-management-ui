"use client";

/**
 * "Tell your attendees?" — the step between pressing Save on a change people
 * need to hear about (the event's name, date and time, or location and link)
 * and that change being saved.
 *
 * Why it exists: the manage page's field editors saved silently. The old edit
 * drawer asked "notify attendees?", and when the page was redesigned into one
 * editor per field that question was lost, so a host could add a meeting link,
 * move the date or change the venue and nobody registered would hear about it.
 *
 * What it shows is the actual email, not a description of it: the backend
 * builds it with the same code that sends it (community template, branding,
 * language) from the edit as proposed, and says who would get it. The host
 * then saves with or without sending, in one click.
 *
 * The choice is on the left and the email on the right, inside a phone, which
 * is where most people will read it. On a phone it is a drawer from the bottom:
 * the email at reading size, the two buttons under it.
 *
 * Asked only when there is something to tell and someone to tell it to. If the
 * preview cannot be fetched (an older backend, a network blip), the editor
 * saves exactly as it did before, without asking and without emailing.
 */

import * as React from "react";
import { CalendarDays, ChevronLeft, Languages, Link2, MailX, MapPin, PenLine, Users, X } from "lucide-react";
import { useEventManagementConfig, useJsonHeaders, useUpdateEvent, useEventManageClient } from "../config";
import { useEventT } from "../create-wizard/i18n";
import { SharedModalShell } from "../ui/modal-shell";
import { EmailPreviewFrame } from "./EmailPreviewFrame";
import { PILL_RADIUS } from "./manageTable";

export interface EventUpdatePreview {
  changedFields: Array<{ key: string; label: string }>;
  recipients: { total: number; withAccount: number; emailOnly: number };
  email: { from: string; subject: string; html: string } | null;
}

/**
 * Save an event edit, asking first when it changes something attendees should
 * hear about. `save(body)` resolves "saved" (nothing to ask, already saved) or
 * "asked" (the step is showing: render `pending`, then call `confirm`).
 */
/*
 * `ended`: the event is over. A rename then is tidying (Dec 2026: name and
 * the like stay editable after the end), not news for the people who came,
 * so it saves without asking whether to email them.
 */
export function useSaveWithNotify(communityTag: string, eventId: string, opts: { ended?: boolean } = {}) {
  const client = useEventManageClient();
  const updateEvent = useUpdateEvent();
  const { apiBaseUrl } = useEventManagementConfig();
  const jsonHeaders = useJsonHeaders();
  const [pending, setPending] = React.useState<{ body: Record<string, unknown>; preview: EventUpdatePreview } | null>(null);

  const fetchPreview = React.useCallback(async (body: Record<string, unknown>): Promise<EventUpdatePreview | null> => {
    try {
      const res = await client.fetch("email.updatePreview", { communityTag, eventId },
        { method: "POST", headers: jsonHeaders(), body: JSON.stringify(body) },
      );
      if (!res.ok) return null;
      const data = await res.json();
      return Array.isArray(data?.changedFields) && data?.recipients ? (data as EventUpdatePreview) : null;
    } catch {
      return null;
    }
  }, [apiBaseUrl, communityTag, eventId, jsonHeaders]);

  const save = React.useCallback(async (body: Record<string, unknown>): Promise<"saved" | "asked"> => {
    const preview = opts.ended ? null : await fetchPreview(body);
    if (preview && preview.changedFields.length > 0 && preview.recipients.total > 0) {
      setPending({ body, preview });
      return "asked";
    }
    await updateEvent(communityTag, eventId, body);
    return "saved";
  }, [fetchPreview, updateEvent, communityTag, eventId, opts.ended]);

  /** Save the pending edit, emailing the attendees when `notify` is true. */
  const confirm = React.useCallback(async (notify: boolean) => {
    if (!pending) return;
    await updateEvent(communityTag, eventId, { ...pending.body, notifyAttendees: notify });
  }, [pending, updateEvent, communityTag, eventId]);

  const back = React.useCallback(() => setPending(null), []);

  return { pending, save, confirm, back };
}

interface StepProps {
  /** For the sender's logo: the event's communities carry it. */
  event: any;
  preview: EventUpdatePreview;
  saving: boolean;
  onBack: () => void;
  onClose: () => void;
  /** true = save and email the attendees; false = save only. */
  onConfirm: (notify: boolean) => void;
}

/** "Finance Social Club <fsc@cobuntu.com>" as its name and its address. */
function parseSender(from: string): { name: string; address: string } {
  const m = /^\s*"?(.*?)"?\s*<([^>]+)>\s*$/.exec(from);
  return m ? { name: m[1] || m[2]!, address: m[2]! } : { name: from, address: "" };
}

const CHANGE_ICONS: Record<string, React.ReactNode> = {
  dateTime: <CalendarDays />,
  physicalLocation: <MapPin />,
  onlineUrl: <Link2 />,
};

export function NotifyAttendeesStep({ event, preview, saving, onBack, onClose, onConfirm }: StepProps) {
  const t = useEventT("eventsUi.manageUi.notifyAttendees");
  const { total, withAccount, emailOnly } = preview.recipients;
  // Which button was pressed, so "Saving..." shows on that one.
  const [choice, setChoice] = React.useState<boolean | null>(null);
  const choose = (notify: boolean) => {
    setChoice(notify);
    onConfirm(notify);
  };

  // The server names a changed field in English; the ones it can send are named here.
  const names: Record<string, string> = {
    name: t("changedName"),
    dateTime: t("changedDateTime"),
    physicalLocation: t("changedLocation"),
    onlineUrl: t("changedLink"),
    description: t("changedDescription"),
  };
  const changed = preview.changedFields.map((c) => names[c.key] ?? c.label).join(", ");

  return (
    <SharedModalShell
      onClose={onClose}
      hideCloseButton
      sheetOnPhone
      maxHeight="93dvh"
      width="w-full max-w-full sm:w-[560px] md:w-[860px]"
      className="emui-modal-panel overflow-hidden rounded-t-[22px] sm:rounded-[20px]"
    >
      {/* Edge to edge: the negative margins are the shell's body padding exactly.
          The height is set, so the email fills what the choice leaves; 14px is
          the drawer's handle. */}
      <div className="relative -mx-6 -my-5 flex h-[min(744px,calc(93dvh_-_14px))] flex-col md:h-[min(568px,90vh)] md:flex-row">
        <div className="contents md:flex md:w-[348px] md:flex-none md:flex-col md:overflow-y-auto md:px-6 md:pb-6 md:pt-5">
          <div className="flex flex-none items-center gap-3 px-5 pb-3.5 pt-1.5 sm:pr-16 sm:pt-5 md:mb-[18px] md:p-0">
            <button
              type="button"
              onClick={onBack}
              disabled={saving}
              aria-label={t("backToEditing")}
              className="flex h-11 w-11 flex-none cursor-pointer items-center justify-center rounded-full disabled:opacity-50 md:h-10 md:w-10"
              style={{ background: "color-mix(in srgb, var(--text-color, #18181b) 6%, transparent)" }}
            >
              <ChevronLeft className="h-[18px] w-[18px]" aria-hidden />
            </button>
            <FittedTitle>{t("title")}</FittedTitle>
          </div>

          <div className="flex flex-none flex-wrap gap-x-5 gap-y-1.5 px-5 pb-4 md:flex-col md:flex-nowrap md:gap-0 md:p-0">
            <Fact icon={(preview.changedFields.length === 1 && CHANGE_ICONS[preview.changedFields[0]!.key]) || <PenLine />} label={t("whatChanged")}>
              {changed}
            </Fact>
            <Fact
              icon={<Users />}
              label={t("whoGetsIt")}
              detail={withAccount > 0 && emailOnly > 0 ? t("split", { withAccount, emailOnly }) : undefined}
            >
              {t("registered", { count: total })}
            </Fact>
            <Fact icon={<Languages />} label={t("language")} className="hidden md:flex">{t("eachOwn")}</Fact>
          </div>

          <div
            className="order-last flex flex-none flex-row-reverse gap-2.5 border-t px-5 pb-[max(1.625rem,env(safe-area-inset-bottom))] pt-3 md:order-none md:mt-auto md:flex-col md:border-0 md:p-0 md:pt-4"
            style={{ borderColor: "color-mix(in srgb, var(--text-color, #18181b) 9%, transparent)" }}
          >
            <button
              type="button"
              onClick={() => choose(true)}
              disabled={saving}
              className="min-h-11 flex-1 cursor-pointer px-3 py-2 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-50 md:flex-none"
              style={{ borderRadius: PILL_RADIUS, background: "var(--mg-fill,var(--brand-color,#18181b))", color: "var(--mg-on-fill,var(--brand-contrast,#fff))" }}
            >
              {saving && choice !== false ? t("saving") : t("saveAndEmail", { count: total })}
            </button>
            <button
              type="button"
              onClick={() => choose(false)}
              disabled={saving}
              className="min-h-11 flex-none cursor-pointer px-5 py-2 text-sm font-semibold transition-[filter,opacity] hover:brightness-95 disabled:opacity-50"
              style={{ borderRadius: PILL_RADIUS, background: "color-mix(in srgb, var(--text-color, #18181b) 7%, transparent)" }}
            >
              {saving && choice === false ? t("saving") : t("saveOnly")}
            </button>
          </div>
        </div>

        <div className="relative flex min-h-0 flex-1 flex-col bg-[color:var(--mg-well-flat,#f5f4f2)] md:overflow-hidden md:bg-[color:var(--brand-color,#18181b)]">
          <PhoneScreen>
            {preview.email ? (
              <Email email={preview.email} event={event} frameTitle={t("frameTitle")} />
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-3.5 px-8 pb-10 text-center">
                <MailX className="h-[30px] w-[30px] opacity-60" strokeWidth={1.7} aria-hidden />
                <p className="text-[15px] leading-[23px]">{t("previewUnavailable")}</p>
              </div>
            )}
          </PhoneScreen>
        </div>

        <CloseButton onClose={onClose} />
      </div>
    </SharedModalShell>
  );
}

/**
 * The title on one line, large. A community's headline font can be narrow
 * (Bebas Neue) or wide (Poppins); one that would wrap at the large size steps
 * down instead of filling the column. No made-up bold for a font without one.
 */
function FittedTitle({ children }: { children: React.ReactNode }) {
  const ref = React.useRef<HTMLHeadingElement>(null);
  React.useLayoutEffect(() => {
    let gone = false;
    const fit = () => {
      const el = ref.current;
      if (!el || gone) return;
      Object.assign(el.style, { fontSize: "28px", lineHeight: "30px" });
      if (el.offsetHeight > 40) Object.assign(el.style, { fontSize: "20px", lineHeight: "25px" });
    };
    fit();
    // Again once the headline font is in: the one standing in for it has other widths.
    document.fonts?.ready.then(fit);
    return () => { gone = true; };
  }, []);
  return (
    <h2 ref={ref} className="min-w-0 flex-1 font-semibold [font-synthesis:none]" style={{ fontFamily: "var(--heading-font, inherit)" }}>
      {children}
    </h2>
  );
}

/** One fact about the email: a labelled row beside it, or an icon and its value on a phone. */
function Fact({ icon, label, detail, className = "flex", children }: { icon: React.ReactNode; label: string; detail?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={`min-w-0 items-center gap-2 md:min-h-[60px] md:gap-3.5 md:py-1.5 ${className}`}>
      <span aria-hidden className="flex-none text-[color:var(--mg-ink2,#52525b)] [&_svg]:h-[17px] [&_svg]:w-[17px] md:[&_svg]:h-5 md:[&_svg]:w-5">{icon}</span>
      <div className="min-w-0">
        <p className="sr-only text-[13px] leading-[18px] text-[color:var(--mg-ink2,#52525b)] md:not-sr-only">{label}</p>
        <p className="break-words text-sm font-medium leading-5 md:text-[15px] md:font-semibold md:leading-[21px]">{children}</p>
        {detail && <p className="hidden text-[13px] leading-[18px] text-[color:var(--mg-ink2,#52525b)] md:block">{detail}</p>}
      </div>
    </div>
  );
}

/**
 * Beside the choice, a phone cut off by the window's edge. It stops at that
 * edge rather than running under it, so the email inside scrolls to its end.
 * On a real phone there is nothing to draw: the content just fills the drawer.
 */
function PhoneScreen({ children }: { children: React.ReactNode }) {
  return (
    // fixed-colour: a phone and its white screen; neither follows the community's theme.
    <div className="flex min-h-0 flex-1 flex-col md:absolute md:bottom-0 md:left-1/2 md:top-11 md:w-[320px] md:-translate-x-1/2 md:overflow-hidden md:rounded-t-[46px] md:border-[9px] md:border-b-0 md:border-[#111] md:bg-white md:text-[#0a0a0a] md:shadow-[0_24px_50px_rgba(0,0,0,.32)]">
      <div aria-hidden className="hidden flex-none justify-between px-6 pb-1.5 pt-3 text-xs font-semibold leading-4 md:flex">
        <span>9:41</span>
        {/* fixed-colour: the phone's camera */}
        <span className="h-5 w-[74px] rounded-full bg-[#111]" />
        <span className="mt-0.5 h-[11px] w-[22px] rounded-[3px] border-[1.5px] border-current" />
      </div>
      {children}
    </div>
  );
}

/** The email under its sender and subject, the way an inbox shows it. */
function Email({ email, event, frameTitle }: { email: NonNullable<EventUpdatePreview["email"]>; event: any; frameTitle: string }) {
  const { name, address } = parseSender(email.from);
  // By name, not "this page's community": an event in several communities is emailed by one of them.
  const logo = (event?.communities ?? []).map((c: any) => c?.community).find((c: any) => c?.name === name)?.iconUrl;
  return (
    <>
      <div className="flex flex-none items-center gap-3 px-5 pb-3 pt-4 md:gap-2.5 md:border-b md:border-black/[.09] md:px-4 md:pt-2">
        {logo ? (
          <img src={logo} alt="" className="h-10 w-10 flex-none rounded-full object-cover md:h-8 md:w-8" />
        ) : (
          <span
            aria-hidden
            className="flex h-10 w-10 flex-none items-center justify-center rounded-full text-sm font-semibold md:h-8 md:w-8"
            style={{ background: "var(--brand-color,#18181b)", color: "var(--brand-contrast,#fff)" }}
          >
            {name.charAt(0).toUpperCase()}
          </span>
        )}
        {/* An inbox on a phone leads with who; in the drawer, where the window already says who, with what. */}
        <div className="flex min-w-0 flex-1 flex-col md:flex-col-reverse">
          <p className="truncate text-[15px] font-semibold leading-[21px] md:text-xs md:font-normal md:leading-4 md:opacity-65">{email.subject}</p>
          <p className="truncate text-[13px] leading-[18px] md:font-semibold">
            {name}
            {address && <span className="opacity-65 md:hidden"> · {address}</span>}
          </p>
        </div>
      </div>
      <EmailPreviewFrame
        title={frameTitle}
        html={email.html}
        designWidth={368}
        className="mx-4 min-h-0 flex-1 overflow-hidden rounded-t-[14px] border border-b-0 border-black/[.09] md:mx-0 md:rounded-none md:border-0"
      />
    </>
  );
}

/** On the community's colour beside the phone, on the window itself when there is no room for it. A drawer has none: it is pulled down. */
function CloseButton({ onClose }: { onClose: () => void }) {
  const tc = useEventT("eventsUi.manageUi.overviewCommon");
  return (
    <button
      type="button"
      onClick={onClose}
      aria-label={tc("close")}
      className="absolute right-5 top-[18px] hidden h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[color:color-mix(in_srgb,var(--text-color,#18181b)_6%,transparent)] sm:flex md:bg-[color:color-mix(in_srgb,var(--brand-contrast,#fff)_16%,transparent)] md:text-[color:var(--brand-contrast,#fff)]"
    >
      <X className="h-[18px] w-[18px]" aria-hidden />
    </button>
  );
}
