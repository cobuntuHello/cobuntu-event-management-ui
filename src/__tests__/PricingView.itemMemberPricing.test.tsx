import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import { renderWithConfig, mockFetch } from "./test-utils";
import { ManageAccessProvider } from "../lib/manageAccess";
import { PricingView } from "../page/views/PricingView";

/**
 * The event's member prices on the manage page (T-448): the "Member prices"
 * row for the whole event, its window, and the writes it makes against
 * /events/:eventId/member-pricing.
 */

vi.mock("@cobuntu/management-ui-shared", async (orig) => ({ ...(await orig() as any), DiscountCodesSection: () => null }));
vi.mock("../components/PriceEditModal/DonationsSection", () => ({
  DonationsHeading: () => null,
  DonationsSection: () => null,
}));
vi.mock("../components/PriceEditModal", () => ({
  PriceEditModal: (props: any) => (
    <div data-testid="price-modal">
      <span data-testid="item-rows">{JSON.stringify(props.itemMemberPricing?.rows ?? null)}</span>
    </div>
  ),
}));

const SEGMENTS = [
  { id: "seg-creators", name: "Creators membership" },
  { id: "seg-coach", name: "Pathseekers Coach" },
];

function event(over: Record<string, unknown> = {}) {
  return {
    id: "evt-1",
    slug: "talks",
    communityId: "comm-1",
    tiers: [
      { id: "tier-std", name: "Standard", capacity: null, publishedAt: "2026-10-01T00:00:00.000Z", products: { price: 4000, currency: "EUR" }, memberPricingSource: "ITEM" },
      { id: "tier-early", name: "Early bird", capacity: null, publishedAt: "2026-10-01T00:00:00.000Z", products: { price: 3000, currency: "EUR" }, memberPricingSource: "OWN" },
    ],
    ...over,
  };
}

function render(ev = event(), rows: any[] = [], extraRoutes: any[] = []) {
  const fetchFn = mockFetch([
    ...extraRoutes,
    { method: "GET", url: /\/api\/communities\/demo\/member-pricing\/segments(\?scope=community)?$/, body: SEGMENTS },
    { method: "GET", url: /\/api\/communities\/demo\/events\/evt-1\/member-pricing$/, body: rows },
    { method: "GET", url: /\/shared-form$/, status: 404, body: {} },
  ]);
  const showToast = vi.fn();
  const onUpdate = vi.fn();
  renderWithConfig(
    <ManageAccessProvider canEdit>
      {/* Opened by slug, as the manage page often is: writes must use the id. */}
      <PricingView event={ev} communityTag="demo" eventId="talks" onUpdate={onUpdate} showToast={showToast} />
    </ManageAccessProvider>,
  );
  return { fetchFn, showToast, onUpdate };
}

beforeEach(() => vi.clearAllMocks());

describe("PricingView: the event's member prices", () => {
  it("summarises the saved prices, read from the event's id", async () => {
    const { fetchFn } = render(event(), [{ id: "r1", segmentId: "seg-creators", mode: "PERCENT_OFF", value: 20 }]);
    expect(await screen.findByText("Creators membership 20% off")).toBeInTheDocument();
    expect(fetchFn.mock.calls.some(([u]: any) => String(u).endsWith("/api/communities/demo/events/evt-1/member-pricing"))).toBe(true);
  });

  it("an inherited amount off at or above a ticket's price says on its card that members get it free", async () => {
    render(event({
      tiers: [
        { id: "tier-std", name: "Standard", capacity: null, publishedAt: null, products: { price: 4000, currency: "EUR" }, memberPricingSource: "ITEM" },
        { id: "tier-late", name: "Last minute", capacity: null, publishedAt: null, products: { price: 1500, currency: "EUR" }, memberPricingSource: "ITEM" },
        { id: "tier-own", name: "Early bird", capacity: null, publishedAt: null, products: { price: 1000, currency: "EUR" }, memberPricingSource: "OWN" },
      ],
    }), [{ id: "r1", segmentId: "seg-coach", mode: "FLAT_OFF", value: 1500 }]);
    const notes = await screen.findAllByTestId("ticket-flat-off-free");
    expect(notes).toHaveLength(1);
    expect(notes[0]!.textContent).toBe("Pathseekers Coach would pay nothing for this ticket");
  });

  it("an inherited amount off LARGER than a ticket's price is an error on its card, naming the ticket", async () => {
    render(event({
      tiers: [
        { id: "tier-std", name: "Standard", capacity: null, publishedAt: null, products: { price: 4000, currency: "EUR" }, memberPricingSource: "ITEM" },
        { id: "tier-late", name: "Last minute", capacity: null, publishedAt: null, products: { price: 1200, currency: "EUR" }, memberPricingSource: "ITEM" },
      ],
    }), [{ id: "r1", segmentId: "seg-coach", mode: "FLAT_OFF", value: 1500 }]);
    const notes = await screen.findAllByTestId("ticket-flat-off-over");
    expect(notes).toHaveLength(1);
    expect(notes[0]!.textContent).toBe("Pathseekers Coach gets €15 off, more than Last minute costs (€12)");
    expect(screen.queryByTestId("ticket-flat-off-free")).not.toBeInTheDocument();
  });

  it("the window shows Free / Paid membership from the segments route's isFree", async () => {
    render(event(), [], [
      { method: "GET", url: /\/api\/communities\/demo\/member-pricing\/segments(\?scope=community)?$/, body: [
        { id: "seg-creators", name: "Creators membership", isFree: false },
        { id: "seg-coach", name: "Pathseekers Coach", isFree: true },
      ] },
    ]);
    const row = await screen.findByTestId("item-member-prices-row");
    await waitFor(() => expect(row).toBeEnabled());
    fireEvent.click(row);
    const modal = await screen.findByTestId("item-member-prices");
    await waitFor(() => expect(within(within(modal).getByTestId("item-price-row-seg-coach")).getByText("No-fee membership")).toBeInTheDocument());
    expect(within(within(modal).getByTestId("item-price-row-seg-creators")).getByText("Paid membership")).toBeInTheDocument();
  });

  it("a ticket on its own member prices says so on its card", async () => {
    render();
    expect(await screen.findByText(/Own member prices/)).toBeInTheDocument();
  });

  it("greyed with 'Add a paid ticket first' when every ticket is free", async () => {
    render(event({ tiers: [{ id: "t", name: "Guest", capacity: null, publishedAt: null, products: { price: 0, currency: "EUR" } }] }));
    const row = await screen.findByTestId("item-member-prices-row");
    expect(row).toBeDisabled();
    expect(within(row).getByText("Add a paid ticket first")).toBeInTheDocument();
  });

  it("Save POSTs each new row by segmentId and reports sentForReview for a seller", async () => {
    const { fetchFn, showToast, onUpdate } = render(event(), [], [
      { method: "POST", url: /\/events\/evt-1\/member-pricing$/, status: 201, body: { id: "new", sentForReview: true } },
    ]);
    const row = await screen.findByTestId("item-member-prices-row");
    await waitFor(() => expect(within(row).getByText("Members pay the full price")).toBeInTheDocument());
    expect(within(row).getByText("Off")).toBeInTheDocument();
    fireEvent.click(row);
    const modal = await screen.findByTestId("item-member-prices");
    // Early bird keeps its own; Standard is the inheriting ticket.
    expect(within(modal).getByTestId("item-prices-own-line")).toHaveTextContent("Early bird keeps its own member prices.");
    fireEvent.click(within(modal).getByRole("switch", { name: "Member price for Creators membership" }));
    fireEvent.change(within(modal).getByLabelText("Discount for Creators membership"), { target: { value: "20" } });
    expect(within(modal).getByTestId("item-price-result")).toHaveTextContent("Standard €40 → €32");
    fireEvent.click(screen.getByTestId("item-member-prices-save"));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith("Member prices saved. Your listing went back to the community for review."));
    const post = fetchFn.mock.calls.find(([, init]: any) => init?.method === "POST")!;
    expect(String(post[0])).toBe("http://api.test/api/communities/demo/events/evt-1/member-pricing");
    expect(JSON.parse(String((post[1] as RequestInit).body))).toEqual({ segmentId: "seg-creators", mode: "PERCENT_OFF", value: 20 });
    expect(onUpdate).toHaveBeenCalled();
  });

  it("Turn off DELETEs every saved row", async () => {
    const { fetchFn } = render(event(), [
      { id: "r1", segmentId: "seg-creators", mode: "PERCENT_OFF", value: 20 },
      { id: "r2", segmentId: "seg-coach", mode: "PERCENT_OFF", value: 30 },
    ], [
      { method: "DELETE", url: /\/events\/evt-1\/member-pricing\/r[12]$/, body: { success: true, sentForReview: false } },
    ]);
    fireEvent.click(await screen.findByText("Creators membership 20% off · Pathseekers Coach 30% off"));
    fireEvent.click(await screen.findByTestId("item-member-prices-turn-off"));
    await waitFor(() => expect(fetchFn.mock.calls.filter(([, i]: any) => i?.method === "DELETE")).toHaveLength(2));
  });

  it("hands the saved rows to the ticket editor", async () => {
    render(event(), [{ id: "r1", segmentId: "seg-creators", mode: "PERCENT_OFF", value: 20 }]);
    await screen.findByText("Creators membership 20% off");
    fireEvent.click(screen.getByText("Standard"));
    expect(JSON.parse(screen.getByTestId("item-rows").textContent!)).toEqual([
      { id: "r1", segmentId: "seg-creators", mode: "PERCENT_OFF", value: 20 },
    ]);
  });
});
