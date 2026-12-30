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
 * Asked only when there is something to tell and someone to tell it to. If the
 * preview cannot be fetched (an older backend, a network blip), the editor
 * saves exactly as it did before, without asking and without emailing.
 */

import * as React from "react";
import { ChevronLeft, Users, BellRing } from "lucide-react";
import { useEventManagementConfig, useJsonHeaders, useUpdateEvent, useEventManageClient } from "../config";
import { useEventT } from "../create-wizard/i18n";
import { ModalHeading } from "../ui/modal-heading";

export interface EventUpdatePreview {
  changedFields: Array<{ key: string; label: string }>;
  recipients: { total: number; withAccount: number; emailOnly: number };
  email: { from: string; subject: string; html: string } | null;
}

/**
 * The width the step needs for the email to read at full size. A literal, so
 * Tailwind's class scanner sees both variants in source.
 */
export const NOTIFY_STEP_WIDTH = "w-full sm:w-[640px]";

/** The email's own design width; narrower frames scale it down to fit. */
const EMAIL_WIDTH = 600;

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
  preview: EventUpdatePreview;
  saving: boolean;
  onBack: () => void;
  /** true = save and email the attendees; false = save only. */
  onConfirm: (notify: boolean) => void;
  /**
   * The server emails people about this change whatever the host picks (the
   * first date of an event that was "to be announced", or taking the date back), so "Save only" is not
   * offered: it would promise a silence that does not happen.
   */
  alwaysEmails?: boolean;
}

export function NotifyAttendeesStep({ preview, saving, onBack, onConfirm, alwaysEmails = false }: StepProps) {
  const t = useEventT("eventsUi.manageUi.notifyAttendees");
  const { total, withAccount, emailOnly } = preview.recipients;
  const onlyTheLink = preview.changedFields.length > 0 && preview.changedFields.every((c) => c.key === "onlineUrl");

  return (
    <div className="flex flex-col gap-3.5">
      <button
        type="button"
        onClick={onBack}
        disabled={saving}
        className="self-start inline-flex items-center gap-1.5 min-h-8 text-[13px] font-medium text-zinc-500 hover:text-zinc-800 cursor-pointer disabled:opacity-50"
      >
        <ChevronLeft className="h-3.5 w-3.5" aria-hidden /> {t("backToEditing")}
      </button>

      <ModalHeading icon={<BellRing />} title={onlyTheLink ? t("titleLink") : t("titleChange")} />

      <div className="flex items-center gap-2.5">
        <span className="h-8 w-8 shrink-0 rounded-lg bg-zinc-100 text-zinc-600 flex items-center justify-center" aria-hidden>
          <Users className="h-4 w-4" />
        </span>
        <p className="text-[13px] text-zinc-600">
          <span className="font-semibold text-zinc-900">{t("registered", { count: total })}</span>
          {withAccount > 0 && emailOnly > 0 && <> · {t("split", { withAccount, emailOnly })}</>}
        </p>
      </div>

      {preview.email ? (
        <EmailFrame email={preview.email} total={total} />
      ) : (
        <p className="rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-[13px] text-zinc-600">{t("previewUnavailable")}</p>
      )}

      {preview.email && <p className="text-xs text-zinc-500">{t("exactly")}</p>}

      {/* Pinned to the bottom of the screen: these two buttons are what saves
          the edit, so they are in view without scrolling past the email. The
          negative margins cover ModalShell's padding. */}
      <div className="sticky -bottom-4 -mx-6 -mb-6 flex gap-2 rounded-b-xl border-t border-zinc-100 bg-white px-6 pt-3 pb-6">
        {!alwaysEmails && (
          <button
            type="button"
            onClick={() => onConfirm(false)}
            disabled={saving}
            className="flex-1 min-h-11 rounded-[10px] border border-zinc-200 bg-white text-sm font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer disabled:opacity-50"
          >
            {t("saveOnly")}
          </button>
        )}
        <button
          type="button"
          onClick={() => onConfirm(true)}
          disabled={saving}
          className="flex-1 min-h-11 rounded-[10px] bg-zinc-900 text-sm font-semibold text-white hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
        >
          {saving ? t("saving") : t("saveAndEmail", { count: total })}
        </button>
      </div>
    </div>
  );
}

/**
 * The email in a sandboxed frame: its own styles cannot reach the page, and a
 * sandbox with no permissions runs no script and follows no link. Scaled down
 * to fit when the frame is narrower than the email (a phone), the way an inbox
 * preview is, rather than cropped.
 */
function EmailFrame({ email, total }: { email: NonNullable<EventUpdatePreview["email"]>; total: number }) {
  const t = useEventT("eventsUi.manageUi.notifyAttendees");
  const boxRef = React.useRef<HTMLDivElement>(null);
  const [scale, setScale] = React.useState(1);

  React.useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () => {
      const width = el.clientWidth;
      if (width > 0) setScale(Math.min(1, width / EMAIL_WIDTH));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const doc = React.useMemo(
    () => `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:var(--mg-well-flat,#f3f2ef)}body{zoom:${scale.toFixed(3)}}</style></head><body>${email.html}</body></html>`,
    [email.html, scale],
  );

  return (
    <div className="rounded-xl border border-zinc-200 overflow-hidden">
      <div className="px-3.5 py-2.5 border-b border-zinc-200 bg-white flex flex-col gap-0.5 min-w-0">
        <span className="text-sm font-semibold text-zinc-900 break-words">{email.subject}</span>
        <span className="text-xs text-zinc-500 break-words">{t("from", { from: email.from, count: total })}</span>
      </div>
      <div ref={boxRef} className="bg-[color:var(--mg-well-flat,#f3f2ef)]">
        <iframe
          title={t("frameTitle")}
          sandbox=""
          srcDoc={doc}
          className="block w-full h-[50vh] max-h-[380px] border-0"
        />
      </div>
    </div>
  );
}
