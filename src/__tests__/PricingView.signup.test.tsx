import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithConfig } from "./test-utils";
import { ManageAccessProvider } from "../lib/manageAccess";
import { PricingView } from "../page/views/PricingView";

/**
 * Tickets soon (board TsManagePricing): a "Sign-up opens" tile beside
 * Capacity and Donations, and published tickets that read "Not on sale"
 * while the event's sign-up has not opened.
 */
vi.mock("../components/PriceEditModal/DonationsSection", () => ({ DonationsSection: () => <div />, DonationsHeading: () => null }));
vi.mock("../components/PriceEditModal", () => ({ PriceEditModal: () => <div /> }));

const tier = { id: "t-1", name: "General", salesCount: 0, publishedAt: "2026-12-01T00:00:00.000Z", products: { price: 1500, currency: "EUR" } };
const eventWith = (signup: object | undefined) => ({ id: "evt-1", slug: "fun-14", name: "FUN #14", timezone: "Europe/Lisbon", tiers: [tier], signup });
const closed = { opensLater: true, opensAt: null, interestList: true, notifyList: true, openedAt: null, interest: { total: 47, thisWeek: 12 } };

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async (url: string) => String(url).endsWith("/signup")
    ? new Response(JSON.stringify({ opensLater: false }), { status: 200 })
    : new Response("[]", { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); });

function renderView(event: any) {
  const onUpdate = vi.fn();
  const showToast = vi.fn();
  renderWithConfig(
    <ManageAccessProvider canEdit>
      <PricingView event={event} communityTag="funporto" eventId="fun-14" onUpdate={onUpdate} showToast={showToast} />
    </ManageAccessProvider>,
  );
  return { onUpdate, showToast };
}

describe("PricingView: sign-up opens later", () => {
  it("shows the tile with who is on the list, and the ticket as Not on sale", () => {
    renderView(eventWith(closed));
    const tile = screen.getByTestId("pricing-tile-signup");
    expect(tile).toHaveTextContent("Later");
    expect(tile).toHaveTextContent("47 on the interest list");
    expect(screen.getByText("Not on sale")).toBeInTheDocument();
  });

  it("an event that opened reads Now and its tickets as published", () => {
    renderView(eventWith({ ...closed, opensLater: false }));
    expect(screen.getByTestId("pricing-tile-signup")).toHaveTextContent("Now");
    expect(screen.queryByText("Not on sale")).toBeNull();
  });

  it("no tile when the event read carries no sign-up block", () => {
    renderView(eventWith(undefined));
    expect(screen.queryByTestId("pricing-tile-signup")).toBeNull();
  });

  it("switching to Now opens sign-up through PUT …/signup, by the event's ID", async () => {
    const { onUpdate, showToast } = renderView(eventWith(closed));
    fireEvent.click(screen.getByTestId("pricing-tile-signup"));
    fireEvent.click(screen.getByTestId("signup-choice-now"));
    expect(screen.getByTestId("signup-opens-save")).toHaveTextContent("Open sign-up");
    fireEvent.click(screen.getByTestId("signup-opens-save"));
    await waitFor(() => expect(onUpdate).toHaveBeenCalled());
    const call = fetchMock.mock.calls.find(([u]) => String(u).endsWith("/signup"))!;
    expect(String(call[0])).toContain("/api/communities/funporto/events/evt-1/signup");
    expect((call[1] as RequestInit).method).toBe("PUT");
    expect(JSON.parse(String((call[1] as RequestInit).body))).toEqual({ opensLater: false, opensAt: null, interestList: true });
    expect(showToast).toHaveBeenCalledWith("Sign-up is open");
  });
});
