import { describe, it, expect, vi } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";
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

  it("switching to Its own shows the ticket's editor and commits OWN", async () => {
    const user = userEvent.setup();
    mockFetch(routes());
    const onDraftCommit = vi.fn();
    renderWithConfig(<PriceEditModal {...props({ onDraftCommit, itemMemberPricing: { rows: ITEM_ROWS } })} />);
    await pick(user, "Its own");
    expect(await screen.findByLabelText(/Offer member pricing for VIPs/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(onDraftCommit).toHaveBeenCalled());
    expect(onDraftCommit.mock.calls[0][0].tiers[0].memberPricingSource).toBe("OWN");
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
    await user.click(await screen.findByLabelText(/Offer member pricing for VIPs/));
    const valueInput = screen.getAllByPlaceholderText(/20|10|—/).find((el) => (el as HTMLInputElement).type === "number") as HTMLInputElement;
    fireEvent.change(valueInput, { target: { value: "15" } });
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(calls(fetchFn, /\/tiers\/tier-1\/member-pricing-source$/, "PUT")).toHaveLength(1));
    const put = calls(fetchFn, /\/tiers\/tier-1\/member-pricing-source$/, "PUT")[0];
    expect(JSON.parse(put[1].body)).toEqual({ source: "OWN" });
    expect(calls(fetchFn, /\/tiers\/tier-1\/member-pricing$/, "POST")).toHaveLength(1);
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
