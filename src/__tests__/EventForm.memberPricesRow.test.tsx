import { describe, it, expect } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { EventForm, type EventFormData, type TierItem } from "../components/EventForm";
import { renderWithConfig, mockFetch } from "./test-utils";
import { memberPricingSummary, ticketTakesMemberPricing } from "../components/memberPricesRow";

/**
 * The "Member prices" row for the WHOLE event (T-448, boards T448-TicketsSet,
 * T448-TicketsOff, T448-TicketsAllFree): one row under "For the whole event"
 * whose prices every paid ticket inherits, in place of a row per ticket.
 */

const SEGMENTS = [
  { id: "seg-creators", name: "Creators membership" },
  { id: "seg-coach", name: "Pathseekers Coach" },
];

const ticket = (o: Partial<TierItem> = {}): TierItem => ({
  localId: crypto.randomUUID(), name: "Standard", description: "", price: "40", currency: "EUR",
  capacity: "", isRecurring: false, recurringInterval: "monthly", publishedAt: new Date().toISOString(), ...o,
});

function setup(
  tiers: TierItem[],
  {
    segments = SEGMENTS,
    scope = "community" as "seller" | "community",
    page = "tickets" as "tickets" | "commerce",
    itemMemberPricing = [] as EventFormData["itemMemberPricing"],
    memberPricesStep = false,
  } = {},
) {
  const fetchSpy = mockFetch([
    { url: /\/stripe\/connected/, body: { connected: true } },
    { url: /\/member-pricing\/segments(\?scope=community)?$/, body: segments },
  ]);
  const emitted: EventFormData[] = [];
  renderWithConfig(
    <EventForm communityTag="pbn" page={page} showMemberPricing memberPricingScope={scope}
      memberPricesStep={memberPricesStep}
      initialData={{ tiers, itemMemberPricing } as any}
      onChange={(d) => emitted.push(d)} />,
  );
  return { fetchSpy, emitted };
}

const row = () => screen.getByTestId("item-member-prices-row");

describe("memberPricesRow helpers (events)", () => {
  it("a ticket that charges takes member pricing; a free one does not", () => {
    expect(ticketTakesMemberPricing({ price: "275" })).toBe(true);
    expect(ticketTakesMemberPricing({ price: "0" })).toBe(false);
    expect(ticketTakesMemberPricing({ price: "" })).toBe(true); // "Price needed" after Paid entry
    expect(ticketTakesMemberPricing({ price: "0", priceMode: "pwyw" })).toBe(true);
  });

  it("summarises a ticket's own overrides against the tier's name", () => {
    expect(memberPricingSummary({
      currency: "EUR",
      draftMemberPricing: [
        { segmentId: "seg-creators", mode: "FIXED_PRICE", value: 6500 },
        { segmentId: "seg-coach", mode: "FLAT_OFF", value: 1000 },
      ],
    }, SEGMENTS)).toBe("Creators membership €65.00 · Pathseekers Coach €10.00 off");
  });
});

describe("EventForm: Member prices for the whole event", () => {
  it("T448-TicketsSet: summarises the event's prices as '20% off'", async () => {
    setup([ticket()], {
      itemMemberPricing: [
        { segmentId: "seg-creators", mode: "PERCENT_OFF", value: 20 },
        { segmentId: "seg-coach", mode: "PERCENT_OFF", value: 30 },
      ],
    });
    expect(await screen.findByText("Creators membership 20% off · Pathseekers Coach 30% off")).toBeInTheDocument();
    expect(within(row()).getByText("Member prices")).toBeInTheDocument();
  });

  it("T448-TicketsOff: says it is off when nothing is set", async () => {
    setup([ticket()]);
    await waitFor(() => expect(within(row()).getByText("Off. Members pay the full price.")).toBeInTheDocument());
  });

  it("T448-TicketsAllFree: greyed with 'Add a paid ticket first' while every ticket is free", async () => {
    setup([ticket({ price: "0" })]);
    await waitFor(() => expect(within(row()).getByText("Add a paid ticket first")).toBeInTheDocument());
    expect(row()).toBeDisabled();
    fireEvent.click(row());
    expect(screen.queryByTestId("item-member-prices")).not.toBeInTheDocument();
  });

  it("sits under 'For the whole event', one row however many tickets", async () => {
    setup([ticket(), ticket({ name: "VIP", price: "80" })]);
    await waitFor(() => expect(screen.getAllByTestId("item-member-prices-row")).toHaveLength(1));
    expect(screen.queryByText("Member prices · Standard")).not.toBeInTheDocument();
  });

  it("hidden when the community has no membership to price for", async () => {
    const { fetchSpy } = setup([ticket()], { segments: [] });
    await waitFor(() => expect(fetchSpy.mock.calls.some((c) => /segments/.test(String(c[0])))).toBe(true));
    await waitFor(() => expect(screen.queryByTestId("item-member-prices-row")).not.toBeInTheDocument());
  });

  it("memberPricesStep no longer hides the row (the prop is a no-op)", async () => {
    setup([ticket()], { memberPricesStep: true });
    await waitFor(() => expect(row()).toBeInTheDocument());
  });

  it("a ticket added later under an inherited amount off it cannot cover says on its row that members get it free", async () => {
    setup([ticket({ name: "Standard", price: "40" }), ticket({ name: "Early bird", price: "10" })], {
      itemMemberPricing: [{ segmentId: "seg-coach", mode: "FLAT_OFF", value: 1000 }],
    });
    const notes = await screen.findAllByTestId("ticket-flat-off-free");
    // Only Early bird (€10 under €10 off); Standard (€40) is fine.
    expect(notes).toHaveLength(1);
    expect(notes[0]!.textContent).toBe("Pathseekers Coach would pay nothing for this ticket");
  });

  it("an inherited amount off LARGER than a ticket's price is an error on its row, and the wizard is told (memberPricingError)", async () => {
    const { emitted } = setup([ticket({ name: "Standard", price: "40" }), ticket({ name: "Early bird", price: "8" })], {
      itemMemberPricing: [{ segmentId: "seg-coach", mode: "FLAT_OFF", value: 1000 }],
    });
    const notes = await screen.findAllByTestId("ticket-flat-off-over");
    expect(notes).toHaveLength(1);
    expect(notes[0]!.textContent).toBe("Pathseekers Coach gets €10 off, more than Early bird costs (€8)");
    expect(screen.queryByTestId("ticket-flat-off-free")).not.toBeInTheDocument();
    await waitFor(() => expect(emitted[emitted.length - 1]?.memberPricingError).toBe(
      "Pathseekers Coach gets €10 off, more than Early bird costs (€8). Lower the amount off or give this ticket its own member prices.",
    ));
  });

  it("EQUAL is a warning only: nothing for the wizard to refuse", async () => {
    const { emitted } = setup([ticket({ name: "Early bird", price: "10" })], {
      itemMemberPricing: [{ segmentId: "seg-coach", mode: "FLAT_OFF", value: 1000 }],
    });
    await screen.findAllByTestId("ticket-flat-off-free");
    expect(screen.queryByTestId("ticket-flat-off-over")).not.toBeInTheDocument();
    await waitFor(() => expect(emitted.length).toBeGreaterThan(0));
    expect(emitted[emitted.length - 1]?.memberPricingError ?? null).toBeNull();
  });

  it("a ticket on its own prices is not warned about the event's amount off", async () => {
    setup([ticket({ name: "Early bird", price: "10", memberPricingSource: "OWN", draftMemberPricing: [{ segmentId: "seg-creators", mode: "PERCENT_OFF", value: 10 }] })], {
      itemMemberPricing: [{ segmentId: "seg-coach", mode: "FLAT_OFF", value: 1000 }],
    });
    await screen.findByText(/Own member prices/);
    expect(screen.queryByTestId("ticket-flat-off-free")).not.toBeInTheDocument();
  });

  it("a ticket on its own member prices says so on its row", async () => {
    setup([ticket({ name: "Early bird", price: "30", memberPricingSource: "OWN", draftMemberPricing: [{ segmentId: "seg-creators", mode: "FIXED_PRICE", value: 2000 }] })]);
    expect(await screen.findByText(/Own member prices/)).toBeInTheDocument();
  });

  it("saving the window stages the rows on the form data (the wizard writes them after create)", async () => {
    const { emitted } = setup([ticket()]);
    await waitFor(() => expect(within(row()).getByText("Off. Members pay the full price.")).toBeInTheDocument());
    fireEvent.click(row());
    const modal = await screen.findByTestId("item-member-prices");
    fireEvent.click(within(modal).getByRole("switch", { name: "Member price for Creators membership" }));
    fireEvent.change(within(modal).getByLabelText("Discount for Creators membership"), { target: { value: "20" } });
    expect(within(modal).getByTestId("item-price-result")).toHaveTextContent("Standard €40 → €32");
    fireEvent.click(screen.getByTestId("item-member-prices-save"));
    await waitFor(() => expect(screen.queryByTestId("item-member-prices")).not.toBeInTheDocument());
    expect(emitted[emitted.length - 1].itemMemberPricing).toEqual([
      { segmentId: "seg-creators", mode: "PERCENT_OFF", value: 20 },
    ]);
    expect(within(row()).getByText("Creators membership 20% off")).toBeInTheDocument();
  });

  it("T448-EditTicketEvent: a ticket's editor offers the event's member prices, with what members pay", async () => {
    setup([ticket()], { itemMemberPricing: [{ segmentId: "seg-creators", mode: "PERCENT_OFF", value: 20 }] });
    await screen.findByText("Creators membership 20% off");
    fireEvent.click(screen.getByText("Standard"));
    const uses = await screen.findByRole("combobox", { name: "This ticket uses" });
    expect(uses.textContent).toContain("The event's member prices");
    await waitFor(() => expect(screen.getByTestId("tier-inherited-prices").textContent).toContain("Creators membership €32"));
  });

  it("a leader's community-owned event reads every tier with scope=community", async () => {
    const { fetchSpy } = setup([ticket()], { scope: "community" });
    await waitFor(() => expect(fetchSpy.mock.calls.some((c) => /segments/.test(String(c[0])))).toBe(true));
    const urls = fetchSpy.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.endsWith("/api/communities/pbn/member-pricing/segments?scope=community"))).toBe(true);
  });

  it("the single-page form (commerce) shows the same one row", async () => {
    setup([ticket()], { page: "commerce", scope: "seller" });
    await waitFor(() => expect(within(row()).getByText("Off. Members pay the full price.")).toBeInTheDocument());
  });
});
