/**
 * Price to be announced on Manage > Pricing (board PtManagePricing): the
 * Price tile beside Sign-up opens, its window, and tickets marked "Not shown
 * yet" while the price is hidden.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithConfig } from "./test-utils";
import { ManageAccessProvider } from "../lib/manageAccess";
import { PricingView } from "../page/views/PricingView";

vi.mock("../components/PriceEditModal/DonationsSection", () => ({ DonationsSection: () => <div />, DonationsHeading: () => null }));
vi.mock("../components/PriceEditModal", () => ({ PriceEditModal: () => <div /> }));

describe("Manage > Pricing", () => {
  const tier = { id: "t-1", name: "Standard", salesCount: 0, publishedAt: "2026-12-01T00:00:00.000Z", products: { price: 800, currency: "EUR" } };
  const signup = (o: object = {}) => ({ opensLater: true, opensAt: null, interestList: true, notifyList: true, openedAt: null, interest: { total: 47, thisWeek: 3 }, priceTba: true, ...o });
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    fetchMock = vi.fn(async (url: string) => String(url).endsWith("/signup")
      ? new Response(JSON.stringify({ priceTba: false }), { status: 200 })
      : new Response("[]", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  function renderView(s: object | undefined) {
    const onUpdate = vi.fn();
    const showToast = vi.fn();
    renderWithConfig(
      <ManageAccessProvider canEdit>
        <PricingView event={{ id: "evt-1", slug: "fun-14", name: "FUN #14", timezone: "Europe/Lisbon", tiers: [tier], signup: s }}
          communityTag="fuckupnightsporto" eventId="fun-14" onUpdate={onUpdate} showToast={showToast} />
      </ManageAccessProvider>,
    );
    return { onUpdate, showToast };
  }

  it("the tile says To be announced, in place of the cheapest price, and tickets say Not shown yet", () => {
    renderView(signup());
    const tile = screen.getByTestId("pricing-tile-price");
    expect(tile).toHaveTextContent("To be announced");
    expect(tile).toHaveTextContent("Shown in place of €8");
    expect(screen.getByTestId("ticket-price-hidden")).toHaveTextContent("Not shown yet");
  });

  it("shown prices read Shown, with no note on the tickets", () => {
    renderView(signup({ priceTba: false, opensLater: false }));
    expect(screen.getByTestId("pricing-tile-price")).toHaveTextContent("Shown");
    expect(screen.queryByTestId("ticket-price-hidden")).toBeNull();
  });

  it("announcing sends only the price setting, so sign-up stays as it is", async () => {
    const { onUpdate, showToast } = renderView(signup());
    fireEvent.click(screen.getByTestId("pricing-tile-price"));
    fireEvent.click(screen.getByTestId("price-choice-show"));
    fireEvent.click(screen.getByTestId("price-save"));
    await waitFor(() => expect(onUpdate).toHaveBeenCalled());
    const call = fetchMock.mock.calls.find(([u]) => String(u).endsWith("/signup"))!;
    expect(String(call[0])).toContain("/api/communities/fuckupnightsporto/events/evt-1/signup");
    expect((call[1] as RequestInit).method).toBe("PUT");
    expect(JSON.parse(String((call[1] as RequestInit).body))).toEqual({ priceTba: false });
    expect(showToast).toHaveBeenCalledWith("Prices are shown");
  });

  it("no tile on a backend without the sign-up block", () => {
    renderView(undefined);
    expect(screen.queryByTestId("pricing-tile-price")).toBeNull();
  });
});

