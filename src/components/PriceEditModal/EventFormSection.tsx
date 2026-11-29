"use client";

import { ChevronRight, ClipboardList } from "lucide-react";
import { FormStep } from "./steps/FormStep";
import { blankTier, formSummary, type SignupForm } from "./helpers";
import type { DraftTier } from "./types";
import { useEventT } from "../../create-wizard/i18n";

/**
 * The event's own sign-up form (T-421, approved on the creation wizard v2
 * canvas, 28 Nov 2026): one form for the whole event, asked by every ticket
 * that has none of its own, tickets added later too.
 *
 * Two pieces, both used by the ticket editor (PriceEditModal):
 *   - EventFormRow: the "Registration form" row under "For the whole event",
 *     saying what it asks and which tickets have their own instead;
 *   - EventFormView: the builder for it, the same FormStep a ticket's own form
 *     uses, pointed at the event (its endpoint, or the wizard's staged copy).
 */

/** "A", "A and B", "A, B and C". */
function joinNames(names: string[], and: string): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} ${and} ${names[names.length - 1]}`;
}

/** Who asks the event's form and who has their own, for the row and the view. */
export function eventFormCoverage(tiers: DraftTier[], mode: (t: DraftTier) => "event" | "own") {
  const named = tiers.filter((t) => !t.deleted);
  const name = (t: DraftTier) => t.name.trim() || "";
  return {
    following: named.filter((t) => mode(t) === "event").map(name).filter(Boolean),
    own: named.filter((t) => mode(t) === "own").map(name).filter(Boolean),
  };
}

export function EventFormRow({
  form,
  ownNames,
  onOpen,
}: {
  form: SignupForm | null;
  ownNames: string[];
  onOpen: () => void;
}) {
  const tx = useEventT("eventsUi.manageUi.sharedFormSection");
  const summary = formSummary(form);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group w-full flex items-center gap-3 rounded-2xl border border-zinc-200 bg-white px-4 py-3.5 text-left cursor-pointer hover:bg-zinc-50/60 transition-colors"
    >
      <span className="text-zinc-400 shrink-0"><ClipboardList className="h-[17px] w-[17px]" /></span>
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-medium text-zinc-800">{tx("row")}</span>
        <span className="block text-[12px] text-zinc-500 mt-0.5">
          {summary || tx("rowEmpty")}
          {ownNames.length > 0 && <> · {tx("rowOwn", { tickets: joinNames(ownNames, tx("and")), count: ownNames.length })}</>}
        </span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300 transition-transform group-hover:translate-x-0.5" />
    </button>
  );
}

/** The ticket-shaped stand-in FormStep edits when the form is the event's. */
function eventFormTier(form: SignupForm | null): DraftTier {
  return { ...blankTier(), localId: "event-form", name: "", draftForm: form };
}

export function EventFormView({
  form,
  following,
  own,
  communityTag,
  showToast,
  draftMode,
  formUrl,
  onChange,
}: {
  form: SignupForm | null;
  following: string[];
  own: string[];
  communityTag: string;
  showToast: (msg: string) => void;
  draftMode: boolean;
  /** The event's endpoint on a saved event; null while creating. */
  formUrl: string | null;
  /** The form as it now stands (staged while creating, saved on an event). */
  onChange: (form: SignupForm | null) => void;
}) {
  const tx = useEventT("eventsUi.manageUi.sharedFormSection");
  const and = tx("and");
  return (
    <div className="space-y-4">
      <p className="text-[12.5px] leading-relaxed text-zinc-600" data-testid="event-form-coverage">
        {following.length > 0
          ? tx("askedBy", { tickets: joinNames(following, and) })
          : tx("askedByLater")}
        {own.length > 0 && (
          <span className="block text-zinc-500">{tx("hasOwn", { tickets: joinNames(own, and), count: own.length })}</span>
        )}
      </p>
      <FormStep
        key="event-form"
        t={eventFormTier(form)}
        communityTag={communityTag}
        showToast={showToast}
        draftMode={draftMode}
        onDraftFormChange={(next) => onChange(next)}
        formUrl={formUrl}
        onSaved={(saved) => onChange(saved.fields.length > 0 ? saved : null)}
      />
    </div>
  );
}
