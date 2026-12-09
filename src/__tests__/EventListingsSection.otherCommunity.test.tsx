/**
 * T-506 fair trade: a leader whose community only CARRIES the event gets the
 * other communities' live listings from GET /api/event-listings/event/:id as
 * name and icon only (`id: null`, `otherCommunity: true`). Those rows show who
 * sells it and nothing else: no commission, no status, no Hide/Remove.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderWithConfig } from "./test-utils";
import { EventListingsSection } from "../components/EventListingsSection";

const mine = {
  id: "l-sc", eventId: "e1", communityId: "c-sc", status: "ACTIVE", isSelfListing: false, isHidden: false,
  createdAt: "2026-12-01T00:00:00Z", community: { id: "c-sc", name: "Surf Club Ericeira", communityTag: "sc", iconUrl: null },
  ticketListing: { id: "t", commissionRate: 20 },
};
const other = {
  id: null, otherCommunity: true, eventId: "e1", communityId: "c-ih", status: "ACTIVE",
  community: { id: "c-ih", name: "Impact Hub Lisboa", iconUrl: "https://cdn.test/ih.png" },
};

beforeEach(() => {
  vi.restoreAllMocks();
  global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => [mine, other] }) as any;
});

describe("another community's listing, seen by a carrier", () => {
  it("shows its name and icon only, with nothing to act on", async () => {
    renderWithConfig(<EventListingsSection event={{ id: "e1", price: 20 }} onUpdate={vi.fn()} showToast={vi.fn()} />);
    const row = await screen.findByTestId("listing-row-other");
    expect(within(row).getByText("Impact Hub Lisboa")).toBeInTheDocument();
    expect(row.querySelector("img")?.getAttribute("src")).toBe("https://cdn.test/ih.png");
    expect(within(row).queryAllByRole("button")).toHaveLength(0);
    expect(row.textContent).not.toMatch(/%|commission|live/i);
  });

  it("keeps the carrier's own row whole", async () => {
    renderWithConfig(<EventListingsSection event={{ id: "e1", price: 20 }} onUpdate={vi.fn()} showToast={vi.fn()} />);
    const own = (await screen.findByText("Surf Club Ericeira")).closest("div.flex") as HTMLElement;
    expect(own.parentElement?.textContent).toMatch(/20/);
    expect(screen.getAllByRole("button", { name: /hide/i })).toHaveLength(1);
  });
});
