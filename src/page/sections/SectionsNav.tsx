"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useEventT, type NamespacedT } from "../../create-wizard/i18n";

// feat/manage-event-restructure: "invite-guests" + "add-attendees" tabs
// merged into a single "attendees" tab. The Add and Invite actions
// now live as header buttons on that tab opening modals.
//
// 2026-06-17: Listings promoted back to its own tab (was inline on
// Overview). Updates tab parked behind a "WhatsApp Updates (Coming
// Soon)" label until the WhatsApp delivery channel is built — the
// keyboard-style event-update broadcasts have low pickup vs members
// already in WhatsApp groups, so we're betting on integrating with
// where the conversation already lives.
export type ViewKey = "overview" | "communities" | "ledger" | "details" | "pricing" | "hosts" | "referrals" | "listings" | "agenda" | "attendees" | "reviews" | "integrations" | "activity" | "updates";

/**
 * A tab the HOST app adds to the strip (tejahouse.com's Lineup), keyed apart
 * from the package's own so the two can never collide. See
 * EventManagePageProps.extraViews.
 */
export type ExtraViewKey = `host:${string}`;

/** Where an extra tab sits and what it is called; the page owns its content. */
export interface ExtraViewTab {
  key: ExtraViewKey;
  /** Shown as given: the host app translates its own tab. */
  label: string;
  /** The package tab it follows. When that tab is not shown, it goes last. */
  after: ViewKey;
}

interface Section {
  label: string;
  key: ViewKey;
  /** When true, the tab renders disabled (gray, cursor not-allowed)
   *  and clicks don't fire onViewChange. Used for "coming soon" parks. */
  disabled?: boolean;
}

interface Props {
  /** Retained for API back-compat with callers. Back-to-events lives
   *  next to the page-header Preview button now. */
  communityTag: string;
  activeView: ViewKey | ExtraViewKey;
  // Method syntax: hosts pass handlers typed for ViewKey alone, which a
  // property type would refuse now that extra keys exist.
  onViewChange(key: ViewKey | ExtraViewKey): void;
  /**
   * Which tabs this viewer may use. A member hosting their own event is not a
   * community leader, so the nav is filtered rather than rendering tabs that
   * lead to a surface they cannot operate. Omitted = show everything, which is
   * the admin app's case.
   */
  visibleViews?: readonly ViewKey[];
  /**
   * Tabs that stay in the strip but open a "private to the host" card. Shown
   * greyed with a "(locked)" suffix so a reviewer sees that the tab exists and
   * why it is empty, instead of wondering where it went.
   */
  lockedViews?: readonly ViewKey[];
  /** Host tabs, each placed after the package tab it names. */
  extraViews?: readonly ExtraViewTab[];
}

type NavItem = { key: ViewKey | ExtraViewKey; label: string | null; disabled?: boolean };

/**
 * The strip in order: the package's visible tabs, each followed by the host
 * tabs placed after it; host tabs whose anchor is hidden go last, so a tab
 * never disappears because a viewer lacks the one it follows.
 */
export function navItems(visible: readonly ViewKey[] | undefined, extras: readonly ExtraViewTab[] = []): NavItem[] {
  const out: NavItem[] = [];
  const placed = new Set<string>();
  for (const s of SECTIONS) {
    if (visible && !visible.includes(s.key)) continue;
    out.push({ key: s.key, label: null, disabled: s.disabled });
    for (const x of extras) {
      if (x.after === s.key && !placed.has(x.key)) { out.push({ key: x.key, label: x.label }); placed.add(x.key); }
    }
  }
  for (const x of extras) if (!placed.has(x.key)) out.push({ key: x.key, label: x.label });
  return out;
}

const SECTIONS: Section[] = [
  { label: "Overview", key: "overview" },
  /*
   * COMMUNITIES IS SECOND (feat/manage-page-redesign).
   *
   * Every community that sells this event, with its own numbers and terms.
   * It replaces both the Listings tab and the listing sections Overview used
   * to carry: one place, right after the dashboard, because "where is this
   * selling, and how well" is the next question after "how is it doing".
   * The old "listings" key still resolves, so ?view=listings links land here.
   */
  { label: "Communities", key: "communities" },
  /*
   * Details is where the editing went.
   *
   * Overview used to BE this tab -- a column of rows that each opened a modal --
   * so opening an event answered a question nobody arrived with. Overview is now
   * a dashboard (how it is doing, whether tickets can be bought at all) and the
   * form sits second, because changing the event is the second reason to be here
   * rather than the first.
   */
  { label: "Details", key: "details" },
  /*
   * PRICING SITS IMMEDIATELY AFTER DETAILS.
   *
   * Tiers used to be reachable only through a small control on the Details
   * card, which opened the editor on its own compact list. They are a
   * first-class part of the event -- what it costs, how many can come -- and
   * the create wizard already treats them as their own step, so they get their
   * own tab here and the same card-per-tier list the wizard shows.
   *
   * Adding it HERE is only half: this array decides ORDER, while the page's
   * visibleViews() decides WHETHER a tab shows, and the nav renders the
   * intersection. A key in one and not the other is silently dropped -- the
   * mistake that once made product editing unreachable in production.
   */
  { label: "Pricing", key: "pricing" },
  /*
   * THIS array orders the strip -- the nav renders SECTIONS filtered by
   * visibleViews, so that list decides WHETHER a tab shows and this decides
   * WHERE. Order pinned only in the other list is pinned in the wrong place.
   *
   * Order (product owner; slots in brackets appear only when passed):
   *   Overview, Details, Pricing, Hosts, Attendees, [Affiliates], [Reviews],
   *   Agenda, [Ledger], Activity
   *
   * It reads as the life of an event: what it is, what it costs, who runs it,
   * who is coming, what happens on the day, and what it made. The ledger moved
   * from second-after-details to last for that reason -- money is the outcome,
   * and it was sitting in front of the people and the plan that produce it.
   * The older note here said "LEDGER SITS AFTER DETAILS, always", which this
   * still satisfies; what it was defending is that the ledger comes after the
   * editing surfaces, not that it is adjacent to them.
   */
  { label: "Hosts", key: "hosts" },
  /*
   * Attendees follows Hosts directly: who runs it, then who is coming. It is
   * the tab hosts open most (approve, refund, message), so it sits right after
   * the editing tabs rather than behind the promotion one.
   */
  { label: "Attendees", key: "attendees" },
  /*
   * Referrals (labelled "Affiliates") comes after Attendees, then Reviews.
   *
   * Manage-tabs redesign order: Overview, Details, Pricing, Hosts, Attendees,
   * Affiliates, Reviews, Agenda, Ledger, Activity. The key stays "referrals"
   * so saved ?view=referrals links keep working; only the English label
   * changed.
   *
   * Both are host SLOTS, like the ledger: they appear only where the host app
   * passes a panel. Listed HERE as well as in visibleViews -- the nav renders
   * the intersection, so a key in one and not the other is silently dropped.
   */
  { label: "Affiliates", key: "referrals" },
  { label: "Reviews", key: "reviews" },
  /*
   * "listings" is still a valid KEY, but no longer a TAB: Overview carries one
   * section per community with that listing's own numbers and terms, plus the
   * way to ask another community to carry this. A tab that repeats the first
   * screen less well is a second place to look for one answer.
   */
  { label: "Agenda", key: "agenda" },
  { label: "Ledger", key: "ledger" },
  // This event on Luma, Shotgun and Google Calendar (src/integrations).
  { label: "Integrations", key: "integrations" },
  // Activity log — reverse-chrono feed of every host-visible action.
  // Lives near the end so the day-to-day tabs (Attendees/Hosts/etc.)
  // stay in the primary scan position. Plan doc:
  // cobuntu-backend-monorepo/docs/features/event-activity-log.md.
  { label: "Activity", key: "activity" },
  { label: "WhatsApp Updates (Coming Soon)", key: "updates", disabled: true },
];

/**
 * Persistent horizontal sub-nav for the event manage area. The active tab is a
 * pill in the community's colour; the strip scrolls sideways on a phone, with
 * a fade on whichever end has more behind it.
 */
export function SectionsNav({ communityTag: _communityTag, activeView, onViewChange, visibleViews, lockedViews, extraViews }: Props) {
  const t = useEventT("eventsUi.manageUi.sectionsNav");
  const tLocked = useEventT("eventsUi.manageUi.reviewerLocked");
  const tabRefs = useRef<Map<string, HTMLButtonElement | null>>(new Map());
  const containerRef = useRef<HTMLDivElement>(null);

  /*
   * Which ends have more strip behind them. Drives the fades below.
   *
   * Kept as one object so a scroll sets state once rather than twice, and so
   * the common case -- a desktop where every tab fits and both are false --
   * settles after the first pass and stops re-rendering.
   */
  const [edges, setEdges] = useState({ left: false, right: false });

  function recompute() {
    const c = containerRef.current;
    if (!c) return;


    /*
     * The 1px slack is not superstition: scrollLeft is fractional under a
     * browser zoom or a fractional device pixel ratio, so `scrollLeft < max`
     * stays true by a quarter-pixel at the end of the strip and the right
     * fade never goes away.
     */
    const max = c.scrollWidth - c.clientWidth;
    const next = { left: c.scrollLeft > 1, right: c.scrollLeft < max - 1 };
    setEdges((prev) => (prev.left === next.left && prev.right === next.right ? prev : next));
  }

  /*
   * Put the active tab on screen before the fades are measured.
   *
   * Landing on Activity from a saved URL used to show the first three tabs and
   * no underline anywhere, which reads as a broken nav rather than a scrolled
   * one. Done by setting scrollLeft rather than scrollIntoView: that walks
   * every scrollable ancestor and would drag the page itself.
   */
  useLayoutEffect(() => {
    const c = containerRef.current;
    const node = tabRefs.current.get(activeView);
    if (c && node) {
      const left = node.offsetLeft;
      const right = left + node.offsetWidth;
      if (left < c.scrollLeft) c.scrollLeft = left - 8;
      else if (right > c.scrollLeft + c.clientWidth) c.scrollLeft = right - c.clientWidth + 8;
    }
    recompute();
  }, [activeView, visibleViews, extraViews]);

  useEffect(() => {
    function onResize() { recompute(); }
    window.addEventListener("resize", onResize);
    const c = containerRef.current;
    if (c) c.addEventListener("scroll", recompute, { passive: true });
    return () => {
      window.removeEventListener("resize", onResize);
      if (c) c.removeEventListener("scroll", recompute);
    };
  }, []);

  return (
    /*
     * THE FADES LIVE OUTSIDE THE SCROLLER, THE BORDER WITH THEM.
     *
     * An overlay inside an overflow-x-auto element scrolls away with the
     * content it is supposed to be masking. So the wrapper holds the fades and
     * the bottom rule, and only the tabs scroll. The scrollbar itself is
     * hidden: a visible one on a phone is a desktop widget rendered at the
     * wrong size, and the fade is the affordance that replaces it.
     */
    // data-emui="tabs" / "tab": stable hooks for a host stylesheet (tejahouse.com
    // draws the strip as pills), so it never has to match these utilities.
    <div className="relative -mx-1 mb-6 border-b border-black/[.08]" data-emui="tabs">
      <div
        ref={containerRef}
        className="relative flex items-center gap-[22px] overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
      {navItems(visibleViews, extraViews).map((s) => {
        const active = s.key === activeView;
        const disabled = !!s.disabled;
        return (
          <button
            key={s.key}
            ref={(el) => { tabRefs.current.set(s.key, el); }}
            onClick={disabled ? undefined : () => onViewChange(s.key)}
            disabled={disabled}
            aria-disabled={disabled || undefined}
            title={disabled ? t("comingSoon") : undefined}
            aria-current={active ? "page" : undefined}
            data-emui="tab"
            /*
             * Underline tabs: grey text, the current tab in ink with a 2px ink
             * underline that sits on the strip's hairline. 44px tall, the touch
             * target, at every width.
             */
            className={`relative inline-flex min-h-11 items-center px-0 text-[14px] font-medium whitespace-nowrap transition-colors ${
              disabled
                ? "text-zinc-300 cursor-not-allowed"
                : active
                  ? "cursor-pointer text-[color:var(--mg-ink,#151515)] shadow-[inset_0_-2px_0_var(--mg-ink,#151515)]"
                  : "text-black/[.44] hover:text-[color:var(--mg-ink,#151515)] cursor-pointer"
            }`}
          >
            {s.label ?? sectionLabel(t, s.key as ViewKey)}
          </button>
        );
      })}

      </div>

      {/*
        * The fades. Present only while there is something behind that edge,
        * which is what makes them an indicator rather than decoration -- a
        * strip that fits shows neither, so a desktop never sees them.
        *
        * They sit above the rule (bottom-px) so the border reads as one
        * unbroken line under them.
        *
        * The colour is the PAGE's, not white. The community app themes its
        * background per community (lib/theme.ts sets --bg-color from the
        * community's own bgColor), so a hardcoded white fade paints a white
        * smear over a branded page. The admin app sets no such variable and
        * takes the #fff fallback, which is what it was already.
        */}
      <span
        aria-hidden
        className={`pointer-events-none absolute left-0 top-0 bottom-px w-8 bg-gradient-to-r from-[var(--bg-color,#fff)] to-transparent transition-opacity duration-200 motion-reduce:transition-none ${edges.left ? "opacity-100" : "opacity-0"}`}
      />
      <span
        aria-hidden
        className={`pointer-events-none absolute right-0 top-0 bottom-px w-8 bg-gradient-to-l from-[var(--bg-color,#fff)] to-transparent transition-opacity duration-200 motion-reduce:transition-none ${edges.right ? "opacity-100" : "opacity-0"}`}
      />
    </div>
  );
}

/*
 * SECTIONS keeps its English labels for readability in the source; this is
 * what renders. Literal keys, so the key-coverage test sees every one.
 */
function sectionLabel(t: NamespacedT, key: ViewKey): string {
  switch (key) {
    case "overview": return t("overview");
    case "communities": return t("communities");
    case "ledger": return t("ledger");
    case "details": return t("details");
    case "pricing": return t("pricing");
    case "hosts": return t("hosts");
    case "referrals": return t("referrals");
    case "listings": return t("listings");
    case "agenda": return t("agenda");
    case "attendees": return t("attendees");
    case "reviews": return t("reviews");
    case "integrations": return t("integrations");
    case "activity": return t("activity");
    case "updates": return t("updates");
  }
}

/** The tab order, for tests that assert it without rendering the strip. */
export const SECTION_KEYS: ViewKey[] = SECTIONS.map((s) => s.key);
