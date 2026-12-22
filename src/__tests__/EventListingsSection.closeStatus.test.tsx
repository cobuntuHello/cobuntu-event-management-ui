/**
 * The Communities tab's Remove sends the word the backend's listing machine
 * accepts from the person pressing it: CANCELLED from the event's side (a
 * seller withdrawing), REVOKED from a carrying community's leader. It used to
 * send CANCELLED for everyone, so a leader's Remove was refused.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderWithConfig } from "./test-utils";
import { EventListingsSection, closingStatus } from "../components/EventListingsSection";

const row = {
  id: "l-teja", eventId: "e1", communityId: "c-teja", status: "ACTIVE", isSelfListing: false, isHidden: false,
  createdAt: "2026-12-01T00:00:00Z", community: { id: "c-teja", name: "TEJÁ House", communityTag: "tejahouse", iconUrl: null },
  ticketListing: { id: "t", commissionRate: 10 },
};

describe("closingStatus", () => {
  it("a carrying leader's Remove is a revocation", () => {
    expect(closingStatus({ viewerCanEdit: false }, "remove")).toBe("REVOKED");
  });
  it("the event's side removes as a withdrawal", () => {
    expect(closingStatus({ viewerCanEdit: true }, "remove")).toBe("CANCELLED");
    expect(closingStatus({}, "remove")).toBe("CANCELLED");
  });
  it("Withdraw is always the seller's", () => {
    expect(closingStatus({ viewerCanEdit: false }, "withdraw")).toBe("CANCELLED");
  });
});

describe("Remove in the tab", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    vi.restoreAllMocks();
    fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
      ({ ok: true, json: async () => ((init?.method ?? "GET") === "GET" ? [row] : {}) }) as any);
    global.fetch = fetchMock as any;
  });

  async function removeAs(viewerCanEdit: boolean) {
    renderWithConfig(<EventListingsSection event={{ id: "e1", price: 0, viewerCanEdit }} onUpdate={vi.fn()} showToast={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
    const buttons = screen.getAllByRole("button", { name: "Remove" });
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(fetchMock.mock.calls.some(([, i]: any) => i?.method === "PATCH")).toBe(true));
    const patch = fetchMock.mock.calls.find(([, i]: any) => i?.method === "PATCH") as [string, RequestInit];
    return JSON.parse(String(patch[1].body));
  }

  it("sends REVOKED for a leader viewing a member's event read-only", async () => {
    expect(await removeAs(false)).toEqual({ status: "REVOKED" });
  });

  it("sends CANCELLED for the event's own side", async () => {
    expect(await removeAs(true)).toEqual({ status: "CANCELLED" });
  });
});
