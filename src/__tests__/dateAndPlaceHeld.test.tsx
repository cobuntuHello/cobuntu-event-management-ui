import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithConfig } from "./test-utils";
import { EventCard } from "../page/sections/EventCard";

/**
 * T-518: a host app says the event's date and place are held elsewhere
 * (tejahouse.com, while a venue booking holds the event). Details then shows
 * both rows without their editors and the host app's note under them; the
 * rest of the card edits as before. Without the prop nothing changes.
 */

const event = {
  id: "e1", name: "Gypsy Dinner", slug: "gypsy-dinner", physicalLocation: "TEJÁ House", onlineUrl: null, bannerUrl: null,
  startDate: "2027-01-20T18:00:00Z", endDate: "2027-01-20T21:00:00Z", tags: [],
};
const props = {
  event, communityTag: "tejahouse", isPublished: true, isPast: false, isLive: false, isPaid: true, attendeeCount: 3,
  missingRequirements: [],
  onEditName: vi.fn(), onEditDateTime: vi.fn(), onEditLocation: vi.fn(), onEditPrice: vi.fn(),
  onEditSlug: vi.fn(), onEditBanner: vi.fn(), onEditTags: vi.fn(),
};

beforeEach(() => vi.clearAllMocks());

describe("EventCard with the date and place held elsewhere", () => {
  it("locks the date and place, shows the note, and still edits the name", () => {
    renderWithConfig(<EventCard {...props} dateAndPlaceHeld={<>To change the date or room, write to TEJÁ from <a href="/terms">Terms with TEJÁ</a>.</>} />);
    expect(screen.getByTestId("date-place-held").textContent).toBe("To change the date or room, write to TEJÁ from Terms with TEJÁ.");
    expect(screen.getByRole("link", { name: "Terms with TEJÁ" }).getAttribute("href")).toBe("/terms");
    fireEvent.click(screen.getByText("TEJÁ House"));
    expect(props.onEditLocation).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Gypsy Dinner"));
    expect(props.onEditName).toHaveBeenCalled();
  });

  it("changes nothing without the prop", () => {
    renderWithConfig(<EventCard {...props} />);
    expect(screen.queryByTestId("date-place-held")).toBeNull();
    fireEvent.click(screen.getByText("TEJÁ House"));
    expect(props.onEditLocation).toHaveBeenCalled();
  });
});
