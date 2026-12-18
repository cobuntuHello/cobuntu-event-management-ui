"use client";

import * as React from "react";
import { theme } from "../shared/theme";

/**
 * The look the people tabs share (Attendees, Hosts): a page-coloured card,
 * hairline borders, a quiet column header, plain status words with a dot.
 *
 * ── Why inline colours instead of bg-white / zinc ───────────────────────────
 *
 * The community app re-maps Tailwind's `bg-white` to its grey "card" colour,
 * which is why the old tables read grey on a white page. So the card takes the
 * PAGE colour explicitly, and every line and muted word is the host's own text
 * colour at a lower strength. The admin sets none of these variables and gets
 * the fallbacks, which are the neutral look it already had.
 */

export const PAGE_BG = "var(--bg-color, #fff)";
export const TEXT = theme.text;
export const BRAND = theme.brand;
/** Pills by default; a community with square buttons keeps them square. */
export const PILL_RADIUS = "var(--button-radius, 999px)";

/** The host's text colour at `pct`% strength, for muted words and hairlines. */
export function tone(pct: number): string {
  return `color-mix(in srgb, var(--text-color, #18181b) ${pct}%, transparent)`;
}

export const HAIRLINE = tone(9);
export const HAIRLINE_SOFT = tone(6);

export const cardStyle: React.CSSProperties = {
  background: PAGE_BG,
  border: `1px solid ${HAIRLINE}`,
  borderRadius: 16,
};

/** Hover / keyboard-focus wash on a clickable row. Translucent, so it tints any page. */
export const ROW_HOVER = "hover:bg-[rgba(128,128,128,0.05)] focus-visible:bg-[rgba(128,128,128,0.07)]";

/** The list card. `overflow-hidden` keeps the row hover inside the rounded corners. */
export function ManageCard({ children, className = "", ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    // data-emui="card": a stable hook for a host stylesheet (tejahouse.com),
    // which cannot rely on the inline style or utility classes staying put.
    <div data-emui="card" {...rest} className={`overflow-hidden ${className}`} style={cardStyle}>
      {children}
    </div>
  );
}

/**
 * The quiet column header row (11px, uppercase, muted). The caller passes the
 * same grid template its rows use so the labels sit over their columns. Phones
 * never see it: rows there are a single column with no table to label.
 */
export function ColumnHeader({ className = "", children }: { className?: string; children: React.ReactNode }) {
  return (
    <div
      aria-hidden="true"
      className={`hidden md:grid px-5 py-[11px] text-[12.5px] font-medium ${className}`}
      style={{ background: "rgba(128,128,128,0.035)", borderBottom: `1px solid ${HAIRLINE_SOFT}`, color: tone(55) }}
    >
      {children}
    </div>
  );
}

export type StatusTone = "green" | "amber" | "red" | "grey" | "blue";

/*
 * Status colours are MEANINGS, not brand: a community whose brand is red must
 * not turn every confirmed attendee into an alarm. Only the dot carries the
 * colour; the word is plain text, never a pastel pill.
 */
const DOT: Record<StatusTone, string> = {
  green: "#1F7A4D",
  amber: "#B7791F",
  red: "#B42318",
  grey: tone(32),
  blue: "#2F6FDE",
};

export function StatusDot({ tone: t, label, title }: { tone: StatusTone; label: string; title?: string }) {
  return (
    <span
      className="inline-flex items-center gap-[7px] whitespace-nowrap text-[12.5px] md:text-[13.5px]"
      style={{ color: TEXT }}
      title={title}
    >
      <span aria-hidden="true" className="h-[7px] w-[7px] shrink-0 rounded-full" style={{ background: DOT[t] }} />
      {label}
    </span>
  );
}

/**
 * Header-action buttons. 44px tall (the touch-target floor); primary is the
 * community's brand colour, outline sits on the page colour.
 *
 * `phone: false` hides the pill below `sm` (its action moves into a "more"
 * menu there). Built into the display class rather than appended, because
 * `inline-flex` and `hidden` on one element fight over the same property.
 */
export function pill(
  variant: "primary" | "outline",
  opts: { phone?: boolean } = {},
): { className: string; style: React.CSSProperties } {
  const display = opts.phone === false ? "hidden sm:inline-flex" : "inline-flex";
  const base =
    `${display} h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap text-[13.5px] cursor-pointer transition-[opacity,background-color] disabled:cursor-not-allowed disabled:opacity-40`;
  if (variant === "primary") {
    return {
      className: `${base} px-5 font-semibold hover:opacity-90`,
      style: { background: BRAND, color: theme.onBrand, borderRadius: PILL_RADIUS },
    };
  }
  return {
    className: `${base} border px-4 font-medium hover:bg-[rgba(128,128,128,0.06)]`,
    style: { background: PAGE_BG, color: TEXT, borderColor: tone(14), borderRadius: PILL_RADIUS },
  };
}

export function Chevron({ className = "" }: { className?: string }) {
  return (
    <svg
      width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
      className={`opacity-40 transition-opacity group-hover:opacity-80 ${className}`}
      style={{ color: TEXT }}
    >
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}
