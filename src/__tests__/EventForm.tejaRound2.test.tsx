import { beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EventForm } from "../components/EventForm";
import { BasicsStep } from "../components/PriceEditModal/steps/BasicsStep";
import { PresetPricesContext, pricingModePatch, type PresetPrices } from "../components/PriceEditModal/presets";
import type { DraftTier } from "../components/PriceEditModal/types";
import { __resetStripeStatusCache } from "../components/stripe-status";
import { renderWithConfig, mockFetch } from "./test-utils";

/**
 * TEJÁ 0.109.5: the opt-in pieces the host form's round 2 needs, on TEJÁ's
 * own 0.109 line (it does not take the v2 wizard).
 *
 * Every prop here is OFF by default, and the first case in each block proves
 * that off is 0.109.4: TEJÁ's form is customised by class names and text, so
 * an "off" that still moves a node is a regression on tejahouse.com.
 */

const TEJA: PresetPrices = { paid: 11, pwyw: { suggested: 10, min: 5 } };
const QUICK = [{ name: "Early bird", price: 7 }];

const FREE_TIER = {
  localId: "t1", name: "General admission", description: "", price: "0", currency: "EUR",
  capacity: "", isRecurring: false, recurringInterval: "monthly" as const,
  publishedAt: new Date().toISOString(),
};

function renderCommerce(props: Record<string, unknown> = {}, tiers: unknown[] = [FREE_TIER]) {
  const onChange = vi.fn();
  renderWithConfig(
    <EventForm communityTag="c-1" page="commerce" onChange={onChange}
      initialData={{ tiers } as any} {...props} />,
  );
  return { onChange, last: () => onChange.mock.calls.at(-1)![0] };
}

async function pickPaid(user: ReturnType<typeof userEvent.setup>) {
  const paid = await screen.findByRole("button", { name: /Paid entry/ });
  await waitFor(() => expect(paid).not.toBeDisabled());
  await user.click(paid);
  await waitFor(() => expect(paid).toHaveAttribute("aria-pressed", "true"));
}

beforeEach(() => {
  __resetStripeStatusCache();
  mockFetch([{ url: /\/stripe\/connected/, body: { connected: true, chargesEnabled: true } }]);
});

describe("off by default: the pricing step is 0.109.4's", () => {
  it("Paid entry leaves the price blank, says Price needed, and adds nothing", async () => {
    const user = userEvent.setup();
    const { last } = renderCommerce();
    await pickPaid(user);
    await waitFor(() => expect(last().tiers[0].price).toBe(""));
    expect(screen.getByText("Price needed")).toBeTruthy();
    expect(screen.queryByTestId("tier-inline-price")).toBeNull();
    expect(screen.queryByTestId("quick-tier")).toBeNull();
    expect(screen.queryByTestId("whole-event-label")).toBeNull();
    expect(screen.queryByTestId("event-capacity-row")).toBeNull();
    expect("eventCapacity" in last()).toBe(false);
  });
});

describe("presetPrices + inlineTierPrice", () => {
  it("Paid entry starts the ticket at the house price, shown in a box on the card", async () => {
    const user = userEvent.setup();
    const { last } = renderCommerce({ presetPrices: TEJA, inlineTierPrice: true });
    await pickPaid(user);
    await waitFor(() => expect(last().tiers[0].price).toBe("11.00"));
    const box = screen.getByRole("spinbutton", { name: "Price for General admission" }) as HTMLInputElement;
    expect(box.value).toBe("11.00");
    expect(screen.getByTestId("tier-price-suggested").textContent).toBe("Suggested, change it");
    expect(screen.queryByText("Price needed")).toBeNull();
  });

  it("a price typed in the box is the ticket's price, and stops reading as suggested", async () => {
    const user = userEvent.setup();
    const { last } = renderCommerce({ presetPrices: TEJA, inlineTierPrice: true });
    await pickPaid(user);
    const box = await screen.findByRole("spinbutton", { name: "Price for General admission" });
    fireEvent.change(box, { target: { value: "14" } });
    await waitFor(() => expect(last().tiers[0].price).toBe("14"));
    expect(screen.queryByTestId("tier-price-suggested")).toBeNull();
    // The host's own price is kept: switching entry type now asks first.
    await user.click(screen.getByRole("button", { name: /Free entry/ }));
    expect(await screen.findByText("Reset to this preset?")).toBeTruthy();
  });

  it("a price the host already set is never replaced by the suggestion", async () => {
    const user = userEvent.setup();
    const { last } = renderCommerce({ presetPrices: TEJA }, [{ ...FREE_TIER, price: "25" }]);
    await pickPaid(user);
    expect(last().tiers[0].price).toBe("25");
  });

  it("the box shows only while Paid entry is picked", async () => {
    renderCommerce({ presetPrices: TEJA, inlineTierPrice: true });
    await screen.findByRole("button", { name: /Free entry/ });
    expect(screen.queryByTestId("tier-inline-price")).toBeNull();
  });

  it("inline price without presets: the box starts blank and the card still says Price needed", async () => {
    const user = userEvent.setup();
    renderCommerce({ inlineTierPrice: true });
    await pickPaid(user);
    const box = screen.getByRole("spinbutton", { name: "Price for General admission" }) as HTMLInputElement;
    expect(box.value).toBe("");
    expect(screen.getByText("Price needed")).toBeTruthy();
  });
});

describe("quickTiers", () => {
  it("offers Early bird at €7 under Paid entry, and opens it filled in", async () => {
    const user = userEvent.setup();
    renderCommerce({ presetPrices: TEJA, quickTiers: QUICK });
    expect(screen.queryByTestId("quick-tier")).toBeNull();
    await pickPaid(user);
    const quick = screen.getByTestId("quick-tier");
    expect(quick.textContent).toContain("Early bird, €7.00");
    await user.click(quick);
    expect(await screen.findByDisplayValue("Early bird")).toBeTruthy();
    expect(screen.getByDisplayValue("7.00")).toBeTruthy();
  });

  it("is gone once the event has a ticket with that name", async () => {
    const user = userEvent.setup();
    renderCommerce({ quickTiers: QUICK }, [{ ...FREE_TIER, price: "9" }, { ...FREE_TIER, localId: "t2", name: "Early bird", price: "7" }]);
    await pickPaid(user);
    expect(screen.queryByTestId("quick-tier")).toBeNull();
  });
});

describe("eventWideRows: the event capacity row", () => {
  it("off, then typed: blank says off, a number becomes the event's places", async () => {
    const { last } = renderCommerce({ eventWideRows: true });
    expect((await screen.findByTestId("whole-event-label")).textContent).toBe("For the whole event");
    const row = screen.getByTestId("event-capacity-row");
    expect(row.textContent).toContain("Off. Each ticket stops at its own limit.");
    const input = screen.getByRole("textbox", { name: "Event capacity" });
    fireEvent.change(input, { target: { value: "4a0" } });
    await waitFor(() => expect(last().eventCapacity).toBe("40"));
    expect(row.textContent).toContain("40 places across all tickets");
  });

  it("0 is not a capacity: it reads as off", async () => {
    const { last } = renderCommerce({ eventWideRows: true });
    const input = await screen.findByRole("textbox", { name: "Event capacity" });
    fireEvent.change(input, { target: { value: "0" } });
    await waitFor(() => expect(last().eventCapacity).toBe(""));
  });
});

describe("pay what you want presets (pricingModePatch)", () => {
  const blank = { price: "", pwywMin: "" };

  it("without presets the patch is just the mode", () => {
    expect(pricingModePatch(blank, "pwyw", null)).toEqual({ priceMode: "pwyw" });
    expect(pricingModePatch(blank, "fixed", null)).toEqual({ priceMode: "fixed" });
  });

  it("to pay what you want: €10 suggested, €5 minimum, over a blank or house price", () => {
    expect(pricingModePatch(blank, "pwyw", TEJA)).toEqual({ priceMode: "pwyw", price: "10.00", pwywMin: "5.00" });
    expect(pricingModePatch({ price: "11.00", pwywMin: "" }, "pwyw", TEJA)).toEqual({ priceMode: "pwyw", price: "10.00", pwywMin: "5.00" });
  });

  it("never overwrites what the host typed", () => {
    expect(pricingModePatch({ price: "18", pwywMin: "8" }, "pwyw", TEJA)).toEqual({ priceMode: "pwyw" });
  });

  it("back to a fixed price undoes only what the preset filled in", () => {
    expect(pricingModePatch({ price: "10.00", pwywMin: "5.00" }, "fixed", TEJA)).toEqual({ priceMode: "fixed", price: "11.00", pwywMin: "" });
    expect(pricingModePatch({ price: "15", pwywMin: "6" }, "fixed", TEJA)).toEqual({ priceMode: "fixed" });
  });
});

describe("the ticket editor reads the presets from context", () => {
  const TIER = {
    localId: "t1", name: "General admission", description: "", price: "", currency: "EUR", capacity: "",
    isRecurring: false, recurringInterval: "monthly", priceMode: "fixed", pwywMin: "",
    installmentEnabled: false, installmentTotal: "", installmentCount: "", installmentInterval: "",
    autoScheduleEnabled: false, salesStartAt: null, salesEndAt: null, draftForm: null, draftMemberPricing: null,
  } as unknown as DraftTier;

  it("with presets, Pay what you want fills €10 suggested and €5 minimum", async () => {
    const user = userEvent.setup();
    const onUpdate = vi.fn();
    renderWithConfig(
      <PresetPricesContext.Provider value={TEJA}>
        <BasicsStep t={TIER} onUpdate={onUpdate} communityTag="c-1" draftMode />
      </PresetPricesContext.Provider>,
    );
    await user.click(screen.getByRole("button", { name: "Pay what you want" }));
    expect(onUpdate).toHaveBeenLastCalledWith({ priceMode: "pwyw", price: "10.00", pwywMin: "5.00" });
  });

  it("without, it only switches the mode (0.109.4)", async () => {
    const user = userEvent.setup();
    const onUpdate = vi.fn();
    renderWithConfig(<BasicsStep t={TIER} onUpdate={onUpdate} communityTag="c-1" draftMode />);
    await user.click(screen.getByRole("button", { name: "Pay what you want" }));
    expect(onUpdate).toHaveBeenLastCalledWith({ priceMode: "pwyw" });
  });
});

describe("the prebuilt event-wizard.css (TEJÁ has no Tailwind of its own)", () => {
  it("styles the price box and the capacity row", () => {
    const css = readFileSync(join(__dirname, "../../dist/event-wizard.css"), "utf8");
    for (const cls of ["pr-\\[156px\\]", "right-10", "top-1\\.5", "w-\\[116px\\]", "w-\\[92px\\]", "border-amber-300", "focus-within\\:ring-2", "focus-within\\:ring-zinc-900\\/15", "min-h-\\[44px\\]", "bg-emerald-100"]) {
      expect(css, cls).toContain(`.cbt-event-wizard .${cls}`);
    }
  });
});
