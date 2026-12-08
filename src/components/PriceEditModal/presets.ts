"use client";

import { createContext, useContext } from "react";

/**
 * Suggested ticket prices a host app can turn on (host apps on the v1 flow: TEJÁ).
 *
 * The package's default stays "never fabricate an amount": a paid ticket
 * starts blank so the host types a number. A venue that publishes house
 * prices (TEJÁ: €11 general, pay what you want from €5 with €10 suggested)
 * passes them here so a ticket starts filled with a price the host can
 * change. Amounts are whole currency units, not cents.
 */
export interface PresetPrices {
  /** A paid ticket's starting price. */
  paid?: number;
  /** A pay-what-you-want ticket's starting suggested price and minimum. */
  pwyw?: { suggested?: number; min?: number };
}

/** A one-tap ticket under the ticket list, e.g. Early bird at €7. */
export interface QuickTier {
  name: string;
  price: number;
}

/**
 * Carried by context rather than props because the ticket editor that needs
 * it (BasicsStep) sits three components below EventForm, and every one of
 * them is shared with the manage page that must never see presets. Null (the
 * default) means no presets: every component behaves as without the option.
 */
export const PresetPricesContext = createContext<PresetPrices | null>(null);

export function usePresetPrices(): PresetPrices | null {
  return useContext(PresetPricesContext);
}

/** An amount as the price inputs hold it ("11.00"). */
export function presetAmount(n: number | undefined): string {
  return n === undefined || !Number.isFinite(n) ? "" : n.toFixed(2);
}

/** True when a stored price string is the same amount as a preset. */
export function isPresetAmount(price: string | undefined, n: number | undefined): boolean {
  if (n === undefined || price === undefined || price.trim() === "") return false;
  const p = parseFloat(price);
  return Number.isFinite(p) && Math.abs(p - n) < 0.005;
}

/**
 * The patch for switching a ticket's pricing model, with presets applied
 * only while the host has not typed their own amounts. Without presets the
 * patch is just the mode, as without presets.
 */
export function pricingModePatch(
  t: { price: string; pwywMin?: string },
  mode: "fixed" | "pwyw",
  presets: PresetPrices | null,
): { priceMode: "fixed" | "pwyw"; price?: string; pwywMin?: string } {
  if (!presets) return { priceMode: mode };
  const blank = (t.price ?? "").trim() === "";
  if (mode === "pwyw" && presets.pwyw) {
    const untouched = blank || isPresetAmount(t.price, presets.paid);
    const minUntouched = (t.pwywMin ?? "").trim() === "";
    return {
      priceMode: "pwyw",
      ...(untouched && presets.pwyw.suggested !== undefined ? { price: presetAmount(presets.pwyw.suggested) } : {}),
      ...(minUntouched && presets.pwyw.min !== undefined ? { pwywMin: presetAmount(presets.pwyw.min) } : {}),
    };
  }
  if (mode === "fixed" && presets.paid !== undefined) {
    // Back to a fixed price: only undo what the preset filled in.
    const untouched = blank || isPresetAmount(t.price, presets.pwyw?.suggested);
    const minIsPreset = isPresetAmount(t.pwywMin, presets.pwyw?.min);
    return {
      priceMode: "fixed",
      ...(untouched ? { price: presetAmount(presets.paid) } : {}),
      ...(minIsPreset ? { pwywMin: "" } : {}),
    };
  }
  return { priceMode: mode };
}
