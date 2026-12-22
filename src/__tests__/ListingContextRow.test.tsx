/**
 * The "Listed on <community>" row (ListingContextRow).
 *
 * The rule is CONTEXT driven: the community the page is opened in decides
 * whether there is a row; the viewer decides which side of it they get.
 *   - A member's event listed on TEJÁ, opened inside TEJÁ: its creator gets the
 *     owner side (Pause, Withdraw), a TEJÁ leader the community side (Pause,
 *     Remove). Anyone else gets nothing.
 *   - TEJÁ's own event: no row (no separate listing to manage).
 *   - A page with no community around it turns the row off (listingRow={false}),
 *     tested at the EventManagePage level by the prop's default.
 * A leader's Remove is REVOKED and a seller's Withdraw is CANCELLED: the
 * backend's transition machine refuses the other word to each.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderWithConfig, mockFetch } from "./test-utils";
import { ListingContextRow, listingContextOf } from "../page/sections/ListingContextRow";
import { OverviewActionCards } from "../page/sections/OverviewActionCards";

const teja = { id: "c-teja", name: "TEJÁ House", communityTag: "tejahouse", iconUrl: "https://cdn.test/teja.png" };
const listing = (over: Record<string, unknown> = {}) => ({
  id: "l-teja", communityId: "c-teja", status: "ACTIVE", isHidden: false, community: teja, ...over,
});
const memberEvent = (over: Record<string, unknown> = {}) => ({
  id: "e1",
  name: "New Year's Eve",
  communityId: null,
  createdByUserId: "u-egemen",
  hosts: [{ userId: "u-egemen", role: "CREATOR", user: { id: "u-egemen", name: "Egemen" } }],
  communities: [listing()],
  ...over,
});

const leads = (...tags: string[]) => (t: string) => tags.includes(t.toLowerCase());
const avi = { viewerUserId: "u-avi", leads: leads("tejahouse") };
const egemen = { viewerUserId: "u-egemen", leads: leads() };

beforeEach(() => vi.restoreAllMocks());

describe("listingContextOf: who gets which row, where", () => {
  it("gives a TEJÁ leader the community side on a member's event listed on TEJÁ", () => {
    const c = listingContextOf(memberEvent(), "tejahouse", avi);
    expect(c).toMatchObject({ side: "community", listingId: "l-teja", paused: false, communityName: "TEJÁ House", ownerName: "Egemen" });
  });

  it("gives the member who created it the owner side", () => {
    expect(listingContextOf(memberEvent(), "tejahouse", egemen)?.side).toBe("owner");
  });

  it("shows nothing to a viewer with no role here", () => {
    expect(listingContextOf(memberEvent(), "tejahouse", { viewerUserId: "u-x", leads: leads() })).toBeNull();
    expect(listingContextOf(memberEvent(), "tejahouse", null)).toBeNull();
  });

  it("shows nothing when the page is opened in a community that does not carry it", () => {
    expect(listingContextOf(memberEvent(), "gravity", { viewerUserId: "u-avi", leads: leads("gravity") })).toBeNull();
  });

  it("shows nothing on the community's own event", () => {
    const own = memberEvent({ communityId: "c-teja", hosts: [] });
    expect(listingContextOf(own, "tejahouse", avi)).toBeNull();
  });

  it("gives the leader of ANOTHER owning community the owner side", () => {
    const gravity = { id: "c-gr", name: "Gravity", communityTag: "gravity", iconUrl: null };
    const ev = memberEvent({ communityId: "c-gr", hosts: [], communities: [listing(), { id: "l-gr", communityId: "c-gr", status: "ACTIVE", community: gravity }] });
    expect(listingContextOf(ev, "tejahouse", { viewerUserId: "u-g", leads: leads("gravity") })?.side).toBe("owner");
    expect(listingContextOf(ev, "tejahouse", avi)?.side).toBe("community");
  });

  it("never takes the owning community from the page when the payload does not name it", () => {
    // No row for the owning community: its tag is unknown. A TEJÁ leader must
    // still get the community side, never the owner's Withdraw.
    const ev = memberEvent({ communityId: "c-gr", hosts: [] });
    expect(listingContextOf(ev, "tejahouse", avi)?.side).toBe("community");
  });

  it("reads a paused listing as paused and skips closed or pending ones", () => {
    expect(listingContextOf(memberEvent({ communities: [listing({ status: "PAUSED", isHidden: true })] }), "tejahouse", avi)?.paused).toBe(true);
    for (const status of ["PENDING", "CANCELLED", "REVOKED"]) {
      expect(listingContextOf(memberEvent({ communities: [listing({ status })] }), "tejahouse", avi)).toBeNull();
    }
  });

  it("ignores another community's name-only row", () => {
    const ev = memberEvent({ communities: [{ id: null, otherCommunity: true, communityId: "c-teja", status: "ACTIVE", community: teja }] });
    expect(listingContextOf(ev, "tejahouse", avi)).toBeNull();
  });
});

function renderRow(viewer: any, event = memberEvent(), extra: Record<string, unknown> = {}) {
  const onUpdate = vi.fn();
  const showToast = vi.fn();
  const onListingClosed = vi.fn();
  const navigate = vi.fn();
  renderWithConfig(
    <ListingContextRow event={event} communityTag="tejahouse" viewer={viewer} onUpdate={onUpdate} showToast={showToast} onListingClosed={onListingClosed} {...extra} />,
    { config: { navigate, listingManageUrl: ({ listingId }) => `/events/requests/${listingId}` } },
  );
  return { onUpdate, showToast, onListingClosed, navigate };
}

const openMenu = () => fireEvent.click(screen.getByTestId("listing-row-menu"));
const actions = () => Array.from(document.querySelectorAll("[role=menuitem]")).map((b) => b.getAttribute("data-action"));

describe("the row, community side", () => {
  it("says whose event it is and lists Manage, Pause and Remove", () => {
    renderRow(avi);
    const strip = document.querySelector("[data-emui=listing-row]") as HTMLElement;
    expect(strip.querySelector("[data-cell=owner]")?.textContent).toContain("Egemen");
    expect(strip.querySelector("[data-cell=listed]")?.textContent).toMatch(/TEJÁ House.*Live, on sale/);
    expect(strip.querySelector("[data-cell=can]")?.textContent).toMatch(/TEJÁ House can.*Pause or remove the listing.*cancel and delete are Egemen’s/);
    openMenu();
    expect(actions()).toEqual(["manage", "pause", "remove"]);
    expect(screen.getByText("Remove from TEJÁ House").closest("button")?.className).toMatch(/is-danger/);
  });

  it("opens the listing page from Manage listing", () => {
    const { navigate } = renderRow(avi);
    openMenu();
    fireEvent.click(screen.getByText("Manage listing"));
    expect(navigate).toHaveBeenCalledWith("/events/requests/l-teja");
  });

  it("leaves Manage listing out when the app has no listing page", () => {
    renderWithConfig(<ListingContextRow event={memberEvent()} communityTag="tejahouse" viewer={avi} onUpdate={vi.fn()} showToast={vi.fn()} />);
    openMenu();
    expect(actions()).toEqual(["pause", "remove"]);
  });

  it("pauses through the visibility toggle after a confirm", async () => {
    const fetch = mockFetch([{ method: "PATCH", url: /\/l-teja\/visibility$/, body: {} }]);
    const { onUpdate, showToast } = renderRow(avi);
    openMenu();
    fireEvent.click(screen.getByText("Pause sales"));
    expect(screen.getByText("Pause sales on TEJÁ House?")).toBeInTheDocument();
    expect(screen.getByText(/Nobody is refunded or told/)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Pause sales" }).at(-1)!);
    await waitFor(() => expect(onUpdate).toHaveBeenCalled());
    const [, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ isHidden: true });
    expect(showToast).toHaveBeenCalledWith("Sales paused on TEJÁ House");
  });

  it("resumes a paused listing straight away", async () => {
    const fetch = mockFetch([{ method: "PATCH", url: /\/l-teja\/visibility$/, body: {} }]);
    renderRow(avi, memberEvent({ communities: [listing({ status: "PAUSED", isHidden: true })] }));
    expect(screen.getByText("Paused")).toBeInTheDocument();
    openMenu();
    expect(actions()).toEqual(["manage", "resume", "remove"]);
    fireEvent.click(screen.getByText("Resume sales"));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(JSON.parse(String((fetch.mock.calls[0] as [string, RequestInit])[1].body))).toEqual({ isHidden: false });
  });

  it("removes as REVOKED, says who keeps their tickets, then leaves the page", async () => {
    const fetch = mockFetch([
      { method: "GET", url: /\/overview$/, body: { listings: [{ listingId: "l-teja", sold: 12 }] } },
      { method: "PATCH", url: /\/l-teja\/status$/, body: {} },
    ]);
    const { onListingClosed, showToast } = renderRow(avi);
    openMenu();
    fireEvent.click(screen.getByText("Remove from TEJÁ House"));
    expect(await screen.findByText(/12 people bought tickets through TEJÁ House/)).toBeInTheDocument();
    expect(screen.getByText(/only Egemen can cancel it and refund everyone/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(onListingClosed).toHaveBeenCalled());
    const patch = fetch.mock.calls.find(([, i]: any) => i?.method === "PATCH") as [string, RequestInit];
    expect(JSON.parse(String(patch[1].body))).toEqual({ status: "REVOKED" });
    expect(showToast).toHaveBeenCalledWith("Removed from TEJÁ House");
  });

  it("shows the server's refusal and keeps the window open", async () => {
    mockFetch([
      { method: "GET", url: /\/overview$/, body: {} },
      { method: "PATCH", url: /\/l-teja\/status$/, status: 400, body: { error: "Cannot go from ACTIVE to REVOKED" } },
    ]);
    const { showToast, onListingClosed } = renderRow(avi);
    openMenu();
    fireEvent.click(screen.getByText("Remove from TEJÁ House"));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith("Cannot go from ACTIVE to REVOKED"));
    expect(onListingClosed).not.toHaveBeenCalled();
    expect(screen.getByText("Remove from TEJÁ House?")).toBeInTheDocument();
  });
});

describe("the row, owner side", () => {
  it("offers Withdraw, not Remove, and withdraws as CANCELLED", async () => {
    const fetch = mockFetch([
      { method: "GET", url: /\/overview$/, body: {} },
      { method: "PATCH", url: /\/l-teja\/status$/, body: {} },
    ]);
    renderRow(egemen);
    const strip = document.querySelector("[data-emui=listing-row]") as HTMLElement;
    expect(strip.querySelector("[data-cell=owner]")?.textContent).toContain("You");
    expect(strip.querySelector("[data-cell=can]")?.textContent).toMatch(/You can.*Pause or withdraw this listing/);
    openMenu();
    expect(actions()).toEqual(["manage", "pause", "withdraw"]);
    fireEvent.click(screen.getByText("Withdraw from TEJÁ House"));
    expect(screen.getByText(/To come back, you ask TEJÁ House again/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Withdraw" }));
    await waitFor(() => expect(fetch.mock.calls.some(([, i]: any) => i?.method === "PATCH")).toBe(true));
    const patch = fetch.mock.calls.find(([, i]: any) => i?.method === "PATCH") as [string, RequestInit];
    expect(JSON.parse(String(patch[1].body))).toEqual({ status: "CANCELLED" });
  });
});

describe("no row", () => {
  it("renders nothing for a viewer with no side", () => {
    const { container } = renderWithConfig(
      <ListingContextRow event={memberEvent()} communityTag="tejahouse" viewer={{ viewerUserId: "u-x", leads: leads() }} onUpdate={vi.fn()} showToast={vi.fn()} />,
    );
    expect(container.querySelector("[data-emui=listing-row]")).toBeNull();
  });
});

describe("OverviewActionCards: ownerActions", () => {
  const base = {
    isPublished: true, isEventPast: false, isEventLive: false, hasPaidAttendees: false, groupChatExists: false,
    onShare: vi.fn(), onEdit: vi.fn(), onDuplicate: vi.fn(), onCancel: vi.fn(), onReopen: vi.fn(), onDelete: vi.fn(),
    onGroupChat: vi.fn(), onPrivateHire: vi.fn(), onEventAddons: vi.fn(),
  };

  it("hides Cancel event and Delete (not greys them) when false", () => {
    renderWithConfig(<OverviewActionCards {...base} ownerActions={false} />);
    expect(document.querySelector("[data-action=cancel]")).toBeNull();
    expect(document.querySelector("[data-action=delete]")).toBeNull();
    expect(document.querySelector("[data-action=share]")).not.toBeNull();
  });

  it("keeps them by default", () => {
    renderWithConfig(<OverviewActionCards {...base} />);
    expect(document.querySelector("[data-action=cancel]")).not.toBeNull();
    expect(document.querySelector("[data-action=delete]")).not.toBeNull();
  });
});
