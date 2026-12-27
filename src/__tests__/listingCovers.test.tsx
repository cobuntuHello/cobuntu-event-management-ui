/*
 * Every spot that shows an event's picture shows its cover: the event's own
 * picture when it has one, its made cover (management-ui-shared ListingCover)
 * when it has none. Never an empty frame or a bare gradient.
 */
import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import { EventCard } from "../page/sections/EventCard";
import { ResumeDraftStep } from "../create-wizard/ResumeDraftStep";
import { renderWithConfig } from "./test-utils";

const noop = () => {};
const cardProps = {
  communityTag: "c",
  isPublished: true,
  isPast: false,
  isLive: false,
  isPaid: false,
  attendeeCount: 0,
  missingRequirements: [],
  onEditName: noop, onEditDateTime: noop, onEditLocation: noop, onEditPrice: noop, onEditSlug: noop, onEditBanner: noop, onEditTags: noop,
};
const event = { id: "e1", name: "Supper club", slug: "supper-club", startDate: "2099-01-20T19:00:00Z", endDate: "2099-01-20T22:00:00Z" };

describe("the manage card", () => {
  it("shows the made cover when the event has no picture", () => {
    const { container } = renderWithConfig(<EventCard {...cardProps} event={event} />);
    expect(container.querySelector("[data-cover]")).not.toBeNull();
  });

  it("shows the event's own picture when it has one", () => {
    const { container } = renderWithConfig(<EventCard {...cardProps} event={{ ...event, cardImageUrl: "https://img/card.jpg" }} />);
    expect(container.querySelector('img[src="https://img/card.jpg"]')).not.toBeNull();
    expect(container.querySelector("[data-cover]")).toBeNull();
  });

  it("never prints a venue whose address is for attendees only", () => {
    const hidden = { ...event, locationVisibility: "ATTENDEES_ONLY", locations: [{ kind: "PHYSICAL", label: "The Long Room", isPrimary: true }] };
    const { container } = renderWithConfig(<EventCard {...cardProps} event={hidden} />);
    expect(container.querySelector("[data-cover]")?.textContent ?? "").not.toContain("The Long Room");
  });
});

describe("the drafts list", () => {
  it("gives every draft its made cover", () => {
    const drafts = [
      { id: "d1", kind: "event" as const, name: "Supper club", draftStep: null, updatedAt: "2026-12-27T10:00:00Z", communityId: null },
      { id: "d2", kind: "event" as const, name: null, draftStep: null, updatedAt: "2026-12-26T10:00:00Z", communityId: null },
    ];
    const { container } = render(<ResumeDraftStep drafts={drafts} onResume={vi.fn()} communityName="Pathseekers" />);
    expect(container.querySelectorAll("[data-cover]")).toHaveLength(2);
  });
});
