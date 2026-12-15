import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithConfig } from "./test-utils";
import { ManageAccessProvider } from "../lib/manageAccess";
import { PricingView } from "../page/views/PricingView";
import { useItemCurrency } from "../components/PriceEditModal/itemCurrency";

/**
 * T-519: one currency for the whole event, set on the manage page from the
 * Tickets header (beside "Add ticket type"), saved for every ticket at once
 * through PUT /events/:id/currency, and locked once a ticket has sold.
 */
vi.mock("../components/PriceEditModal/DonationsSection", () => ({ DonationsSection: () => <div />, DonationsHeading: () => null }));
// The ticket editor only reports whether it was told the currency is the event's.
vi.mock("../components/PriceEditModal", () => ({
  PriceEditModal: () => <div data-testid="tier-editor" data-item-currency={String(useItemCurrency())} />,
}));

const tier = (salesCount: number) => ({ id: "t-1", name: "Standard", salesCount, products: { price: 2200, currency: "EUR" } });
const eventWith = (salesCount: number) => ({ id: "evt-1", slug: "safe", name: "Safe", tiers: [tier(salesCount)] });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async (url: string) => {
    if (String(url).endsWith("/currency")) return new Response(JSON.stringify({ currency: "GBP", changed: true, tiers: 1 }), { status: 200 });
    return new Response("[]", { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); });

function renderView(event: any, canEdit = true) {
  const onUpdate = vi.fn();
  const showToast = vi.fn();
  renderWithConfig(
    <ManageAccessProvider canEdit={canEdit}>
      <PricingView event={event} communityTag="demo" eventId="safe" onUpdate={onUpdate} showToast={showToast} />
    </ManageAccessProvider>,
  );
  return { onUpdate, showToast };
}

describe("PricingView currency", () => {
  it("names the event's currency beside Add ticket type and in the intro", () => {
    renderView(eventWith(0));
    expect(screen.getByTestId("pricing-currency-button").textContent).toContain("Euro");
    expect(screen.getByText(/Every ticket is priced in Euro\./)).toBeTruthy();
  });

  it("saves a new currency for every ticket in one request, by the event's ID", async () => {
    const { onUpdate, showToast } = renderView(eventWith(0));
    fireEvent.click(screen.getByTestId("pricing-currency-button"));
    fireEvent.click(screen.getByTestId("currency-option-GBP"));
    fireEvent.click(screen.getByTestId("currency-save"));
    await waitFor(() => expect(onUpdate).toHaveBeenCalled());
    const call = fetchMock.mock.calls.find(([u]) => String(u).endsWith("/currency"))!;
    // The event's ID, never the slug the page was opened by.
    expect(String(call[0])).toContain("/api/communities/demo/events/evt-1/currency");
    expect((call[1] as RequestInit).method).toBe("PUT");
    expect(JSON.parse(String((call[1] as RequestInit).body))).toEqual({ currency: "GBP" });
    expect(showToast).toHaveBeenCalledWith("Currency updated");
    expect(screen.queryByTestId("currency-save")).toBeNull();
  });

  it("sends nothing when the same currency is saved", () => {
    renderView(eventWith(0));
    fireEvent.click(screen.getByTestId("pricing-currency-button"));
    fireEvent.click(screen.getByTestId("currency-save"));
    expect(fetchMock.mock.calls.some(([u]) => String(u).endsWith("/currency"))).toBe(false);
  });

  it("keeps the window open and says why when the server refuses", async () => {
    fetchMock.mockImplementation(async (url: string) => String(url).endsWith("/currency")
      ? new Response(JSON.stringify({ error: "This event has 1 sale, so its currency can no longer change.", code: "CURRENCY_LOCKED" }), { status: 409 })
      : new Response("[]", { status: 200 }));
    const { onUpdate, showToast } = renderView(eventWith(0));
    fireEvent.click(screen.getByTestId("pricing-currency-button"));
    fireEvent.click(screen.getByTestId("currency-option-GBP"));
    fireEvent.click(screen.getByTestId("currency-save"));
    await waitFor(() => expect(showToast).toHaveBeenCalled());
    expect(onUpdate).not.toHaveBeenCalled();
    expect(screen.getByTestId("currency-save")).toBeTruthy();
  });

  it("is locked once a ticket has sold, and says so", () => {
    renderView(eventWith(3));
    const button = screen.getByTestId("pricing-currency-button") as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    expect(screen.queryByTestId("currency-save")).toBeNull();
    expect(screen.getByText(/Every ticket is priced in Euro, locked after the first sale\./)).toBeTruthy();
  });

  it("locks on the manage read's soldCount too", () => {
    // /events/:id?view=manage says `soldCount` (live, Pathseekers, Dec 2026).
    renderView({ id: "evt-1", slug: "safe", name: "Safe", tiers: [{ id: "t-1", name: "Standard", soldCount: 2, products: { price: 2200, currency: "EUR" } }] });
    expect((screen.getByTestId("pricing-currency-button") as HTMLButtonElement).disabled).toBe(true);
  });

  it("is not offered to a read-only viewer, who still reads the currency", () => {
    renderView(eventWith(0), false);
    expect(screen.queryByTestId("pricing-currency-button")).toBeNull();
    expect(screen.getByText(/Every ticket is priced in Euro\./)).toBeTruthy();
  });

  it("tells the ticket editor the currency is the event's", () => {
    renderView(eventWith(0));
    fireEvent.click(screen.getAllByText("Standard")[0]!);
    expect(screen.getByTestId("tier-editor").getAttribute("data-item-currency")).toBe("true");
  });
});
