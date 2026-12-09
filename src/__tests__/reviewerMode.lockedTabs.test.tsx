/**
 * T-506: a community leader reviewing a PENDING listing request opens the real
 * manage page read-only. The people and money tabs stay private to the host.
 *
 * The backend refuses those reads for a reviewer anyway; without this the tabs
 * would open onto error states. These tests pin which tabs lock and that the
 * card gives the way back to the request.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { REVIEWER_LOCKED_VIEWS, ReviewerLockedCard } from "../page/EventManagePage";

describe("reviewer mode", () => {
  it("locks the roster, team, money, activity and referral tabs", () => {
    expect([...REVIEWER_LOCKED_VIEWS].sort()).toEqual(["activity", "attendees", "hosts", "ledger", "referrals"]);
  });

  it("leaves the event itself readable", () => {
    for (const open of ["overview", "details", "pricing", "agenda", "reviews"] as const) {
      expect(REVIEWER_LOCKED_VIEWS).not.toContain(open);
    }
  });

  it("the locked card explains and offers the way back", () => {
    const onBack = vi.fn();
    render(<ReviewerLockedCard view="attendees" onBack={onBack} />);
    expect(screen.getByTestId("reviewer-locked-card").textContent).toMatch(/private to the host/i);
    expect(screen.getByTestId("reviewer-locked-card").textContent).toMatch(/not its guest list/i);
    fireEvent.click(screen.getByRole("button", { name: /back to request/i }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("shows no button when there is nowhere to go back to", () => {
    render(<ReviewerLockedCard view="ledger" />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

// T-506: the Communities tab for a leader reviewing a PENDING request.
import { renderWithConfig } from "./test-utils";
import { CommunitiesView } from "../page/views/CommunitiesView";

describe("Communities tab in reviewer mode", () => {
  const ev = { id: "e1", slug: "the-build-room-5", communityId: null };

  it("says the event awaits a decision, offers the way back, and does not call the host's overview read", () => {
    const fetchSpy = vi.fn();
    global.fetch = fetchSpy as any;
    const onBack = vi.fn();
    renderWithConfig(
      <CommunitiesView event={ev} communityTag="pbn" onUpdate={vi.fn()} showToast={vi.fn()} reviewerMode onReviewerBack={onBack} />,
      { config: {} },
    );
    expect(screen.getByTestId("reviewer-communities-card").textContent).toMatch(/waiting for your decision/i);
    expect(screen.queryByText(/No community sells this event yet/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /back to request/i }));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
