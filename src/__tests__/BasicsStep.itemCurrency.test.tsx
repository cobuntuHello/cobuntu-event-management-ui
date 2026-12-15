import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import { BasicsStep } from "../components/PriceEditModal/steps/BasicsStep";
import { ItemCurrencyContext } from "../components/PriceEditModal/itemCurrency";
import { renderWithConfig } from "./test-utils";
import type { DraftTier } from "../components/PriceEditModal/types";

/**
 * T-519 on /manage: the event's currency is set from the Tickets header, so a
 * ticket opened there shows it instead of a Currency control of its own. A
 * host app's page that does not say so (no provider) keeps the control.
 */
const TIER = {
  localId: "t1", name: "General", description: "", price: "22", currency: "GBP", capacity: "",
  isRecurring: false, recurringInterval: "monthly", priceMode: "fixed", pwywMin: "",
  installmentEnabled: false, installmentTotal: "", installmentCount: "", installmentInterval: "",
  autoScheduleEnabled: false, salesStartAt: null, salesEndAt: null, draftForm: null, draftMemberPricing: null,
} as unknown as DraftTier;

const step = <BasicsStep t={TIER} onUpdate={vi.fn()} communityTag="c-1" />;

describe("BasicsStep on /manage", () => {
  it("shows the event's currency, with no control of its own", () => {
    renderWithConfig(<ItemCurrencyContext.Provider value={true}>{step}</ItemCurrencyContext.Provider>);
    expect(screen.getByTestId("tier-currency-hint").textContent).toBe("British pound, set for the whole event");
    expect(screen.queryByLabelText("Currency")).toBeNull();
  });

  it("keeps the control where the page does not set the currency for the event", () => {
    renderWithConfig(step);
    expect(screen.queryByTestId("tier-currency-hint")).toBeNull();
    expect(screen.getByLabelText("Currency")).toBeTruthy();
  });
});
