import { describe, it, expect, vi } from "vitest";
import { screen, waitFor, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PriceEditModal } from "../components/PriceEditModal";
import { renderWithConfig, mockFetch } from "./test-utils";
import { blankTier } from "../components/PriceEditModal/helpers";

/**
 * A ticket's member prices: "The event's member prices" (ITEM, the default)
 * or "Its own" (OWN), boards T448-EditTicketEvent / T448-EditTicketOwn, and
 * what each choice sends (backend docs/features/item-member-pricing.md).
 */

const ITEM_ROWS = [{ segmentId: "seg-1", mode: "PERCENT_OFF" as const, value: 20 }];
const segments = [{ id: "seg-1", name: "VIPs" }];

async function pick(user: ReturnType<typeof userEvent.setup>, label: string) {
  await user.click(await screen.findByRole("combobox", { name: "This ticket uses" }));
  await user.click(screen.getByRole("option", { name: label }));
}

describe("create wizard (draftMode)", () => {
  const props = (overrides: any = {}) => ({
    communityTag: "c-1",
    onClose: vi.fn(),
    onSaved: vi.fn(),
    showToast: vi.fn(),
    draftMode: true,
    showMemberPricing: true,
    onDraftCommit: vi.fn(),
    initialDraftTiers: [{ ...blankTier(), localId: "l-ga", name: "GA", price: "10" }],
    openTierLocalId: "l-ga",
    ...overrides,
  });
  const routes = () => [
    { method: "GET", url: /\/api\/communities\/c-1\/member-pricing\/segments\?scope=community$/, body: segments },
  ];

  it("a new ticket uses the event's member prices and shows what members pay", async () => {
    mockFetch(routes());
    const onOpen = vi.fn();
    renderWithConfig(<PriceEditModal {...props({ itemMemberPricing: { rows: ITEM_ROWS, onOpen } })} />);
    const uses = await screen.findByRole("combobox", { name: "This ticket uses" });
    expect(uses.textContent).toContain("The event's member prices");
    const prices = await screen.findByTestId("tier-inherited-prices");
    await waitFor(() => expect(prices.textContent).toContain("VIPs €8"));
    // Its own rows are not offered while it inherits.
    expect(screen.queryByLabelText(/Offer member pricing for VIPs/)).toBeNull();
    fireEvent.click(prices);
    expect(onOpen).toHaveBeenCalled();
  });

  it("switching to Its own shows the whole-event window's flat list (board T448-EditTicketOwn) and commits OWN", async () => {
    const user = userEvent.setup();
    mockFetch(routes());
    const onDraftCommit = vi.fn();
    renderWithConfig(<PriceEditModal {...props({ onDraftCommit, itemMemberPricing: { rows: ITEM_ROWS } })} />);
    await pick(user, "Its own");
    // The flat list, not the old checkbox / mode select / priority editor.
    const list = await screen.findByTestId("tier-own-member-prices");
    expect(screen.queryByLabelText(/Offer member pricing for VIPs/)).toBeNull();
    expect(screen.queryByText("Priority")).toBeNull();
    await user.click(within(list).getByRole("switch", { name: "Member price for VIPs" }));
    expect(within(list).getByRole("button", { name: "% off" })).toHaveAttribute("aria-pressed", "true");
    expect(within(list).getByRole("button", { name: "€ off" })).toBeInTheDocument();
    fireEvent.change(within(list).getByLabelText("Discount for VIPs"), { target: { value: "15" } });
    // GA €10 at 15% off: "GA €10 → €8.50 for VIPs".
    expect(within(list).getByTestId("item-price-result").textContent).toBe("GA €10 → €8.50 for VIPs");
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(onDraftCommit).toHaveBeenCalled());
    const committed = onDraftCommit.mock.calls[0][0].tiers[0];
    expect(committed.memberPricingSource).toBe("OWN");
    expect(committed.draftMemberPricing).toEqual([{ segmentId: "seg-1", mode: "PERCENT_OFF", value: 15, priority: 0 }]);
  });

  it("Its own: € off reads as an amount, and above the ticket's price shows the error and blocks Save", async () => {
    const user = userEvent.setup();
    mockFetch(routes());
    const onDraftCommit = vi.fn();
    renderWithConfig(<PriceEditModal {...props({ onDraftCommit, itemMemberPricing: { rows: ITEM_ROWS } })} />);
    await pick(user, "Its own");
    const list = await screen.findByTestId("tier-own-member-prices");
    await user.click(within(list).getByRole("switch", { name: "Member price for VIPs" }));
    await user.click(within(list).getByRole("button", { name: "€ off" }));
    fireEvent.change(within(list).getByLabelText("Discount for VIPs"), { target: { value: "4" } });
    expect(within(list).getByTestId("item-price-result").textContent).toBe("GA €10 → €6 for VIPs");
    fireEvent.change(within(list).getByLabelText("Discount for VIPs"), { target: { value: "12" } });
    expect(within(list).getByRole("alert").textContent).toBe("GA is €10, so the discount can go up to €10.");
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await new Promise((r) => setTimeout(r, 30));
    expect(onDraftCommit).not.toHaveBeenCalled();
  });

  it("Its own: the muted Free / Paid membership line comes from the segments route's isFree", async () => {
    const user = userEvent.setup();
    mockFetch([
      {
        method: "GET",
        url: /\/api\/communities\/c-1\/member-pricing\/segments\?scope=community$/,
        body: [{ id: "seg-1", name: "VIPs", isFree: false }, { id: "seg-2", name: "Friends", isFree: true }],
      },
    ]);
    renderWithConfig(<PriceEditModal {...props({ itemMemberPricing: { rows: ITEM_ROWS } })} />);
    await pick(user, "Its own");
    const list = await screen.findByTestId("tier-own-member-prices");
    expect(within(within(list).getByTestId("item-price-row-seg-1")).getByText("Paid membership")).toBeInTheDocument();
    expect(within(within(list).getByTestId("item-price-row-seg-2")).getByText("No-fee membership")).toBeInTheDocument();
  });

  it("an inherited amount off at or above the ticket's price warns on its member section", async () => {
    mockFetch(routes());
    renderWithConfig(<PriceEditModal {...props({ itemMemberPricing: { rows: [{ segmentId: "seg-1", mode: "FLAT_OFF" as const, value: 1000 }] } })} />);
    const warning = await screen.findByTestId("tier-flat-off-free");
    expect(warning.textContent).toBe("VIPs would pay nothing for this ticket. Lower the amount off or give this ticket its own member prices.");
  });

  it("an inherited amount off EQUAL to the price is only a warning: Save still commits", async () => {
    const user = userEvent.setup();
    mockFetch(routes());
    const onDraftCommit = vi.fn();
    renderWithConfig(<PriceEditModal {...props({ onDraftCommit, itemMemberPricing: { rows: [{ segmentId: "seg-1", mode: "FLAT_OFF" as const, value: 1000 }] } })} />);
    await screen.findByTestId("tier-flat-off-free");
    expect(screen.queryByTestId("tier-flat-off-over")).toBeNull();
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(onDraftCommit).toHaveBeenCalled());
  });

  it("an inherited amount off LARGER than the price is an error naming the ticket, and blocks Save", async () => {
    const user = userEvent.setup();
    mockFetch(routes());
    const onDraftCommit = vi.fn();
    renderWithConfig(<PriceEditModal {...props({ onDraftCommit, itemMemberPricing: { rows: [{ segmentId: "seg-1", mode: "FLAT_OFF" as const, value: 1200 }] } })} />);
    const error = await screen.findByTestId("tier-flat-off-over");
    const MSG = "VIPs gets €12 off, more than GA costs (€10). Lower the amount off or give this ticket its own member prices.";
    expect(error.textContent).toBe(MSG);
    expect(error.getAttribute("role")).toBe("alert");
    expect(screen.queryByTestId("tier-flat-off-free")).toBeNull();
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await new Promise((r) => setTimeout(r, 30));
    expect(onDraftCommit).not.toHaveBeenCalled();
  });

  it("a ticket on its own prices is not held back by the event's amount off", async () => {
    const user = userEvent.setup();
    mockFetch(routes());
    const onDraftCommit = vi.fn();
    renderWithConfig(<PriceEditModal {...props({
      onDraftCommit,
      itemMemberPricing: { rows: [{ segmentId: "seg-1", mode: "FLAT_OFF" as const, value: 1200 }] },
      initialDraftTiers: [{ ...blankTier(), localId: "l-ga", name: "GA", price: "10", memberPricingSource: "OWN" }],
    })} />);
    await screen.findByTestId("tier-own-member-prices");
    expect(screen.queryByTestId("tier-flat-off-over")).toBeNull();
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(onDraftCommit).toHaveBeenCalled());
  });

  it("no warning while the amount off is below the ticket's price", async () => {
    mockFetch(routes());
    renderWithConfig(<PriceEditModal {...props({ itemMemberPricing: { rows: [{ segmentId: "seg-1", mode: "FLAT_OFF" as const, value: 999 }] } })} />);
    await screen.findByTestId("tier-inherited-prices");
    expect(screen.queryByTestId("tier-flat-off-free")).toBeNull();
  });

  it("without the event's prices from the host the ticket's own editor shows as before", async () => {
    mockFetch(routes());
    renderWithConfig(<PriceEditModal {...props()} />);
    expect(await screen.findByLabelText(/Offer member pricing for VIPs/)).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "This ticket uses" })).toBeNull();
  });

  it("a free ticket has no member prices section", async () => {
    mockFetch(routes());
    renderWithConfig(<PriceEditModal {...props({
      itemMemberPricing: { rows: ITEM_ROWS },
      initialDraftTiers: [{ ...blankTier(), localId: "l-ga", name: "GA", price: "0" }],
    })} />);
    await screen.findByRole("button", { name: /^save$/i });
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByRole("combobox", { name: "This ticket uses" })).toBeNull();
  });
});

describe("manage page (saved tickets)", () => {
  const event = { id: "evt-1", name: "Test Event", communityId: "c" };
  const tier = (source: "ITEM" | "OWN") => ({
    id: "tier-1",
    name: "GA",
    description: null,
    capacity: null,
    salesCount: 0,
    priceMode: "fixed",
    pwywMinAmount: null,
    memberPricingSource: source,
    products: { id: "prod-1", price: 1000, currency: "EUR" },
  });
  const props = (overrides: any = {}) => ({
    event,
    communityTag: "c-1",
    onClose: vi.fn(),
    onSaved: vi.fn(),
    showToast: vi.fn(),
    showMemberPricing: true,
    openTierLocalId: "tier-1",
    itemMemberPricing: { rows: ITEM_ROWS },
    ...overrides,
  });
  const routes = (source: "ITEM" | "OWN", sentForReview = false) => [
    { method: "GET", url: /\/api\/communities\/c-1\/events\/evt-1\/tiers$/, body: [tier(source)] },
    { method: "GET", url: /\/api\/communities\/c-1\/tiers\/tier-1\/form$/, status: 404, body: {} },
    { method: "GET", url: /\/api\/communities\/c-1\/stripe\/connected$/, body: { connected: true, chargesEnabled: true } },
    { method: "GET", url: /\/api\/communities\/c-1\/member-pricing\/segments(\?scope=community)?$/, body: segments },
    { method: "GET", url: /\/api\/communities\/c-1\/tiers\/tier-1\/member-pricing$/, body: [] },
    { method: "PUT", url: /\/events\/evt-1\/tiers\/tier-1$/, body: tier(source) },
    { method: "POST", url: /\/tiers\/tier-1\/member-pricing$/, body: { id: "ov-1" } },
    { method: "PUT", url: /\/tiers\/tier-1\/member-pricing-source$/, body: { memberPricingSource: "OWN", sentForReview } },
  ];
  const calls = (fn: any, re: RegExp, method: string) =>
    fn.mock.calls.filter(([url, init]: any) => re.test(String(url)) && (init?.method || "GET") === method);

  it("ITEM → Its own: writes the own row, then PUTs { source: OWN }", async () => {
    const user = userEvent.setup();
    const fetchFn = mockFetch(routes("ITEM"));
    renderWithConfig(<PriceEditModal {...props()} />);
    await pick(user, "Its own");
    const list = await screen.findByTestId("tier-own-member-prices");
    await user.click(within(list).getByRole("switch", { name: "Member price for VIPs" }));
    fireEvent.change(within(list).getByLabelText("Discount for VIPs"), { target: { value: "15" } });
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(calls(fetchFn, /\/tiers\/tier-1\/member-pricing-source$/, "PUT")).toHaveLength(1));
    const put = calls(fetchFn, /\/tiers\/tier-1\/member-pricing-source$/, "PUT")[0];
    expect(JSON.parse(put[1].body)).toEqual({ source: "OWN" });
    const posts = calls(fetchFn, /\/tiers\/tier-1\/member-pricing$/, "POST");
    expect(posts).toHaveLength(1);
    expect(JSON.parse(posts[0][1].body)).toEqual({ segmentId: "seg-1", mode: "PERCENT_OFF", value: 15, priority: 0 });
  });

  it("an older FIXED_PRICE own row reads as the amount off on this ticket and is not re-written untouched", async () => {
    const fetchFn = mockFetch([
      { method: "GET", url: /\/api\/communities\/c-1\/tiers\/tier-1\/member-pricing$/, body: [{ id: "ov-1", segmentId: "seg-1", mode: "FIXED_PRICE", value: 600, priority: 0 }] },
      ...routes("OWN"),
    ]);
    const onSaved = vi.fn();
    const user = userEvent.setup();
    renderWithConfig(<PriceEditModal {...props({ onSaved })} />);
    const list = await screen.findByTestId("tier-own-member-prices");
    await waitFor(() => expect(within(list).getByLabelText("Discount for VIPs")).toHaveValue("4"));
    expect(within(list).getByRole("button", { name: "€ off" })).toHaveAttribute("aria-pressed", "true");
    expect(within(list).getByTestId("item-price-result").textContent).toBe("GA €10 → €6 for VIPs");
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(calls(fetchFn, /\/tiers\/tier-1\/member-pricing$/, "POST")).toHaveLength(0);
  });

  it("OWN → The event's member prices: PUTs { source: ITEM } and writes no own row", async () => {
    const user = userEvent.setup();
    const fetchFn = mockFetch(routes("OWN"));
    renderWithConfig(<PriceEditModal {...props()} />);
    const uses = await screen.findByRole("combobox", { name: "This ticket uses" });
    await waitFor(() => expect(uses.textContent).toContain("Its own"));
    await pick(user, "The event's member prices");
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(calls(fetchFn, /\/tiers\/tier-1\/member-pricing-source$/, "PUT")).toHaveLength(1));
    expect(JSON.parse(calls(fetchFn, /\/tiers\/tier-1\/member-pricing-source$/, "PUT")[0][1].body)).toEqual({ source: "ITEM" });
    expect(calls(fetchFn, /\/tiers\/tier-1\/member-pricing$/, "POST")).toHaveLength(0);
  });

  it("an unchanged choice is not written", async () => {
    const user = userEvent.setup();
    const fetchFn = mockFetch(routes("ITEM"));
    const onSaved = vi.fn();
    renderWithConfig(<PriceEditModal {...props({ onSaved })} />);
    await screen.findByRole("combobox", { name: "This ticket uses" });
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(calls(fetchFn, /member-pricing-source$/, "PUT")).toHaveLength(0);
  });

  it("a seller's change that sends the listing back for review says so", async () => {
    const user = userEvent.setup();
    mockFetch(routes("OWN", true));
    const showToast = vi.fn();
    renderWithConfig(<PriceEditModal {...props({ showToast, memberPricingScope: "seller" })} />);
    const uses = await screen.findByRole("combobox", { name: "This ticket uses" });
    await waitFor(() => expect(uses.textContent).toContain("Its own"));
    await pick(user, "The event's member prices");
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith(expect.stringContaining("back with the community for review")));
  });
});
