"use client";

import { ChevronRight, ChevronsUpDown, Calendar, ClipboardList, Lock, Eye, EyeOff, Info, Layers, Ticket } from "lucide-react";
import { formSummary, type SignupForm } from "./helpers";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ui/select";
import { LAYERS } from "@cobuntu/management-ui-shared";
import { Eyebrow, StepInput, StepTextarea, Stepper, Switch } from "./_primitives";
import { TIER_NAME_MAX, TIER_DESCRIPTION_MAX, type DraftTier, type VatOptions } from "./types";
import { VatSection } from "./VatSection";
import { isTierLocked } from "./helpers";
import { BasicsStep } from "./steps/BasicsStep";
import type { StepId } from "./steps";
import type { MemberPricingRow, MemberPricingTierState } from "./member-pricing";
import { useEventT } from "../../create-wizard/i18n";

export interface TierEditViewProps {
  t: DraftTier;
  onUpdate: (patch: Partial<DraftTier>) => void;
  /** Drill into an Advanced sub-screen (Level 3). */
  onEnterStep: (step: StepId) => void;
  /** Forwarded to BasicsStep for the payment-account notice. */
  communityTag?: string;
  showMemberPricing?: boolean;
  memberPricingState?: MemberPricingTierState;
  onMemberPricingRowChange?: (idx: number, patch: Partial<MemberPricingRow>) => void;
  showToast?: (msg: string) => void;
  /**
   * Publish state + its toggle, lifted from the modal footer.
   *
   * It lived down there as a bare "Published" switch next to Save, which said
   * nothing about what publishing does or when it takes effect — and those two
   * answers genuinely differ (see the banner copy below).
   */
  onTogglePublish?: () => void;
  publishToggling?: boolean;
  /** Create wizard: the listing does not exist yet, so publishing is staged. */
  draftMode?: boolean;
  /** Seller VAT options for this event; undefined while loading, null when not offered. */
  vatOptions?: VatOptions | null;
  /**
   * Waves: the event's OTHER saved tiers, which this one can open after.
   * Unsaved tiers are left out (no id to point at yet), so the control is
   * absent in the create wizard. `capacity` is the draft's ("" = unlimited).
   */
  waveSiblings?: Array<{ id: string; name: string; capacity: string }>;
  /**
   * The event capacity (T-422) when one is set: the places every ticket
   * shares, and how many are left. Shown under this ticket's own capacity so
   * the host sees both limits apply. Absent in the create wizard.
   */
  sharedRoom?: { capacity: number; left: number } | null;
  /**
   * The event's own sign-up form (T-421), when the event has one to offer:
   * the ticket then asks either it or a form of its own ("This ticket asks").
   * Absent or null keeps the per-ticket "Registration form" row, as before.
   */
  eventForm?: {
    form: SignupForm | null;
    mode: "event" | "own";
    onChooseMode: (mode: "event" | "own") => void;
    onOpenEventForm: () => void;
  } | null;
}

/** A settings row in the Advanced group — opens a sub-screen (Level 3). */
function AdvancedRow({
  icon, label, value, onClick, disabled,
}: { icon: React.ReactNode; label: string; value: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      className={`w-full flex items-center gap-3 px-4 py-3.5 text-left transition-colors ${disabled ? "opacity-50 cursor-not-allowed" : "hover:bg-zinc-50/60 cursor-pointer"}`}
    >
      <span className="text-zinc-400 shrink-0">{icon}</span>
      <span className="text-sm flex-1 text-zinc-700">{label}</span>
      <span className="text-[13px] text-zinc-400">{value}</span>
      <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300" />
    </button>
  );
}

/**
 * Level 2 of the redesigned PriceEditModal — a per-tier EDIT screen (not the
 * old tile menu). Name, description, and the full pricing surface sit inline;
 * everything else (capacity, sales window, registration form) drills into an
 * Advanced sub-screen (Level 3) with the modal's cross-fade. The tier LIST now
 * lives in the form, so this screen is reached by tapping a tier / "Add tier".
 */
export function TierEditView({
  t,
  onUpdate,
  onEnterStep,
  communityTag,
  showMemberPricing,
  memberPricingState,
  onMemberPricingRowChange,
  showToast,
  onTogglePublish,
  publishToggling,
  draftMode,
  vatOptions,
  waveSiblings,
  sharedRoom,
  eventForm,
}: TierEditViewProps) {
  // `t` is the tier draft here, so the translator is `tx`.
  const tx = useEventT("eventsUi.manageUi.tierEditView");
  const locked = isTierLocked(t);

  // Saved tiers report the server's copy via hasForm/formFieldCount; a draft
  // tier reports what is staged locally. Same row, two sources.
  const formFieldCount = t.id ? (t.hasForm ? t.formFieldCount : 0) : (t.draftForm?.fields?.length ?? 0);
  const fieldCountLabel =
    formFieldCount > 0 ? tx("fieldCount", { count: formFieldCount }) : tx("none");

  // publishedAt is the source of truth; the switch is just its presence.
  const published = !!t.publishedAt;

  return (
    <div className="space-y-5">
      {locked && (
        <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-50/70 border border-amber-100">
          <Lock className="w-3.5 h-3.5 mt-0.5 text-amber-600 shrink-0" />
          <p className="text-[12px] text-amber-700">
            {/*
              * "tickets sold", not "sales". On an event the thing that was
              * sold is a ticket somebody now holds, and naming it says WHY the
              * price cannot move: real people are on the other side of it. A
              * test has specified this wording since before the banner existed
              * and has been failing against "3 sales" ever since.
              */}
            {tx.rich("lockedBanner", {
              count: t.salesCount,
              b: (chunks) => <span className="font-medium">{chunks}</span>,
            })}
          </p>
        </div>
      )}

      {/* Identity — name + description, inline, with live char counters. */}
      <div>
        <Eyebrow count={t.name.length} max={TIER_NAME_MAX}
          help={tx("nameHelp")}>
          {tx("name")}
        </Eyebrow>
        <div className="mt-1">
          <StepInput type="text" value={t.name} maxLength={TIER_NAME_MAX}
            onChange={(e) => onUpdate({ name: e.target.value })}
            placeholder={tx("namePlaceholder")} />
        </div>
      </div>

      <div>
        <Eyebrow count={t.description.length} max={TIER_DESCRIPTION_MAX}
          help={tx("descriptionHelp")}>
          {tx("description")}
        </Eyebrow>
        <div className="mt-1">
          <StepTextarea value={t.description} maxLength={TIER_DESCRIPTION_MAX}
            onChange={(e) => onUpdate({ description: e.target.value })}
            placeholder={tx("descriptionPlaceholder")} rows={2} />
        </div>
      </div>

      {/* Capacity — an inline stepper, edited in place like name/description.
          Moved ABOVE the pricing surface (2026-09-16): capacity is a property
          of the tier itself ("how many seats"), so it reads more naturally
          right under the description than buried below the price/billing/
          member-override surface. Was a drill-in Advanced row
          (onEnterStep("capacity")); the drill-in CapacityStep still exists in
          StepView but is no longer routed to. The stored shape is unchanged:
          `t.capacity` is a string, "" = unlimited (rendered as the "Unlimited"
          placeholder). On a locked tier the floor is the already-sold count so
          a cap can't drop below tickets held. */}
      <div>
        <Eyebrow help={tx("capacityHelp")}>
          {tx("capacity")}
        </Eyebrow>
        <div className="mt-1.5">
          <Stepper
            value={t.capacity}
            onChange={(next) => onUpdate({ capacity: next })}
            max={sharedRoom?.capacity}
            placeholder={tx("unlimited")}
            min={locked ? t.salesCount : 0}
            ariaLabel={tx("capacity")}
          />
        </div>
        <p className="text-[12px] text-zinc-500 mt-1.5 leading-relaxed">
          {tx("capacityHint")}
        </p>
        {sharedRoom && (
          <p className="mt-2 rounded-lg bg-zinc-50 px-3 py-2 text-[12px] text-zinc-600 leading-relaxed" data-testid="shares-event-capacity">
            {tx("sharesEventCapacity", { capacity: sharedRoom.capacity, left: sharedRoom.left })}
          </p>
        )}
      </div>

      {/* Pricing — the full pricing surface, inline (model, price, billing,
          installment schedule, and member pricing when enabled). */}
      <div>
        <Eyebrow>{tx("pricing")}</Eyebrow>
        <div className="mt-2">
          <BasicsStep
            t={t}
            onUpdate={onUpdate}
            communityTag={communityTag}
            showMemberPricing={showMemberPricing}
            memberPricingState={memberPricingState}
            onMemberPricingRowChange={onMemberPricingRowChange}
            showToast={showToast}
            draftMode={draftMode}
            vatOptions={vatOptions}
          />
        </div>
      </div>

      {/* Seller VAT — paid tickets only; renders nothing until the event's
          VAT options are known (and nothing in the create wizard). */}
      {(t.priceMode === "pwyw" || parseFloat(t.price) > 0 || !!t.vatCategory) && (
        <VatSection t={t} onUpdate={onUpdate} options={vatOptions} locked={locked} />
      )}

      {/* Advanced — one hairline-divided card of rows that drill into a
          sub-screen. Matches the approved mockup. */}
      <div>
        <Eyebrow>{tx("advanced")}</Eyebrow>
        <div className="mt-1.5 rounded-2xl ring-1 ring-zinc-100 divide-y divide-zinc-100 overflow-hidden">
          <AdvancedRow
            icon={<Calendar className="h-[17px] w-[17px]" />}
            label={tx("salesWindow")}
            value={t.autoScheduleEnabled ? tx("scheduled") : tx("alwaysOn")}
            onClick={() => onEnterStep("config")}
          />
          {!eventForm && (
          <AdvancedRow
            icon={<ClipboardList className="h-[17px] w-[17px]" />}
            label={tx("registrationForm")}
            /*
             * Reachable on an UNSAVED tier since 2026-08-08. A form used to
             * need a tierId to key on, so during create the row read
             * "Save first" and was disabled — which made no sense on the free
             * default tier that is always on display. The create payload now
             * carries the form inline, so the builder edits draft state and it
             * ships with the tier.
             */
            value={fieldCountLabel}
            onClick={() => onEnterStep("form")}
          />
          )}
        </div>
      </div>

      {/* Sign-up form (T-421): this ticket asks the event's form, or one of
          its own that replaces it for this ticket only. The questions row
          opens whichever it asks. */}
      {eventForm && (
        <SignupFormSection t={t} eventForm={eventForm} onEnterStep={onEnterStep} />
      )}

      {/* Waves — "opens when <tier> sells out". Early-bird pricing: the next
          tier goes on sale once the one before is gone (or its sales window
          ends). A tier with no limit never sells out, so it cannot be followed. */}
      {!draftMode && waveSiblings && waveSiblings.length > 0 && (
        <div>
          <Eyebrow help={tx("waveHelp")}>{tx("wave")}</Eyebrow>
          <div className="mt-1.5 rounded-2xl ring-1 ring-zinc-100 px-4 py-3.5 flex items-center gap-3">
            <span className="text-zinc-400 shrink-0"><Layers className="h-[17px] w-[17px]" /></span>
            <div className="flex-1 min-w-0">
              <Select
                value={t.opensAfterTierId ?? "none"}
                onValueChange={(v) => onUpdate({ opensAfterTierId: v === "none" ? null : v })}
              >
                <SelectTrigger className="h-9 w-full bg-white text-sm" aria-label={tx("wave")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent style={{ zIndex: LAYERS.popoverChild }}>
                  <SelectItem value="none">{tx("waveNone")}</SelectItem>
                  {waveSiblings.map((s) => (
                    <SelectItem key={s.id} value={s.id} disabled={!s.capacity}>
                      {s.capacity ? tx("waveAfter", { name: s.name }) : tx("waveNeedsLimit", { name: s.name })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-zinc-400 mt-1.5">
                {t.opensAfterTierId ? tx("waveOnHint") : tx("waveOffHint")}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Availability — the publish switch, with an explanation. Was a bare
          switch in the modal footer. */}
      {onTogglePublish && (
        <div>
          <Eyebrow>{tx("availability")}</Eyebrow>
          <div className="mt-1.5 rounded-2xl ring-1 ring-zinc-100 overflow-hidden">
            <div className="flex items-center gap-3 px-4 py-3.5">
              <span className="text-zinc-400 shrink-0">
                {published ? <Eye className="h-[17px] w-[17px]" /> : <EyeOff className="h-[17px] w-[17px]" />}
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-zinc-700">{published ? tx("published") : tx("draft")}</p>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  {published
                    ? tx("publishedHint")
                    : tx("draftHint")}
                </p>
              </div>
              <Switch
                checked={published}
                disabled={!!publishToggling}
                onChange={() => onTogglePublish()}
                label={tx("published")}
              />
            </div>

            {/* Quiet left rail, no buttons — modelled on the admin revamp's
                InfoBanner. That one is indigo-600, which fights a community's
                own brand here, so this uses --brand-color like the rest of the
                member-facing surfaces. */}
            <div
              className="flex items-start gap-2.5 px-4 py-3 border-t border-zinc-100"
              style={{
                borderLeft: "3px solid var(--brand-color, #71717a)",
                background: "color-mix(in srgb, var(--brand-color, #71717a) 5%, transparent)",
              }}
            >
              <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" style={{ color: "var(--brand-color, #71717a)" }} />
              <p className="text-[11.5px] text-zinc-600 leading-relaxed">
                {draftMode
                  ? tx("draftModeNote")
                  : tx("liveNote")}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** The ticket's "Sign-up form" section, when the event has its own form. */
function SignupFormSection({
  t,
  eventForm,
  onEnterStep,
}: {
  t: DraftTier;
  eventForm: NonNullable<TierEditViewProps["eventForm"]>;
  onEnterStep: (step: StepId) => void;
}) {
  const tx = useEventT("eventsUi.manageUi.tierEditView");
  const own = eventForm.mode === "own";
  const ownForm = t.id ? t.savedForm : t.draftForm;
  const summary = formSummary(own ? ownForm : eventForm.form);
  return (
    <div>
      <Eyebrow help={tx("signupFormHelp")}>{tx("signupForm")}</Eyebrow>
      <div className="mt-1.5 rounded-2xl ring-1 ring-zinc-100 divide-y divide-zinc-100 overflow-hidden">
        <div className="w-full flex items-center gap-3 px-4 py-2.5">
          <span className="text-zinc-400 shrink-0"><Ticket className="h-[17px] w-[17px]" /></span>
          <span className="text-sm flex-1 text-zinc-700">{tx("ticketAsks")}</span>
          {/* A native select styled as the canvas's pill: two choices, the
              phone's own picker, and nothing to portal out of the modal. */}
          <span className="relative shrink-0">
            <select
              value={eventForm.mode}
              onChange={(e) => eventForm.onChooseMode(e.target.value === "own" ? "own" : "event")}
              aria-label={tx("ticketAsks")}
              className="h-11 appearance-none rounded-lg bg-zinc-100 pl-3 pr-8 text-[13.5px] font-medium text-zinc-800 cursor-pointer border-0 outline-none focus-visible:ring-2 focus-visible:ring-zinc-300"
            >
              <option value="event">{tx("eventsForm")}</option>
              <option value="own">{tx("ownForm")}</option>
            </select>
            <ChevronsUpDown aria-hidden className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          </span>
        </div>
        <AdvancedRow
          icon={<ClipboardList className="h-[17px] w-[17px]" />}
          label={tx("questions")}
          value={summary || tx("noQuestions")}
          onClick={() => (own ? onEnterStep("form") : eventForm.onOpenEventForm())}
        />
      </div>
    </div>
  );
}
