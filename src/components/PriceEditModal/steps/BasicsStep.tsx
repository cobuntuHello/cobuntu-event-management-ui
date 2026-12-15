"use client";

import { entersNet } from "../vat";
import { Select, useV2Window } from "@cobuntu/management-ui-shared";
import {
  BillingRadio,
  type BillingMode,
} from "@cobuntu/management-ui-shared";
import { SUPPORTED_CURRENCIES, type DraftTier, type VatOptions } from "../types";
import { getSymbol, isTierLocked } from "../helpers";
import { Collapse, Eyebrow, StepInput } from "../_primitives";
import { TierMemberPricesSection } from "../TierMemberPricesSection";
import { ticketTakesMemberPricing } from "../../memberPricesRow";
import { StripePayoutNotice, useStripeStatus } from "../../stripe-status";
import type { MemberPricingRow, MemberPricingTierState } from "../member-pricing";
import { useEventT } from "../../../create-wizard/i18n";
import { pricingModePatch, usePresetPrices } from "../presets";
import { useItemCurrency } from "../itemCurrency";
import { currencyDisplayName } from "../../EventCurrencyWindow";

export interface BasicsStepProps {
  t: DraftTier;
  onUpdate: (patch: Partial<DraftTier>) => void;
  /**
   * Resolves the payment-account status and the connect link, both of which
   * the config context derives per app. Optional so the notice is opt-in: a
   * caller that omits it renders the step exactly as before.
   */
  communityTag?: string;
  /** Member-pricing (community-only) is folded into this step so all
   *  pricing config lives in one place. Off → the section isn't rendered. */
  showMemberPricing?: boolean;
  memberPricingState?: MemberPricingTierState;
  onMemberPricingRowChange?: (idx: number, patch: Partial<MemberPricingRow>) => void;
  showToast?: (msg: string) => void;
  /** Create flow — lets the member-pricing rows stay editable for a tier that
   *  has no server id yet (folded into the create payload on Save). */
  draftMode?: boolean;
  /** The event's VAT options, so member amounts follow the ticket's VAT. */
  vatOptions?: VatOptions | null;
}

/**
 * "Pricing configuration" step — the per-tier pricing surface. Field
 * order is deliberate: pricing model → price → billing mode → member
 * pricing, so the host decides HOW the tier is priced before typing the
 * amount. (Capacity + name live in the Details step; the auto-schedule
 * sales window lives in the Config step — it's an availability rule, not
 * price config.)
 *
 * Events expose ONE_TIME + INSTALLMENT_PLAN only (events checkout uses
 * Stripe mode='payment'; RECURRING would silently no-op). Billing mode is
 * a derived view over the `installmentEnabled` flag. The installment trio
 * respects the backend's three-or-none validator (count >= 2, interval >=
 * 1 month, total > 0). Price/currency/mode lock once a tier has sales.
 */
export function BasicsStep({
  t,
  onUpdate,
  communityTag,
  showMemberPricing = false,
  memberPricingState,
  onMemberPricingRowChange,
  showToast,
  draftMode,
  vatOptions,
}: BasicsStepProps) {
  // `t` is the tier draft here, so the translator is `tx`.
  const tx = useEventT("eventsUi.manageUi.basicsStep");
  const v2 = useV2Window();
  // T-519: the currency is the whole event's, in the wizard (its Currency row)
  // and on /manage (the Tickets header), so the ticket has no control of its own.
  const managedCurrency = useItemCurrency();
  const oneCurrency = (!!draftMode && v2) || managedCurrency;
  // Suggested prices from a host app (presetPrices, TEJÁ); null = none.
  const presets = usePresetPrices();
  const sym = getSymbol(t.currency);
  const locked = isTierLocked(t);

  /*
   * Only asked once the tier is actually PAID. A free tier never needs an
   * account, so fetching for one would spend a request to learn something
   * nobody is going to be shown — and the request is permission-gated, so
   * making it unnecessarily is also how a 403 ends up in the logs for a host
   * doing nothing wrong. `enabled` short-circuits the hook entirely.
   */
  const priceIsPaid = Number(t.price) > 0;
  const stripe = useStripeStatus(communityTag ?? "", {
    enabled: !!communityTag && priceIsPaid,
  });

  const billingMode: BillingMode = t.installmentEnabled ? "INSTALLMENT_PLAN" : "ONE_TIME";

  return (
    <div className="space-y-4">
      {/* (Description moved to the Details step — it's tier info, not pricing.) */}

      {/* Pricing model — fixed vs PWYW. Above the price so the host picks
          the model before typing the amount. Locked once sales exist. */}
      <div>
        <Eyebrow help={tx("pricingModelHelp")}>
          {tx("pricingModel")}
        </Eyebrow>
        <div className="grid grid-cols-2 gap-2 mt-1.5">
          <button
            type="button"
            onClick={() => !locked && onUpdate(pricingModePatch(t, "fixed", presets))}
            disabled={locked}
            className={`px-3 py-2 text-[13px] rounded-lg border transition-colors ${t.priceMode === "fixed" ? "border-zinc-900 bg-zinc-50 text-zinc-900 font-medium" : "border-zinc-200 text-zinc-600 hover:bg-zinc-50"} ${locked ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}`}
          >{tx("fixedPrice")}</button>
          <button
            type="button"
            onClick={() => !locked && onUpdate(pricingModePatch(t, "pwyw", presets))}
            disabled={locked}
            className={`px-3 py-2 text-[13px] rounded-lg border transition-colors ${t.priceMode === "pwyw" ? "border-zinc-900 bg-zinc-50 text-zinc-900 font-medium" : "border-zinc-200 text-zinc-600 hover:bg-zinc-50"} ${locked ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}`}
          >{tx("payWhatYouWant")}</button>
        </div>
        {t.priceMode === "pwyw" && (
          <p className="text-[11px] text-zinc-500 mt-1.5">
            {tx("pwywHint")}
          </p>
        )}
      </div>

      {/* Price + Currency */}
      {/* T-519: the currency is the whole event's, set on the wizard step's
          Currency row or the manage page's Tickets header, so the ticket has
          no control of its own (a second one could split the event across
          currencies). */}
      <div className={oneCurrency ? "grid grid-cols-1 gap-2.5" : "grid grid-cols-[1fr_120px] gap-2.5"}>
        <div>
          <Eyebrow>{t.priceMode === "pwyw" ? tx("suggestedPrice") : entersNet(t) ? tx("priceBeforeVat") : tx("price")}</Eyebrow>
          <div className="mt-1">
            <StepInput
              type="number" min="0" step="0.01" value={t.price}
              onChange={(e) => onUpdate({ price: e.target.value })}
              placeholder={t.priceMode === "pwyw" ? tx("noSuggestion") : "0.00"}
              locked={locked}
              prefix={sym}
              title={locked ? tx("priceLockedTitle") : undefined}
            />
          </div>
          {/* /manage says where the currency is set; the v2 wizard's ticket card says it itself. */}
          {managedCurrency && !(draftMode && v2) && (
            <p className="mt-1.5 text-[12px] leading-snug text-zinc-500" data-testid="tier-currency-hint">
              {tx("currencySetForEvent", { currency: currencyDisplayName(t.currency || "EUR") })}
            </p>
          )}
        </div>
        {!oneCurrency && <div>
          <Eyebrow>{tx("currency")}</Eyebrow>
          {/* The shared Select (T-456): no OS picker, and the wizard look
              inside the v2 window. Codes only: the flags were emoji. */}
          <Select
            value={t.currency}
            onChange={(v) => onUpdate({ currency: v })}
            disabled={locked}
            variant={v2 ? "wizard" : "plain"}
            align="start"
            ariaLabel={tx("currency")}
            className="mt-1 w-full"
            options={SUPPORTED_CURRENCIES.map((c) => ({ value: c.code, label: c.code }))}
          />
          {/* Under a currency other than the euro, where a host picks it
              (multi-currency MC3c, decision MC-D3: "understandable and not
              hidden"; Terms of Service 12.1). Nothing under the euro. */}
          {t.currency && t.currency.toUpperCase() !== "EUR" && (
            <p className="mt-1.5 text-[11.5px] leading-snug text-zinc-500" data-testid="payouts-in-euros-note">
              {tx("payoutsInEuros")}
            </p>
          )}
        </div>}
      </div>

      {/*
        Beside the field that causes it, not at the save that reports it.

        Non-blocking by design: the host types whatever price they like and the
        draft saves. The server still owns the rule (a community-owned paid
        event cannot be created without an account to pay out to, enforced in
        EventLifecycleService), and that refusal now carries its own message.
        This is only the earlier, calmer version of the same sentence.

        ONE guard, deliberately. A free tier is handled by `enabled` above: a
        disabled hook reports `known: false` whatever the cache holds, and the
        notice renders nothing without a proven answer. A second
        `priceIsPaid &&` here looked like defence but could not fail — it was
        unreachable, so no test could hold it, and unreachable code that looks
        load-bearing is how the real guard gets "cleaned up" later. The free
        tier is pinned where it is actually decided: the test asserting no
        status request is made at all.
      */}
      {communityTag && (
        <StripePayoutNotice
          communityTag={communityTag}
          known={stripe.known}
          connected={stripe.connected}
        />
      )}

      {/* PWYW minimum — the floor under the buyer-chosen amount. */}
      <Collapse open={t.priceMode === "pwyw"}>
        <div>
          <Eyebrow>{tx("pwywMin")}</Eyebrow>
          <div className="mt-1 max-w-[220px]">
            <StepInput
              type="number" min="0" step="0.01" value={t.pwywMin}
              onChange={(e) => onUpdate({ pwywMin: e.target.value })}
              placeholder={tx("noMinimum")}
              locked={locked}
              prefix={sym}
            />
          </div>
        </div>
      </Collapse>

      {/* Billing mode — events only expose one-time + installment-plan.
          Recurring is hidden via the `hidden` flag because event checkout
          runs Stripe in mode='payment' and a subscription tier would
          silently no-op. Marketplace products surface all three modes. */}
      <div>
        <Eyebrow help={tx("billingModeHelp")}>
          {tx("billingMode")}
        </Eyebrow>
        <div className="mt-1.5">
          <BillingRadio
            value={billingMode}
            onChange={(next) =>
              onUpdate({ installmentEnabled: next === "INSTALLMENT_PLAN" })
            }
            disabled={locked}
            options={[
              {
                value: "ONE_TIME",
                label: tx("oneTime"),
                description: tx("oneTimeDesc"),
              },
              {
                value: "RECURRING",
                label: tx("recurring"),
                description: tx("recurringDesc"),
                hidden: true,
              },
              {
                value: "INSTALLMENT_PLAN",
                label: tx("installmentPlan"),
                description: tx("installmentPlanDesc"),
              },
            ]}
          />
        </div>
        {locked && (
          <p className="text-[11px] text-amber-600 mt-1.5">
            {tx("billingLocked")}
          </p>
        )}
      </div>

      {/* Installment schedule — only meaningful when Billing mode is
          INSTALLMENT_PLAN. Validation lives in helpers.validateTier; the
          user sees a per-field hint instead. */}
      <Collapse open={t.installmentEnabled}>
        <div className="space-y-2">
          <div>
            <Eyebrow>{tx("installmentSchedule")}</Eyebrow>
            <p className="text-[11px] text-zinc-500 mt-1">
              {tx("installmentScheduleHint")}
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <div>
              <Eyebrow>{tx("installmentTotal", { symbol: sym })}</Eyebrow>
              <div className="mt-1">
                <StepInput
                  type="number" min="0" step="0.01" value={t.installmentTotal}
                  onChange={(e) => onUpdate({ installmentTotal: e.target.value })}
                  placeholder="300"
                  locked={locked}
                />
              </div>
            </div>
            <div>
              <Eyebrow>{tx("installmentCharges")}</Eyebrow>
              <div className="mt-1">
                <StepInput
                  type="number" min="2" step="1" value={t.installmentCount}
                  onChange={(e) => onUpdate({ installmentCount: e.target.value })}
                  placeholder="3"
                  locked={locked}
                />
              </div>
            </div>
            <div>
              <Eyebrow>{tx("installmentEvery")}</Eyebrow>
              <div className="mt-1">
                <StepInput
                  type="number" min="1" step="1" value={t.installmentInterval}
                  onChange={(e) => onUpdate({ installmentInterval: e.target.value })}
                  placeholder="1"
                  locked={locked}
                />
              </div>
            </div>
          </div>
          {t.installmentEnabled
            && t.installmentTotal
            && t.installmentCount
            && parseInt(t.installmentCount, 10) >= 2 && (
            <p className="text-[11px] text-zinc-500">
              {tx("installmentSummary", {
                amount: `${sym}${(parseFloat(t.installmentTotal) / parseInt(t.installmentCount, 10)).toFixed(2)}`,
                interval: t.installmentInterval || "1",
                months: (t.installmentInterval || "1") !== "1" ? "other" : "one",
                count: t.installmentCount,
              })}
            </p>
          )}
          {locked && (
            <p className="text-[10px] text-amber-600">
              {tx("installmentLocked")}
            </p>
          )}
        </div>
      </Collapse>

      {/* (Auto-schedule sales window moved to its own "Config" step — it's
          an availability rule, not price config.) */}

      {/* Member pricing — community-only per-segment discount overrides.
          Folded in here so this step owns ALL pricing config. */}
      {showMemberPricing && ticketTakesMemberPricing(t) && (
        /* data-member-pricing-anchor: where PriceEditModal's
           focusMemberPricing scrolls to (the wizard's "Member prices" row). */
        <div className="pt-3 border-t border-zinc-100 scroll-mt-4" data-member-pricing-anchor="">
          {/* T-448: the event's member prices or the ticket's own; the own
              editor (MembersStep) sits inside, unchanged. */}
          <TierMemberPricesSection
            t={t}
            onUpdate={onUpdate}
            variant="classic"
            memberPricingState={memberPricingState}
            onMemberPricingRowChange={onMemberPricingRowChange}
            showToast={showToast}
            draftMode={draftMode}
            vatOptions={vatOptions}
          />
        </div>
      )}
    </div>
  );
}
