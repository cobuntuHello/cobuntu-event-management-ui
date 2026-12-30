"use client";

import * as React from "react";

import { ChevronRight, Calendar, ClipboardList, Lock, Eye, EyeOff, Info, Layers, Pencil, Ticket } from "lucide-react";
import { formSummary, type SignupForm } from "./helpers";
import { Select, useV2Window } from "@cobuntu/management-ui-shared";
import { Eyebrow, StepInput, StepTextarea, Switch } from "./_primitives";
import { PlacesField } from "./PlacesField";
import { parseCapacity } from "./capacity";
import { TIER_NAME_MAX, TIER_DESCRIPTION_MAX, type DraftTier, type VatOptions } from "./types";
import { VatSection } from "./VatSection";
import { TierMemberPricesSection } from "./TierMemberPricesSection";
import { isTierLocked } from "./helpers";
import { BasicsStep } from "./steps/BasicsStep";
import type { StepId } from "./steps";
import type { MemberPricingRow, MemberPricingTierState } from "./member-pricing";
import { useEventT } from "../../create-wizard/i18n";
import { currencyDisplayName } from "../EventCurrencyWindow";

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
  const v2 = useV2Window();
  const locked = isTierLocked(t);

  // Saved tiers report the server's copy via hasForm/formFieldCount; a draft
  // tier reports what is staged locally. Same row, two sources.
  const formFieldCount = t.id ? (t.hasForm ? t.formFieldCount : 0) : (t.draftForm?.fields?.length ?? 0);
  const fieldCountLabel =
    formFieldCount > 0 ? tx("fieldCount", { count: formFieldCount }) : tx("none");

  // publishedAt is the source of truth; the switch is just its presence.
  const published = !!t.publishedAt;

  // Inside the v2 creation wizard the editor is the "Opening a ticket" board:
  // one ticket card, then Availability and Sign-up form as tiles.
  if (v2 && eventForm) {
    return (
      <TierEditV2
        t={t} onUpdate={onUpdate} onEnterStep={onEnterStep} communityTag={communityTag}
        showMemberPricing={showMemberPricing} memberPricingState={memberPricingState}
        onMemberPricingRowChange={onMemberPricingRowChange} showToast={showToast}
        draftMode={draftMode} vatOptions={vatOptions} sharedRoom={sharedRoom}
        eventForm={eventForm} locked={locked}
      />
    );
  }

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

      {/* Places (T-449): Unlimited or Limited, said out loud. Limited takes a
          number, 0 included (a ticket that stops selling without being
          deleted). On a locked tier the floor is the already-sold count so a
          limit can't drop below tickets held. Same control as the wizard's
          Edit ticket window, so the two editors cannot disagree on what 0 means. */}
      <div>
        <PlacesField
          value={t.capacity}
          onChange={(next) => onUpdate({ capacity: next })}
          min={locked ? t.salesCount : 0}
          max={sharedRoom?.capacity}
        />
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
                onChange={(v) => onUpdate({ opensAfterTierId: v === "none" ? null : v })}
                ariaLabel={tx("wave")}
                className="w-full"
                options={[
                  { value: "none", label: tx("waveNone") },
                  // A ticket with no limit never sells out, so it cannot be followed.
                  // A limit of 0 can: that ticket is sold out already.
                  ...waveSiblings.map((s) => {
                    const capped = parseCapacity(s.capacity) != null;
                    return {
                      value: s.id,
                      label: capped ? tx("waveAfter", { name: s.name }) : tx("waveNeedsLimit", { name: s.name }),
                      disabled: !capped,
                    };
                  }),
                ]}
              />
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
              <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" style={{ color: "var(--brand-text, var(--brand-color, #71717a))" }} />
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
          <Select
            value={eventForm.mode}
            onChange={(v) => eventForm.onChooseMode(v === "own" ? "own" : "event")}
            ariaLabel={tx("ticketAsks")}
            className="shrink-0"
            options={[
              { value: "event", label: tx("eventsForm") },
              { value: "own", label: tx("ownForm") },
            ]}
          />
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

/** Currency symbol for a code ("EUR" -> "€"); falls back to the code. */
function currencySymbol(code: string): string {
  try {
    const part = new Intl.NumberFormat("en", { style: "currency", currency: code || "EUR" })
      .formatToParts(0).find((x) => x.type === "currency");
    return part?.value ?? code;
  } catch {
    return code;
  }
}

function V2Section({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return <div className="cw2-wsec">{<span className="cw2-sq">{icon}</span>}{children}</div>;
}

/**
 * The "Edit ticket" window of the Playful boards (EditTicket-Top / -Full /
 * -StubFocus): the ticket stub (TICKET | PRICE, torn by a dashed line), the
 * description in a box of its own under it, then Availability (places, sales
 * window) and the sign-up form as tiles. The pricing model, billing,
 * installments, VAT and member prices stay reachable under "More pricing
 * options" so nothing the old editor could do is lost.
 *
 * The description used to be a second bare line inside the stub. Nothing said
 * it was editable, it had no room for the 200 characters it allows, and it
 * pushed the name into a cramped column. The stub now holds only what a buyer
 * reads at a glance: the name (a visible field with a pencil) and the price.
 */
function TierEditV2({
  t, onUpdate, onEnterStep, communityTag, showMemberPricing, memberPricingState,
  onMemberPricingRowChange, showToast, draftMode, vatOptions, sharedRoom, eventForm, locked,
}: Pick<TierEditViewProps, "t" | "onUpdate" | "onEnterStep" | "communityTag" | "showMemberPricing" | "memberPricingState" | "onMemberPricingRowChange" | "showToast" | "draftMode" | "vatOptions" | "sharedRoom"> & {
  eventForm: NonNullable<TierEditViewProps["eventForm"]>;
  locked: boolean;
}) {
  const tx = useEventT("eventsUi.manageUi.tierEditView");
  const own = eventForm.mode === "own";
  const summary = formSummary(own ? (t.id ? t.savedForm : t.draftForm) : eventForm.form);
  const min = locked ? t.salesCount : 0;
  const [morePricing, setMorePricing] = React.useState(false);
  const [nameFocused, setNameFocused] = React.useState(false);
  const eyebrow = "text-[12.5px] font-medium text-zinc-400";
  // The amount is the headline of the stub; a long one steps down a size so
  // "1 250,50" still fits beside the tear (board EditTicket-StubFocus).
  const priceText = t.price || "";
  const priceSize = priceText.length > 5 ? 28 : 34;
  return (
    <div data-testid="tier-editor-v2" className="cw2-wrise">
      <div className="cw2-ticketcard mt-1">
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-2 py-[18px] pl-[22px] pr-5">
          <label htmlFor="tier-v2-name" className={eyebrow}>{tx("ticket")}</label>
          <span
            data-testid="tier-v2-name-box"
            data-focused={nameFocused ? "true" : undefined}
            className="flex items-center gap-2"
            style={{
              height: 46,
              padding: "0 12px",
              borderRadius: 12,
              border: `1px solid ${nameFocused ? "#cc8450" : "color-mix(in srgb,var(--mg-ink,#151515) 12%,transparent)"}`,
              background: nameFocused ? "#fff" : "#fffdfb",
              boxShadow: nameFocused ? "0 0 0 4px #faf0ea" : "none",
              transition: "border-color .15s, box-shadow .15s",
            }}
          >
            <input
              id="tier-v2-name" value={t.name} maxLength={TIER_NAME_MAX}
              onChange={(e) => onUpdate({ name: e.target.value })}
              onFocus={() => setNameFocused(true)}
              onBlur={() => setNameFocused(false)}
              placeholder={tx("namePlaceholder")}
              className="cw2-bare min-w-0 flex-1 text-zinc-900" style={{ fontSize: 19, fontWeight: 600 }}
            />
            <Pencil aria-hidden size={15} color={nameFocused ? "#cc8450" : "#a1a1aa"} className="flex-none" />
          </span>
          {nameFocused && (
            <span className="self-end text-xs text-zinc-500 tabular-nums" data-testid="tier-v2-name-count">
              {t.name.length} / {TIER_NAME_MAX}
            </span>
          )}
        </div>
        <span aria-hidden className="cw2-tear" />
        <div className="flex w-[148px] flex-none flex-col items-center justify-center gap-1 px-3.5 py-[18px] sm:w-[200px]">
          <label htmlFor="tier-v2-price" className={eyebrow}>{tx("price")}</label>
          {t.priceMode === "pwyw" ? (
            <span className="text-[18px] font-bold text-zinc-900">{tx("anyAmount")}</span>
          ) : (
            <span className="flex items-start gap-[3px] whitespace-nowrap leading-none" data-testid="tier-v2-price">
              <span style={{ fontSize: 17, fontWeight: 600, color: "var(--mg-ink2,#52525b)", marginTop: 4 }}>{currencySymbol(t.currency)}</span>
              <input
                id="tier-v2-price" value={t.price} inputMode="decimal" placeholder="0" disabled={locked}
                onChange={(e) => onUpdate({ price: e.target.value.replace(/[^0-9.,]/g, "") })}
                className="cw2-bare text-zinc-900"
                style={{
                  fontSize: priceSize,
                  fontWeight: 700,
                  letterSpacing: "-.01em",
                  fontVariantNumeric: "tabular-nums",
                  lineHeight: 1,
                  // Sized to what is typed, so the symbol sits against the number.
                  width: `calc(${Math.max(1, priceText.length)}ch + 4px)`,
                  maxWidth: 150,
                }}
              />
            </span>
          )}
          <span className="text-xs text-zinc-500">{tx("perPerson")}</span>
          {/* T-519: the currency belongs to the whole event and is set on the
              step's Currency row, so the wizard's ticket says where. */}
          {draftMode && (
            <span className="text-center text-[12px] leading-snug text-zinc-500" data-testid="tier-currency-hint">
              {tx("currencySetForEvent", { currency: currencyDisplayName(t.currency || "EUR") })}
            </span>
          )}
        </div>
      </div>

      <div className="mt-[18px]">
        <label htmlFor="tier-v2-desc" className={`mb-2 block ${eyebrow}`}>{tx("descriptionLabel")}</label>
        <textarea
          id="tier-v2-desc" value={t.description} maxLength={TIER_DESCRIPTION_MAX}
          onChange={(e) => onUpdate({ description: e.target.value })}
          placeholder={tx("descriptionPlaceholderV2")}
          rows={3}
          className="block w-full resize-y text-zinc-900 placeholder:text-zinc-400"
          style={{
            minHeight: 96,
            padding: "12px 14px",
            border: "1px solid color-mix(in srgb,var(--mg-ink,#151515) 12%,transparent)",
            borderRadius: 12,
            background: "var(--mg-paper,#fff)",
            fontSize: 14,
            lineHeight: 1.5,
            outline: "none",
          }}
        />
        <div className="mt-1.5 text-right text-xs text-zinc-500 tabular-nums" data-testid="tier-v2-desc-count">
          {t.description.length} / {TIER_DESCRIPTION_MAX}
        </div>
      </div>

      <button type="button" className="cw2-tile mt-3.5" aria-expanded={morePricing} onClick={() => setMorePricing((x) => !x)}>
        <span className="cw2-tt"><b>{tx("morePricing")}</b></span>
        <ChevronRight className={`h-4 w-4 text-zinc-400 transition-transform ${morePricing ? "rotate-90" : ""}`} />
      </button>
      <div className={morePricing ? "mt-3 space-y-5 rounded-2xl bg-[color:var(--mg-paper,#fff)] p-4" : "hidden"}>
        {/* Member prices are a section of their own below (T-448), not a
            pricing option hidden in here. */}
        <BasicsStep
          t={t} onUpdate={onUpdate} communityTag={communityTag} showMemberPricing={false}
          showToast={showToast} draftMode={draftMode} vatOptions={vatOptions}
        />
        {(t.priceMode === "pwyw" || parseFloat(t.price) > 0 || !!t.vatCategory) && (
          <VatSection t={t} onUpdate={onUpdate} options={vatOptions} locked={locked} />
        )}
      </div>

      <V2Section icon={<Calendar />}>{tx("availability")}</V2Section>
      <div className="flex flex-col gap-2.5">
        <PlacesField
          value={t.capacity}
          onChange={(next) => onUpdate({ capacity: next })}
          min={min}
          max={sharedRoom?.capacity}
          unlimitedSub={sharedRoom ? tx("placesUpTo", { capacity: sharedRoom.capacity }) : undefined}
          subTestId={sharedRoom ? "shares-event-capacity" : undefined}
        />
        <button type="button" className="cw2-tile" onClick={() => onEnterStep("config")}>
          <span className="cw2-ico"><Calendar size={18} /></span>
          <span className="cw2-tt"><b>{tx("salesWindow")}</b></span>
          <span className="cw2-st">{t.autoScheduleEnabled ? tx("scheduled") : tx("alwaysOn")}<ChevronRight className="h-4 w-4 text-zinc-400" /></span>
        </button>
      </div>

      <V2Section icon={<ClipboardList />}>{tx("signupForm")}</V2Section>
      <div className="flex flex-col gap-2.5">
        <div className="cw2-tile">
          <span className="cw2-ico"><Ticket size={18} /></span>
          <span className="cw2-tt"><b>{tx("ticketAsks")}</b></span>
          <Select
            variant="wizard"
            value={eventForm.mode}
            onChange={(v) => eventForm.onChooseMode(v === "own" ? "own" : "event")}
            ariaLabel={tx("ticketAsks")}
            className="shrink-0"
            options={[
              { value: "event", label: tx("eventsForm") },
              { value: "own", label: tx("ownForm") },
            ]}
          />
        </div>
        <button type="button" className="cw2-tile" onClick={() => (own ? onEnterStep("form") : eventForm.onOpenEventForm())}>
          <span className="cw2-ico"><ClipboardList size={18} /></span>
          <span className="cw2-tt"><b>{tx("questions")}</b><span>{summary || tx("noQuestions")}</span></span>
          <ChevronRight className="h-4 w-4 text-zinc-400" />
        </button>
      </div>

      {/* Member prices (boards T448-EditTicketEvent / T448-EditTicketOwn). */}
      {showMemberPricing && (
        <TierMemberPricesSection
          t={t}
          onUpdate={onUpdate}
          variant="v2"
          memberPricingState={memberPricingState}
          onMemberPricingRowChange={onMemberPricingRowChange}
          showToast={showToast}
          draftMode={draftMode}
          vatOptions={vatOptions}
        />
      )}
    </div>
  );
}
