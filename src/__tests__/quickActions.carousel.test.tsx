/**
 * The quick actions are one sliding row (a carousel) at every width.
 *
 * - The desktop grid used `var(--qa-n)fr`, invalid CSS: the browser dropped
 *   the grid and stacked the groups with the divider as a full-width band.
 * - When the row overflows, the edge with more behind it gets an arrow that
 *   slides the row; when every tile fits, there is no arrow.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, screen } from "@testing-library/react";
import { renderWithConfig } from "./test-utils";
import { OverviewActionCards, QUICK_ACTIONS_CSS } from "../page/sections/OverviewActionCards";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
}));

const actions = () => ({
  onShare: vi.fn(), onEdit: vi.fn(), onDuplicate: vi.fn(), onPublish: vi.fn(), onUnpublish: vi.fn(),
  onDelete: vi.fn(), onGroupChat: vi.fn(), onPrivateHire: vi.fn(), onEventAddons: vi.fn(),
});
const base = { isPublished: true, isEventPast: false, isEventLive: false, hasPaidAttendees: false, groupChatExists: false };

function sizeRail(rail: HTMLElement, { scrollWidth, clientWidth, scrollLeft }: { scrollWidth: number; clientWidth: number; scrollLeft: number }) {
  Object.defineProperty(rail, "scrollWidth", { configurable: true, value: scrollWidth });
  Object.defineProperty(rail, "clientWidth", { configurable: true, value: clientWidth });
  rail.scrollLeft = scrollLeft;
  act(() => { fireEvent.scroll(rail); });
}

beforeEach(() => {
  global.fetch = vi.fn().mockResolvedValue({ ok: false, json: async () => null }) as any;
});

describe("quick actions carousel", () => {
  it("uses no invalid var()-glued units in its CSS", () => {
    expect(QUICK_ACTIONS_CSS).not.toMatch(/var\([^)]*\)fr/);
    expect(QUICK_ACTIONS_CSS).toMatch(/\.emui-qa\{[^}]*overflow-x:auto/);
    expect(QUICK_ACTIONS_CSS).toMatch(/scroll-snap-type:x mandatory/);
  });

  // T-502: tiles that grew to fill the row read as a fixed column grid.
  it("sizes every tile to its label and never grows it", () => {
    expect(QUICK_ACTIONS_CSS).toMatch(/\.emui-qa-tile\{flex:0 0 auto;/);
    expect(QUICK_ACTIONS_CSS).toMatch(/\.emui-qa-tile\{[^}]*white-space:nowrap/);
    expect(QUICK_ACTIONS_CSS).not.toMatch(/\.emui-qa-tile\{flex:1/);
  });

  it("shows no arrow when every tile fits", () => {
    renderWithConfig(<OverviewActionCards {...base} {...actions()} />);
    const rail = screen.getByRole("navigation", { name: "Event actions" });
    sizeRail(rail, { scrollWidth: 800, clientWidth: 800, scrollLeft: 0 });
    expect(screen.queryByRole("button", { name: "More actions" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Previous actions" })).toBeNull();
  });

  it("offers the next arrow at the start, both in the middle, the previous at the end", () => {
    renderWithConfig(<OverviewActionCards {...base} {...actions()} />);
    const rail = screen.getByRole("navigation", { name: "Event actions" });
    const scrollBy = vi.fn();
    (rail as any).scrollBy = scrollBy;

    sizeRail(rail, { scrollWidth: 1100, clientWidth: 800, scrollLeft: 0 });
    expect(screen.queryByRole("button", { name: "Previous actions" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ left: 640 }));

    sizeRail(rail, { scrollWidth: 1100, clientWidth: 800, scrollLeft: 150 });
    expect(screen.getByRole("button", { name: "Previous actions" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "More actions" })).toBeInTheDocument();

    sizeRail(rail, { scrollWidth: 1100, clientWidth: 800, scrollLeft: 300 });
    expect(screen.queryByRole("button", { name: "More actions" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Previous actions" }));
    expect(scrollBy).toHaveBeenLastCalledWith(expect.objectContaining({ left: -640 }));
  });
});
