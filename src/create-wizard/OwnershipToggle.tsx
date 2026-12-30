"use client";

import type { ReactNode } from "react";
import { OwnerAvatarV2, OwnerCardV2, formatFeePair, useOwnerFees } from "@cobuntu/management-ui-shared";
import { useWizardT } from "./i18n";
import { formatCommissionRange } from "./commissionRange";

/**
 * Who hosts what a leader is about to create: the community, or themselves.
 * Lifted from the community app (components/marketplace/OwnershipToggle.tsx)
 * with the brand and session read from props instead of app contexts. Same
 * cards, same copy (eventsUi.ownership).
 *
 * Only leaders (EVENTS_MANAGE) see this: the backend refuses community
 * ownership for anyone else, so offering it would be offering a lie.
 *
 * The community's avatar is SQUARE and the person's ROUND, the distinction the
 * app draws between an organisation and a person. The chosen card fills with
 * the brand colour (a lightness inversion, so it never relies on hue alone).
 */
export type EventOwnership = "community" | "personal";

export function OwnershipToggle({
  value,
  onChange,
  communityName,
  communityIconUrl,
  viewer,
  disabled,
  platformFeeRate,
  copyNamespace = "eventsUi.ownership",
  singleOption,
  perksNote,
  communityStripeConnected,
  playful,
  communityTag,
  requiresReview,
  connectStripeHref,
  tierPackages,
}: {
  value: EventOwnership;
  onChange: (next: EventOwnership) => void;
  communityName: string;
  communityIconUrl?: string | null;
  viewer?: { name?: string | null; profileImage?: string | null };
  disabled?: boolean;
  /** What Cobuntu charges this community for events (0..1); undefined names the fee without a number. */
  platformFeeRate?: number;
  /**
   * The packages the VIEWER's membership tier is offered (what the community
   * takes from their sales). The personal card's Commission row shows them as a
   * range ("10-18%"), labelled with the community's name. Empty or undefined
   * keeps the generic "Community's rate".
   */
  tierPackages?: { id: string; name: string; rate: number }[];
  copyNamespace?: string;
  /**
   * Shows only this card, with nothing to choose between — for a venue that
   * never offers the other kind of ownership (EventCreateWizardProps.ownershipMode).
   */
  singleOption?: EventOwnership;
  /** Appended to the single card's own facts, below the built-in ones. */
  perksNote?: ReactNode;
  /**
   * Whether the community has a Stripe account that can take payments. False
   * turns the community card's "needs Stripe" fact into "no Stripe yet: free
   * events only", so a leader knows before the pricing step why Paid is
   * locked there. Undefined (unknown) keeps the general fact.
   */
  communityStripeConnected?: boolean;
  /** Creation wizard v2: the Playful pick cards (one accent, a check on the pick) instead of the brand-filled card. */
  playful?: boolean;
  /** Playful cards: the community tag, to read the fee config the rows quote. */
  communityTag?: string;
  /**
   * Playful cards: whether a member's personal event waits for the community's
   * leaders. From the community's own config (memberEventRequireApproval, or a
   * dynamic fee model, which always reviews), so the card says what will happen
   * instead of "may be reviewed".
   */
  requiresReview?: boolean;
  /**
   * Playful cards: where a leader connects the community's Stripe (the admin
   * app's connect-stripe page). With it, the no-Stripe notice is a link there;
   * without it the notice is plain text.
   */
  connectStripeHref?: string;
}) {
  const t = useWizardT(copyNamespace);
  const rich = (key: string, values?: Record<string, string>) =>
    t.rich(key, { ...values, b: (c: ReactNode) => <b className="font-semibold">{c}</b> });

  // "8%", not "8.0000%": the rate is a Decimal(5,4); keep up to two decimals
  // because a negotiated 7.5% must not read as 8%.
  const formattedFee = platformFeeRate == null ? null : `${Number((platformFeeRate * 100).toFixed(2))}%`;

  const options: { key: EventOwnership; name: string; sub: string; facts: ReactNode[]; avatar: ReactNode }[] = [
    {
      key: "community",
      name: t("communityLabel", { community: communityName }),
      sub: t("communitySub"),
      facts: [
        rich("communityPayout"),
        rich("communityCommission"),
        formattedFee ? rich("communityCobuntuFee", { rate: formattedFee }) : rich("communityCobuntuFeeUnknown"),
        communityStripeConnected === false
          ? rich("communityStripeMissing", { community: communityName })
          : rich("communityStripe"),
        rich("communityOptions"),
      ],
      avatar: <OwnerAvatar shape="square" src={communityIconUrl ?? null} name={communityName} />,
    },
    {
      key: "personal",
      name: t("personalLabel"),
      sub: t("personalSub"),
      facts: [
        rich("personalPayout"),
        rich("personalCommission"),
        rich("personalCobuntuFee"),
        rich("personalStripe"),
        rich("personalOptions"),
      ],
      avatar: <OwnerAvatar shape="round" src={viewer?.profileImage ?? null} name={viewer?.name || "You"} />,
    },
  ];

  const shown = singleOption ? options.filter((o) => o.key === singleOption) : options;
  const fees = useOwnerFees(communityTag);

  /*
   * The scannable form: the same four labelled rows on both cards, so the two
   * read straight across, and one outcome band. Only when there are two cards
   * to compare; the single card keeps its sentences and its perks note.
   */
  if (playful && !singleOption) {
    const feeFallback = t("rowFeeFallback");
    const cobuntuFee: Record<EventOwnership, string> = {
      community: platformFeeRate != null ? (formattedFee as string) : fees ? formatFeePair(fees.platformRate, 0) : feeFallback,
      personal: fees ? formatFeePair(fees.memberSellerRate, fees.memberSellerFixed) : feeFallback,
    };
    const stripeFee = fees ? formatFeePair(fees.stripeRate, fees.stripeFixed) : feeFallback;
    const rowsFor = (key: EventOwnership) => [
      { label: t("rowPayouts"), value: key === "community" ? t("valCommunityStripe") : t("valYourStripe") },
      key === "personal" && tierPackages && tierPackages.length > 0
        ? { label: t("rowCommissionPackages", { community: communityName }), value: formatCommissionRange(tierPackages.map((p) => p.rate)) }
        : { label: t("rowCommission"), value: key === "community" ? t("valNoCommission") : t("valCommunityRate") },
      { label: t("rowCobuntuFee"), value: cobuntuFee[key] },
      { label: t("rowStripeFee"), value: stripeFee },
    ];
    const statusFor = (key: EventOwnership) =>
      key === "personal" && requiresReview
        ? { tone: "review" as const, text: t("statusReview") }
        : { tone: "live" as const, text: t("statusLive") };
    return (
      <div className="cw2 flex flex-col gap-4">
        <div className="grid gap-[22px] md:grid-cols-2" role="radiogroup">
          {shown.map((opt) => (
            <OwnerCardV2
              key={opt.key}
              picked={value === opt.key}
              disabled={disabled}
              onSelect={() => onChange(opt.key)}
              avatar={opt.key === "community"
                ? <OwnerAvatarV2 shape="square" src={communityIconUrl ?? null} name={communityName} />
                : <OwnerAvatarV2 shape="round" src={viewer?.profileImage ?? null} name={viewer?.name || "You"} />}
              name={opt.name}
              sub={opt.sub}
              rows={rowsFor(opt.key)}
              status={statusFor(opt.key)}
            />
          ))}
        </div>
        {communityStripeConnected === false ? (
          <StripeNotice href={connectStripeHref} action={t("connectStripe")}>
            {rich("communityStripeMissing", { community: communityName })}
          </StripeNotice>
        ) : null}
        <p className="m-0 text-[12.5px] leading-relaxed text-zinc-500">{t("feesNote")}</p>
      </div>
    );
  }

  if (playful) {
    return (
      <div className={`cw2 grid gap-[22px] ${singleOption ? "" : "md:grid-cols-2"}`} role={singleOption ? undefined : "radiogroup"}>
        {shown.map((opt) => (
          <OwnerCardV2
            key={opt.key}
            picked={value === opt.key}
            single={!!singleOption}
            disabled={disabled}
            onSelect={() => onChange(opt.key)}
            avatar={opt.key === "community"
              ? <OwnerAvatarV2 shape="square" src={communityIconUrl ?? null} name={communityName} />
              : <OwnerAvatarV2 shape="round" src={viewer?.profileImage ?? null} name={viewer?.name || "You"} />}
            name={opt.name}
            sub={opt.sub}
            facts={opt.facts}
            warnIndex={opt.key === "community" && communityStripeConnected === false ? 3 : undefined}
            footer={singleOption ? perksNote : undefined}
          />
        ))}
      </div>
    );
  }

  return (
    // `md:`, not a container query: there is no @container ancestor to measure.
    <div className={`grid gap-3 ${singleOption ? "" : "md:grid-cols-2"}`} role={singleOption ? undefined : "radiogroup"}>
      {shown.map((opt) => {
        // With a single option there is nothing to choose, so the card always
        // reads as decided rather than as an unclicked radio — same visual
        // state a real choice lands on once picked.
        const active = singleOption ? true : value === opt.key;
        const Tag = singleOption ? "div" : "button";
        return (
          <Tag
            key={opt.key}
            {...(singleOption ? {} : { type: "button", role: "radio", "aria-checked": active, disabled, onClick: () => onChange(opt.key) })}
            className={`border flex flex-col rounded-[var(--button-radius,0.75rem)] p-5 text-left transition-colors duration-150 disabled:opacity-50 ${singleOption ? "" : "cursor-pointer"}`}
            style={{
              color: active ? "var(--brand-on, var(--brand-contrast, #fff))" : "var(--text-color)",
              background: active ? "var(--brand-color, #18181b)" : "transparent",
              borderColor: active ? "var(--brand-color, #18181b)" : "color-mix(in srgb, currentColor 16%, transparent)",
            }}
          >
            <span className="flex items-center gap-3">
              {opt.avatar}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[16px] leading-tight" style={{ fontWeight: active ? 650 : 550 }}>
                  {opt.name}
                </span>
                <span className="mt-0.5 block truncate text-[13px] opacity-60">{opt.sub}</span>
              </span>
            </span>

            <span
              className="mt-4 flex flex-1 flex-col border-t text-[13px] leading-snug opacity-80"
              style={{
                borderColor: active
                  ? "color-mix(in srgb, var(--brand-on, var(--brand-contrast, #fff)) 24%, transparent)"
                  : "color-mix(in srgb, currentColor 12%, transparent)",
              }}
            >
              {opt.facts.map((fact, i) => (
                <span
                  key={i}
                  className="block py-2.5"
                  style={i < opt.facts.length - 1 || (singleOption && perksNote) ? {
                    borderBottom: active
                      ? "1px solid color-mix(in srgb, var(--brand-on, var(--brand-contrast, #fff)) 18%, transparent)"
                      : "1px solid color-mix(in srgb, currentColor 9%, transparent)",
                  } : undefined}
                >
                  {fact}
                </span>
              ))}
              {singleOption && perksNote ? <span className="block py-2.5">{perksNote}</span> : null}
            </span>
          </Tag>
        );
      })}
    </div>
  );
}

function OwnerAvatar({ shape, src, name }: { shape: "square" | "round"; src: string | null; name: string }) {
  const radius = shape === "square" ? "rounded-[9px]" : "rounded-full";
  const initial = (name || "?").trim().slice(0, 1).toUpperCase();
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        className={`size-9 shrink-0 object-cover ${radius}`}
        style={{ background: "color-mix(in srgb, currentColor 8%, transparent)" }}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={`grid size-9 shrink-0 place-items-center text-[13px] font-semibold ${radius}`}
      // currentColor: on a selected (brand-filled) card the initial must invert with it.
      style={{ background: "color-mix(in srgb, currentColor 14%, transparent)" }}
    >
      {initial}
    </span>
  );
}

/** Stripe's blurple tile with its S, so the notice reads as being about Stripe at a glance. */
function StripeMark() {
  return (
    <span aria-hidden className="grid size-8 flex-none place-items-center rounded-[9px] text-[17px] font-extrabold leading-none text-[#fff]" style={{ background: "#635bff" }}>
      S
    </span>
  );
}

/**
 * The community has no Stripe account yet. A link to where a leader connects it
 * when we know where that is, otherwise the same words as plain text.
 */
function StripeNotice({ href, action, children }: { href?: string; action: string; children: ReactNode }) {
  const body = (
    <>
      <StripeMark />
      <span className="min-w-0 flex-1">{children}</span>
      {href ? <span className="flex-none whitespace-nowrap text-[13px] font-semibold underline underline-offset-2">{action} &rarr;</span> : null}
    </>
  );
  const cls = "m-0 flex min-h-[52px] items-center gap-3 rounded-[14px] bg-[color:var(--mg-warn-wash,#fff8e6)] px-3.5 py-2.5 text-[13.5px] leading-snug text-[color:var(--mg-warn,#5c4300)]";
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={`${cls} no-underline`} data-stripe-notice>
      {body}
    </a>
  ) : (
    <p className={cls} data-stripe-notice>{body}</p>
  );
}
