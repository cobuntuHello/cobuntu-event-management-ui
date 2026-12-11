/**
 * Delete stays available on an ENDED event (2026-12-01).
 *
 * An ended event's manage page is read-only: its details and pricing are a
 * record of what attendees paid for. That lock used to take Delete with it, so
 * a past event could never be removed - not a test event, not a duplicate, not
 * a priced event nobody bought.
 *
 * Delete is now the one write an ended event still allows its owner. Its other
 * locks stay: not while the event is live, and never once it had paid sales
 * (the backend refuses with 409 EVENT_HAS_PAID_SALES; the card locks on
 * `_count.sales`). Read-only for any OTHER reason - a community that only
 * carries the event - still blocks it.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { render, screen } from "@testing-library/react";
import { ManageAccessProvider, useCanDelete } from "../lib/manageAccess";
import { OverviewActionCards } from "../page/sections/OverviewActionCards";
import { DeleteModal } from "../components/DeleteModal";
import { renderWithConfig } from "./test-utils";

function CanDelete() {
  return <span data-testid="can-delete">{String(useCanDelete())}</span>;
}
const canDeleteWith = (props: { canEdit: boolean; endedOnly?: boolean; capabilities?: string[] | null; serverCanDelete?: boolean | null }) => {
  const { getByTestId, unmount } = render(
    <ManageAccessProvider canEdit={props.canEdit} endedOnly={props.endedOnly} capabilities={props.capabilities} serverCanDelete={props.serverCanDelete}>
      <CanDelete />
    </ManageAccessProvider>,
  );
  const value = getByTestId("can-delete").textContent;
  unmount(); // several checks per test: each reads its own render
  return value;
};

describe("useCanDelete", () => {
  it("lets the OWNER delete an event that is read-only only because it ended", () => {
    expect(canDeleteWith({ canEdit: false, endedOnly: true, capabilities: ["owner", "details"] })).toBe("true");
  });

  it("still needs the owner capability on an ended event", () => {
    expect(canDeleteWith({ canEdit: false, endedOnly: true, capabilities: ["details", "guests"] })).toBe("false");
  });

  it("blocks it when read-only for another reason (a carrying community)", () => {
    expect(canDeleteWith({ canEdit: false, endedOnly: false, capabilities: ["owner"] })).toBe("false");
    expect(canDeleteWith({ canEdit: false, capabilities: ["owner"] })).toBe("false");
  });

  it("is unchanged on an editable event: the owner capability decides", () => {
    expect(canDeleteWith({ canEdit: true, capabilities: ["owner"] })).toBe("true");
    expect(canDeleteWith({ canEdit: true, capabilities: ["details"] })).toBe("false");
  });

  it("follows the old default when the backend sent no capabilities", () => {
    expect(canDeleteWith({ canEdit: false, endedOnly: true, capabilities: null })).toBe("true");
    expect(canDeleteWith({ canEdit: false, endedOnly: false, capabilities: null })).toBe("false");
  });

  it("ignores endedOnly when the page is editable anyway", () => {
    // endedOnly only ever widens a read-only page; it never narrows an editable one.
    expect(canDeleteWith({ canEdit: true, endedOnly: true, capabilities: ["owner"] })).toBe("true");
  });

  /*
   * The server's own answer (`viewerCanDelete`, Dec 2026). A community's event
   * manager is a Co-host with no 'owner' capability, yet the server lets them
   * delete the community's event, so its answer wins over the capabilities.
   */
  it("follows the server's answer when it gives one: a Co-host manager may delete", () => {
    const coHost = ["details", "guests", "publish"];
    expect(canDeleteWith({ canEdit: true, capabilities: coHost, serverCanDelete: true })).toBe("true");
    expect(canDeleteWith({ canEdit: false, endedOnly: true, capabilities: coHost, serverCanDelete: true })).toBe("true");
  });

  it("and a server 'no' closes it even with the owner capability", () => {
    expect(canDeleteWith({ canEdit: true, capabilities: ["owner"], serverCanDelete: false })).toBe("false");
  });

  it("a server 'yes' never opens a page read-only for another reason", () => {
    expect(canDeleteWith({ canEdit: false, endedOnly: false, capabilities: ["owner"], serverCanDelete: true })).toBe("false");
  });

  it("without the server's answer, the owner capability decides as before", () => {
    expect(canDeleteWith({ canEdit: true, capabilities: ["details"], serverCanDelete: null })).toBe("false");
    expect(canDeleteWith({ canEdit: true, capabilities: ["owner"], serverCanDelete: null })).toBe("true");
  });

  it("the manage page passes event.viewerCanDelete through", () => {
    const src = readFileSync(join(__dirname, "../page/EventManagePage.tsx"), "utf8");
    expect(src).toMatch(/serverCanDelete=\{typeof event\?\.viewerCanDelete === "boolean" \? event\.viewerCanDelete : null\}/);
  });
});

const actions = {
  onShare: vi.fn(), onEdit: vi.fn(), onDuplicate: vi.fn(), onPublish: vi.fn(), onUnpublish: vi.fn(),
  onDelete: vi.fn(), onGroupChat: vi.fn(), onPrivateHire: vi.fn(), onEventAddons: vi.fn(),
};
const ended = {
  isPublished: true, isEventPast: true, isEventLive: false, hasPaidAttendees: false,
  groupChatExists: false, readOnly: true, ...actions,
};
beforeEach(() => vi.clearAllMocks());

const deleteCard = () =>
  screen.getAllByRole("button").find((b) => b.textContent?.includes("Delete")) as HTMLButtonElement;

describe("the Delete card on an ended event", () => {
  it("is available when the owner may delete it", () => {
    renderWithConfig(<OverviewActionCards {...ended} deleteWhileReadOnly roleCan={{ delete: true }} />);
    expect(deleteCard().disabled).toBe(false);
    deleteCard().click();
    expect(actions.onDelete).toHaveBeenCalled();
  });

  it("stays blocked when the event had paid sales - its records are kept", () => {
    // Blocked, not dead: it looks unavailable and opens the dialog that says
    // why (DeleteModal hasPaidSales), which has no delete button at all.
    renderWithConfig(<OverviewActionCards {...ended} hasPaidAttendees deleteWhileReadOnly roleCan={{ delete: true }} />);
    expect(deleteCard().getAttribute("aria-disabled")).toBe("true");
    deleteCard().click();
    expect(actions.onDelete).toHaveBeenCalled();
  });

  it("stays locked without the owner role", () => {
    renderWithConfig(<OverviewActionCards {...ended} deleteWhileReadOnly={false} roleCan={{ delete: false }} />);
    expect(deleteCard().disabled).toBe(true);
  });

  it("read-only without deleteWhileReadOnly is locked, as before", () => {
    renderWithConfig(<OverviewActionCards {...ended} />);
    expect(deleteCard().disabled).toBe(true);
  });

  it("never opens the rest of the frozen page", () => {
    // Only Delete is let through: publishing an ended event stays locked.
    renderWithConfig(<OverviewActionCards {...ended} deleteWhileReadOnly roleCan={{ delete: true }} />);
    const publish = screen.getAllByRole("button").find((b) => /publish/i.test(b.textContent ?? "")) as HTMLButtonElement;
    expect(publish.disabled).toBe(true);
  });

  it("is still locked while the event is live", () => {
    renderWithConfig(<OverviewActionCards {...ended} isEventLive deleteWhileReadOnly roleCan={{ delete: true }} />);
    expect(deleteCard().disabled).toBe(true);
  });
});

describe("the delete confirmation for an ended event", () => {
  const event = { id: "e1", name: "Sunset Surf & Dinner", startDate: "2026-10-17T17:00:00Z", bannerUrl: null };

  it("promises no cancellation emails or refunds - neither happens for an event that is over", () => {
    renderWithConfig(
      <DeleteModal event={event} isPaid attendeeCount={3} isPast onClose={vi.fn()} onConfirm={vi.fn()} />,
    );
    expect(screen.queryByText(/registrations\./i)).not.toBeInTheDocument();
    expect(screen.queryByText(/told the event is cancelled/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/refunded/i)).not.toBeInTheDocument();
    expect(screen.getByText("The event")).toBeInTheDocument();
  });

  it("keeps the cancel-and-refund line for an upcoming event (deleting it cancels and refunds)", () => {
    renderWithConfig(<DeleteModal event={event} isPaid attendeeCount={3} onClose={vi.fn()} onConfirm={vi.fn()} />);
    expect(screen.getByText("3 registrations.")).toBeInTheDocument();
    expect(screen.getByText(/payments still held are refunded/i)).toBeInTheDocument();
  });
});

describe("the wiring", () => {
  const read = (p: string) => readFileSync(join(__dirname, "..", p), "utf8");

  it("the manage page marks read-only-because-ended, and only that", () => {
    expect(read("page/EventManagePage.tsx")).toContain("endedOnly={canEdit && hasEnded && !staff}");
  });

  it("the actions bar asks useCanDelete and lets Delete through read-only with it", () => {
    const bar = read("page/sections/EventActionsBar.tsx");
    expect(bar).toContain("const canDelete = useCanDelete();");
    expect(bar).toContain("deleteWhileReadOnly={canDelete}");
    expect(bar).toContain("isPast={!!status.isPast}");
  });
});
