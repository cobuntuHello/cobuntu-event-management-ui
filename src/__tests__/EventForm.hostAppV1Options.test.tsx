import { beforeEach, describe, it, expect, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EventForm } from "../components/EventForm";
import { BasicsStep } from "../components/PriceEditModal/steps/BasicsStep";
import { PresetPricesContext, pricingModePatch, type PresetPrices } from "../components/PriceEditModal/presets";
import type { DraftTier } from "../components/PriceEditModal/types";
import { __resetStripeStatusCache } from "../components/stripe-status";
import { renderWithConfig, mockFetch } from "./test-utils";

/**
 * Host apps on the v1 flow (TEJÁ): the opt-in pieces the host form needs
 * (eventWideRows, inlineTierPrice, presetPrices, quickTiers). TEJÁ stays on v1.
 *
 * Every prop here is OFF by default, and the first case in each block proves
 * that off changes nothing: TEJÁ's form is customised by class names and text, so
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

describe("off by default: the pricing step is unchanged", () => {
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
    await user.click(screen.getByRole("button", { name: /^No charge(?!, with)/ }));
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
    await screen.findByRole("button", { name: /^No charge(?!, with)/ });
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

  it("without, it only switches the mode", async () => {
    const user = userEvent.setup();
    const onUpdate = vi.fn();
    renderWithConfig(<BasicsStep t={TIER} onUpdate={onUpdate} communityTag="c-1" draftMode />);
    await user.click(screen.getByRole("button", { name: "Pay what you want" }));
    expect(onUpdate).toHaveBeenLastCalledWith({ priceMode: "pwyw" });
  });
});

/*
 * ticketsLayout "sections" (EventCreateWizard): a v1 host app's pricing step
 * is the v2 tickets slice. What the form adds for it: the capacity row reads
 * "Off" while unset under eventWideRows, and the leave-for-Stripe dialog on
 * that slice honours connectInNewTab like the classic step's.
 */
describe("the tickets slice for a v1 host app", () => {
  function renderTickets(props: Record<string, unknown> = {}) {
    const onChange = vi.fn();
    renderWithConfig(
      <EventForm communityTag="c-1" page="tickets" onChange={onChange}
        initialData={{ tiers: [FREE_TIER] } as any} {...props} />,
    );
    return { onChange, last: () => onChange.mock.calls.at(-1)![0] };
  }

  it("draws the four sections and none of the price-kind cards", async () => {
    renderTickets({ eventWideRows: true });
    for (const id of ["v2-section-tickets", "v2-section-donations", "v2-section-registration", "v2-section-ticket-extras"]) {
      expect(await screen.findByTestId(id)).toBeTruthy();
    }
    expect(screen.getByTestId("tickets-step-v2")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Paid entry/ })).toBeNull();
    expect(screen.queryByText("Paid entry")).toBeNull();
  });

  it("the classic step keeps its cards and has no tickets slice", async () => {
    renderCommerce({ eventWideRows: true });
    expect(await screen.findByRole("button", { name: /Paid entry/ })).toBeTruthy();
    expect(screen.queryByTestId("tickets-step-v2")).toBeNull();
    expect(screen.queryByTestId("v2-section-tickets")).toBeNull();
  });

  it("the capacity row says Off while unset, only under eventWideRows", async () => {
    renderTickets({ eventWideRows: true });
    const row = await screen.findByTestId("event-capacity-row");
    const value = row.querySelector("span.shrink-0");
    expect(value?.textContent).toBe("Off");
  });

  it("without eventWideRows the unset capacity row has no value, as on v2", async () => {
    renderTickets();
    const row = await screen.findByTestId("event-capacity-row");
    expect(row.querySelector("span.shrink-0")).toBeNull();
    expect(row.textContent).toContain("Off. Each ticket stops at its own limit.");
  });

  it("once shown, the slice's capacity rides every emit, also from another page", async () => {
    const onChange = vi.fn();
    const ui = (page: string, initialData: any) => (
      <EventForm communityTag="c-1" page={page as any} onChange={onChange} initialData={initialData} />
    );
    const { rerender } = renderWithConfig(ui("tickets", { tiers: [FREE_TIER], eventCapacity: "30" }));
    await waitFor(() => expect(onChange.mock.calls.at(-1)![0].eventCapacity).toBe("30"));
    rerender(ui("settings", { tiers: [FREE_TIER], eventCapacity: "30" }));
    // A change on the Policies page emits again; the places must still be there.
    const approval = await screen.findByText("Require Approval");
    fireEvent.click(approval);
    await waitFor(() => expect(onChange.mock.calls.at(-1)![0].requiresApproval).toBe(true));
    expect(onChange.mock.calls.at(-1)![0].eventCapacity).toBe("30");
  });

  it("the leave dialog opens Stripe in a new tab with connectInNewTab, and the form stays", async () => {
    const user = userEvent.setup();
    renderTickets({ stripeStatusOverride: { connected: false, connectUrl: "/account/payouts/onboard", connectInNewTab: true } });
    const hrefSpy = vi.spyOn(window.location, "href", "set");
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    await user.click(await screen.findByTestId("donations-row"));
    const notice = await screen.findByTestId("donations-stripe-notice");
    await user.click(within(notice).getByRole("button", { name: "Connect Stripe" }));
    expect(screen.getByText(/Stripe opens in a new tab/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Continue to Stripe/i }));
    expect(openSpy).toHaveBeenCalledWith("/account/payouts/onboard", "_blank", "noopener");
    expect(hrefSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId("tickets-step-v2")).toBeTruthy();
    openSpy.mockRestore();
    hrefSpy.mockRestore();
  });

  it("without connectInNewTab the leave dialog still leaves the page, as on v2", async () => {
    const user = userEvent.setup();
    renderTickets({ stripeStatusOverride: { connected: false, connectUrl: "/account/payouts/onboard" } });
    const hrefSpy = vi.spyOn(window.location, "href", "set");
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    await user.click(await screen.findByTestId("donations-row"));
    const notice = await screen.findByTestId("donations-stripe-notice");
    await user.click(within(notice).getByRole("button", { name: "Connect Stripe" }));
    await user.click(screen.getByRole("button", { name: /Continue to Stripe/i }));
    expect(hrefSpy).toHaveBeenCalledWith("/account/payouts/onboard");
    expect(openSpy).not.toHaveBeenCalled();
    openSpy.mockRestore();
    hrefSpy.mockRestore();
  });
});

describe("stable style hooks (attributes only)", () => {
  it("the classic step marks its rows, icon wells, kind cards, add button and number boxes", async () => {
    const user = userEvent.setup();
    renderCommerce({ eventWideRows: true, inlineTierPrice: true, presetPrices: TEJA, quickTiers: QUICK });
    const kinds = await screen.findAllByRole("button", { name: /entry|^No charge(?!, with)|donations/i });
    expect(kinds.filter((b) => b.getAttribute("data-emui") === "kind").length).toBe(3);
    await pickPaid(user);
    expect(screen.getByTestId("event-capacity-row").getAttribute("data-emui")).toBe("row");
    expect(screen.getByTestId("event-form-row").getAttribute("data-emui")).toBe("row");
    expect(screen.getByTestId("tier-inline-price").getAttribute("data-emui")).toBe("num");
    expect(screen.getByTestId("quick-tier").getAttribute("data-emui")).toBe("add");
    expect(screen.getByRole("button", { name: /Add ticket tier/ }).getAttribute("data-emui")).toBe("add");
    const ticket = screen.getByText("General admission").closest("button")!;
    expect(ticket.getAttribute("data-emui")).toBe("row");
    expect(ticket.querySelector('[data-emui="row-icon"]')).not.toBeNull();
    expect(screen.getByRole("textbox", { name: "Event capacity" }).closest("label")!.getAttribute("data-emui")).toBe("num");
  });

  it("the tickets slice marks the shared rows, their bubbles, the add button and the ticket rows", async () => {
    renderWithConfig(
      <EventForm communityTag="c-1" page="tickets" onChange={vi.fn()} initialData={{ tiers: [FREE_TIER] } as any} />,
    );
    const tickets = await screen.findByTestId("v2-section-tickets");
    await waitFor(() => expect(tickets.querySelector('[data-emui="add"]')).not.toBeNull());
    const ticketRows = screen.getAllByTestId("v2-ticket-row");
    expect(ticketRows.length).toBe(1);
    expect(ticketRows[0].textContent).toContain("General admission");
    expect(ticketRows[0].getAttribute("data-emui")).toBe("row");
    expect(ticketRows[0].querySelector('[data-emui="row-icon"]')).not.toBeNull();
    // A row with its own test id keeps it.
    expect(screen.getByTestId("event-currency-row").getAttribute("data-emui")).toBe("row");
    expect(screen.getByTestId("event-capacity-row").getAttribute("data-emui")).toBe("row");
    expect(screen.getByTestId("v2-section-registration").getAttribute("data-emui")).toBe("section");
  });
});
