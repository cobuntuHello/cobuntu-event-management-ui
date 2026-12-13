/**
 * The quick actions and their dialogs, redesigned (feat/manage-page-redesign).
 *
 * - Each action has its own colour, repeated on its dialog's badge.
 * - Delete, when paid sales block it, looks unavailable but opens a dialog
 *   that explains why and offers Cancel event; it never deletes.
 * - Cancel event names the communities whose sales stop and says, truthfully,
 *   what happens to attendees. On a cancelled event the tile is Reopen (T-517).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithConfig } from "./test-utils";
import { OverviewActionCards } from "../page/sections/OverviewActionCards";
import { EventActionsBar } from "../page/sections/EventActionsBar";
import { CancelEventModal } from "../components/CancelEventModal";
import { DuplicateModal } from "../components/DuplicateModal";
import { ACTION_TONES } from "../page/sections/actionTones";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
}));

const actions = () => ({
  onShare: vi.fn(), onEdit: vi.fn(), onDuplicate: vi.fn(), onCancel: vi.fn(), onReopen: vi.fn(),
  onDelete: vi.fn(), onGroupChat: vi.fn(), onPrivateHire: vi.fn(), onEventAddons: vi.fn(),
});
const base = { isPublished: true, isEventPast: false, isEventLive: false, hasPaidAttendees: false, groupChatExists: false };
const tile = (key: string) => document.querySelector(`[data-action="${key}"]`) as HTMLButtonElement;

beforeEach(() => {
  global.fetch = vi.fn().mockResolvedValue({ ok: false, json: async () => null }) as any;
});

describe("each action has its own colour", () => {
  it("hands its tone to the tile", () => {
    renderWithConfig(<OverviewActionCards {...base} {...actions()} />);
    const expected: Record<string, string> = {
      share: ACTION_TONES.share.fg, settings: ACTION_TONES.settings.fg, chat: ACTION_TONES.chat.fg,
      duplicate: ACTION_TONES.duplicate.fg,
      cancel: ACTION_TONES.cancel.fg, delete: ACTION_TONES.delete.fg,
    };
    for (const [key, fg] of Object.entries(expected)) {
      expect(tile(key).style.getPropertyValue("--act-fg")).toBe(fg);
    }
  });

  it("uses short labels", () => {
    renderWithConfig(<OverviewActionCards {...base} {...actions()} />);
    for (const label of ["Share", "Settings", "Group chat", "Duplicate", "Cancel event", "Delete"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  // T-503: hidden for now; the props stay so hosts need not change.
  it("hides Private hire and Add-ons", () => {
    renderWithConfig(<OverviewActionCards {...base} {...actions()} />);
    expect(tile("privateHire")).toBeNull();
    expect(tile("addons")).toBeNull();
    expect(screen.queryByText("Private hire")).toBeNull();
    expect(screen.queryByText("Add-ons")).toBeNull();
  });

  it("offers no Publish, even when nothing is on sale (T-517)", () => {
    renderWithConfig(<OverviewActionCards {...base} isPublished={false} {...actions()} />);
    expect(tile("publish")).toBeNull();
    expect(screen.queryByText("Publish")).toBeNull();
    expect(tile("cancel").textContent).toBe("Cancel event");
  });

  it("a cancelled event offers Reopen, in the reopen tone", () => {
    const a = actions();
    renderWithConfig(<OverviewActionCards {...base} isCancelled {...a} />);
    expect(tile("cancel")).toBeNull();
    expect(tile("reopen").textContent).toBe("Reopen");
    expect(tile("reopen").style.getPropertyValue("--act-fg")).toBe(ACTION_TONES.reopen.fg);
    tile("reopen").click();
    expect(a.onReopen).toHaveBeenCalled();
  });

  it("Cancel event is off once the event has started; Reopen once it has ended", () => {
    const { unmount } = renderWithConfig(<OverviewActionCards {...base} isEventLive {...actions()} />);
    expect(tile("cancel").disabled).toBe(true);
    unmount();
    renderWithConfig(<OverviewActionCards {...base} isCancelled isEventPast {...actions()} />);
    expect(tile("reopen").disabled).toBe(true);
  });
});

describe("Delete blocked by paid sales", () => {
  it("looks unavailable, says why, and still opens its dialog", () => {
    const a = actions();
    renderWithConfig(<OverviewActionCards {...base} hasPaidAttendees salesCount={3} {...a} />);
    const del = tile("delete");
    expect(del.disabled).toBe(false);
    expect(del.getAttribute("aria-disabled")).toBe("true");
    expect(del.title).toBe("Can't delete: 3 tickets sold");
    expect(del).toHaveAccessibleName("Delete. Can't delete: 3 tickets sold");
    del.click();
    expect(a.onDelete).toHaveBeenCalled();
  });

  it("is plainly disabled, with nothing to explain, while the event is live", () => {
    renderWithConfig(<OverviewActionCards {...base} isEventLive hasPaidAttendees {...actions()} />);
    expect(tile("delete").disabled).toBe(true);
    expect(tile("delete").getAttribute("aria-disabled")).toBeNull();
  });
});

describe("the manage page flow", () => {
  const event = {
    id: "e1", name: "Founders Breakfast", slug: "founders-breakfast",
    startDate: "2099-12-13T09:00:00Z", endDate: "2099-12-13T11:00:00Z",
    price: 20, attendees: [{ id: "a1" }, { id: "a2" }],
    _count: { sales: 2 },
    communityId: "c-ih",
    communities: [
      { communityId: "c-ih", status: "ACTIVE", community: { name: "Impact Hub Lisboa" } },
      { communityId: "c-sc", status: "ACTIVE", community: { name: "Surf Club Ericeira" } },
    ],
  };
  const bar = () => (
    <EventActionsBar event={event} communityTag="ih" isPublished onUpdate={vi.fn()} onDelete={vi.fn()} showToast={vi.fn()} />
  );

  it("a blocked Delete explains, then hands over to Cancel event", async () => {
    const user = userEvent.setup();
    renderWithConfig(bar());
    await user.click(tile("delete"));
    const blocked = await screen.findByRole("dialog");
    expect(within(blocked).getByText("This event can't be deleted")).toBeInTheDocument();
    expect(within(blocked).getByText("2 tickets have been sold")).toBeInTheDocument();
    expect(within(blocked).queryByRole("button", { name: /delete event/i })).toBeNull();

    await user.click(within(blocked).getByRole("button", { name: "Cancel the event instead" }));
    const cancel = await screen.findByRole("dialog");
    expect(cancel.className).toContain("emui-act-cancel");
    expect(within(cancel).getByText("Surf Club Ericeira")).toBeInTheDocument();
  });
});

describe("the Cancel event dialog", () => {
  const event = {
    id: "e1", name: "Founders Breakfast", communityId: "c-ih",
    communities: [
      { communityId: "c-sc", status: "ACTIVE", community: { name: "Surf Club Ericeira" } },
      { communityId: "c-ih", status: "ACTIVE", community: { name: "Impact Hub Lisboa" } },
      { communityId: "c-np", status: "PENDING", community: { name: "Nomad House Porto" } },
    ],
  };
  const open = (over: Record<string, unknown> = {}) =>
    renderWithConfig(
      <CancelEventModal event={event} communityTag="ih" isCancelled={false} isPaid={false} attendeeCount={0}
        onClose={vi.fn()} onDone={vi.fn()} showToast={vi.fn()} {...over} />,
    );

  it("lists the active listings whose sales stop, the owner first", () => {
    open();
    expect(screen.getByText("Sales stop on all 2 listings")).toBeInTheDocument();
    const names = screen.getAllByText(/Impact Hub Lisboa|Surf Club Ericeira/).map((n) => n.textContent);
    expect(names).toEqual(["Impact Hub Lisboa", "Surf Club Ericeira"]);
    expect(screen.getByText("Owner")).toBeInTheDocument();
    expect(screen.getAllByText("Paused")).toHaveLength(2);
    expect(screen.queryByText("Nomad House Porto")).toBeNull();
  });

  it("says what happens to the people who registered: they lose their place and are refunded", () => {
    open({ attendeeCount: 151, isPaid: true });
    expect(screen.getByText("151 people lose their place")).toBeInTheDocument();
    expect(screen.getByText("Every buyer is refunded")).toBeInTheDocument();
  });

  it("tells the host to cancel on Luma too, only for an event born there", () => {
    open();
    expect(screen.queryByText("Cancel it on Luma too")).toBeNull();
  });

  it("is painted in the cancel tone", () => {
    open();
    expect(screen.getByRole("dialog").className).toContain("emui-act-cancel");
  });
});

describe("the dialogs share one chrome", () => {
  it("Duplicate opens in its own tone with the wizard's buttons", () => {
    renderWithConfig(<DuplicateModal event={{ id: "e1", name: "Founders Breakfast" }} communityTag="ih" onClose={vi.fn()} showToast={vi.fn()} />);
    const dialog = screen.getByRole("dialog");
    expect(dialog.className).toContain("emui-act-duplicate");
    expect(within(dialog).getByRole("button", { name: "Duplicate" }).className).toContain("emui-btn-p");
  });
});
