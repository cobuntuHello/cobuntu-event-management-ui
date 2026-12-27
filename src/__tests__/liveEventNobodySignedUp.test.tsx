import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithConfig, mockFetch } from "./test-utils";
import { OverviewActionCards } from "../page/sections/OverviewActionCards";
import { EventForm } from "../components/EventForm";
import { placesHeld } from "../page/helpers";

/*
 * Dec 2026, Pathseekers: Stella created a series of sessions and left the
 * form's pre-filled date (today) on two of them. Both went live the minute
 * they were saved and could be neither re-dated nor deleted. Three fixes,
 * pinned here: the form no longer guesses a date, and a live event nobody
 * signed up for can still be deleted (the server re-dates it as well).
 */

const actions = {
  onShare: vi.fn(), onEdit: vi.fn(), onDuplicate: vi.fn(), onCancel: vi.fn(), onReopen: vi.fn(),
  onDelete: vi.fn(), onGroupChat: vi.fn(), onPrivateHire: vi.fn(), onEventAddons: vi.fn(),
};
const live = { isPublished: true, isEventPast: false, isEventLive: true, hasPaidAttendees: false, groupChatExists: false, ...actions };

function deleteButton() {
  const takeDown = screen.getAllByRole("group")[1]!;
  return Array.from(takeDown.querySelectorAll("button")).find((b) => b.textContent === "Delete")!;
}
function cancelButton() {
  const takeDown = screen.getAllByRole("group")[1]!;
  return Array.from(takeDown.querySelectorAll("button")).find((b) => b.textContent === "Cancel event")!;
}

describe("Delete on a live event", () => {
  it("stays available when nobody signed up", () => {
    renderWithConfig(<OverviewActionCards {...live} nobodySignedUp />);
    expect(deleteButton()).not.toBeDisabled();
  });

  it("locks once somebody holds a place", () => {
    renderWithConfig(<OverviewActionCards {...live} nobodySignedUp={false} />);
    expect(deleteButton()).toBeDisabled();
  });

  it("Cancel stays refused once the event has started, signed up or not", () => {
    renderWithConfig(<OverviewActionCards {...live} nobodySignedUp />);
    expect(cancelButton()).toBeDisabled();
  });
});

describe("placesHeld counts what the server counts", () => {
  it("PENDING and APPROVED hold a place; CANCELLED and REJECTED do not", () => {
    expect(placesHeld({ attendees: [
      { status: "APPROVED" }, { status: "PENDING" }, { status: "CANCELLED" }, { status: "REJECTED" },
    ] })).toBe(2);
    expect(placesHeld({ attendees: [{ status: "CANCELLED" }] })).toBe(0);
  });

  it("without the list it falls back to every row, so the page stays as strict as before", () => {
    expect(placesHeld({ _count: { attendees: 3 } })).toBe(3);
    expect(placesHeld({})).toBe(0);
  });
});

describe("a new event starts with no date", () => {
  function lastEmit(onChange: ReturnType<typeof vi.fn>) {
    const calls = onChange.mock.calls;
    return calls.length ? calls[calls.length - 1][0] : null;
  }

  it("does not pre-fill today", () => {
    mockFetch([{ url: /\/stripe\/connected/, body: { connected: false } }]);
    const onChange = vi.fn();
    renderWithConfig(<EventForm communityTag="c-1" onChange={onChange} page="details" />);
    const data = lastEmit(onChange);
    expect(data.startDate).toBeNull();
    expect(data.endDate).toBeNull();
    expect(data.dateTba).toBe(false);
  });

  it("an undated event opened for editing stays undated", () => {
    mockFetch([{ url: /\/stripe\/connected/, body: { connected: false } }]);
    const onChange = vi.fn();
    renderWithConfig(
      <EventForm communityTag="c-1" onChange={onChange} page="details"
        initialData={{ name: "Later", dateTba: true, startDate: null, endDate: null } as any} />,
    );
    const data = lastEmit(onChange);
    expect(data.startDate).toBeNull();
    expect(data.dateTba).toBe(true);
  });
});
