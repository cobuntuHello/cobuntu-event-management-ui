import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DeleteModal } from "../components/DeleteModal";
import { renderWithConfig } from "./test-utils";

const event = {
  id: "evt-1",
  name: "Big party",
  startDate: "2026-06-01T18:00:00Z",
  bannerUrl: null,
  communityId: "c-owner",
  communities: [
    { communityId: "c-other", status: "ACTIVE", community: { name: "Surf Club Ericeira" } },
    { communityId: "c-owner", status: "ACTIVE", community: { name: "Impact Hub Lisboa" } },
    { communityId: "c-gone", status: "PAUSED", community: { name: "Paused Place" } },
  ],
};
const baseProps = (overrides: Record<string, unknown> = {}) => ({
  event,
  isPaid: false,
  attendeeCount: 0,
  onClose: vi.fn(),
  onConfirm: vi.fn(),
  ...overrides,
});

describe("DeleteModal, no paid sales: it deletes", () => {
  it("says it is permanent", () => {
    renderWithConfig(<DeleteModal {...baseProps()} />);
    expect(screen.getByText("Delete event")).toBeInTheDocument();
    expect(screen.getByText("This is permanent and can't be undone.")).toBeInTheDocument();
  });

  it("names every community whose listing goes with it, and only active ones", () => {
    renderWithConfig(<DeleteModal {...baseProps()} />);
    expect(screen.getByText("All 2 listings.")).toBeInTheDocument();
    expect(screen.getByText("It disappears from Impact Hub Lisboa, Surf Club Ericeira.")).toBeInTheDocument();
    expect(screen.queryByText(/Paused Place/)).toBeNull();
  });

  it("Delete Event calls onConfirm", async () => {
    const user = userEvent.setup();
    const props = baseProps();
    renderWithConfig(<DeleteModal {...props} />);
    await user.click(screen.getByRole("button", { name: /delete event/i }));
    expect(props.onConfirm).toHaveBeenCalled();
  });

  it("Cancel calls onClose (not onConfirm)", async () => {
    const user = userEvent.setup();
    const props = baseProps();
    renderWithConfig(<DeleteModal {...props} />);
    await user.click(screen.getByRole("button", { name: /^cancel$/i }));
    expect(props.onClose).toHaveBeenCalled();
    expect(props.onConfirm).not.toHaveBeenCalled();
  });

  it("tells the host that registered people are told it is cancelled", () => {
    renderWithConfig(<DeleteModal {...baseProps({ attendeeCount: 3 })} />);
    expect(screen.getByText("3 registrations.")).toBeInTheDocument();
    expect(screen.getByText("They're told the event is cancelled.")).toBeInTheDocument();
  });

  it("offers cancelling the event instead when the host may cancel it", async () => {
    const user = userEvent.setup();
    const onCancelInstead = vi.fn();
    renderWithConfig(<DeleteModal {...baseProps({ onCancelInstead })} />);
    await user.click(screen.getByRole("button", { name: "Cancel the event instead" }));
    expect(onCancelInstead).toHaveBeenCalled();
  });
});

describe("DeleteModal, paid sales: it explains instead", () => {
  it("has no button that deletes", () => {
    renderWithConfig(<DeleteModal {...baseProps({ hasPaidSales: true, salesCount: 4 })} />);
    expect(screen.getByText("This event can't be deleted")).toBeInTheDocument();
    expect(screen.getByText("4 tickets have been sold")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /delete event/i })).toBeNull();
  });

  it("points to the two ways out: cancel the event, or refund then delete", async () => {
    const user = userEvent.setup();
    const onCancelInstead = vi.fn();
    renderWithConfig(<DeleteModal {...baseProps({ hasPaidSales: true, onCancelInstead })} />);
    expect(screen.getByText("Refund every buyer first")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: /cancel the event/i })[0]);
    expect(onCancelInstead).toHaveBeenCalled();
  });

  it("does not offer cancelling when the host cannot cancel", () => {
    renderWithConfig(<DeleteModal {...baseProps({ hasPaidSales: true })} />);
    expect(screen.queryByRole("button", { name: /cancel the event/i })).toBeNull();
    expect(screen.getAllByRole("button", { name: /^close$/i }).length).toBeGreaterThan(0);
  });
});
