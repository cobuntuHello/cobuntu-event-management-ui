/**
 * The create wizard hands the host app's event image shape to the photos
 * editor (community.eventImageAspect → config.eventImageAspect), and keeps the
 * square every event image always had when the host passes none. TEJÁ House
 * passes 4:5, Instagram's portrait post; the admin and the community app pass
 * nothing and must see no change.
 *
 * EventForm is stubbed to report the shape it would give EventImagesEditor,
 * read through the real config hook (EventForm, EventImagesDialog and
 * EventImagesEditor each have their own tests for the rest).
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("../components/EventForm", async () => {
  const { useEventImageAspect } = await vi.importActual<typeof import("../config")>("../config");
  return {
    EventForm: () => <div data-testid="event-form" data-aspect={String(useEventImageAspect())} />,
  };
});

import { EventCreateWizard } from "../create-wizard/EventCreateWizard";
import type { EventCreateWizardCommunity, EventCreateWizardTransport } from "../create-wizard/types";

function transport(): EventCreateWizardTransport {
  return {
    listDrafts: vi.fn(async () => []),
    getDraft: vi.fn(async () => null),
    saveDraft: vi.fn(async () => ({ ok: true as const })),
    deleteDraft: vi.fn(async () => {}),
    myPackages: vi.fn(async () => []),
    stripeStatus: vi.fn(async () => ({ connected: true, chargesEnabled: true })),
    permissions: vi.fn(async () => ({ eventsCreate: false })),
    categories: vi.fn(async () => []),
    tiers: vi.fn(async () => []),
    searchTags: vi.fn(async () => []),
    createTag: vi.fn(async (name: string) => ({ id: "t", name })),
    createEvent: vi.fn(async () => ({ ok: true as const, event: { id: "ev-1", slug: "supper-club" } })),
    saveDonations: vi.fn(async () => {}),
  };
}

const hrefs = {
  events: "/events", connectStripe: "/stripe", howItWorks: "/how", sellingGuide: "/guide", fullGuide: "/full",
  createAnother: "/events/new", viewEvent: (s: string) => `/events/${s}`, manageEvent: (s: string) => `/events/${s}/manage`,
  reviewListing: (s: string) => `/events/${s}/review`,
};

function renderWizard(community: Partial<EventCreateWizardCommunity> = {}) {
  return render(
    <EventCreateWizard
      community={{ tag: "orbis", id: "c1", name: "Orbis", memberFeeModel: "FLAT", memberRequireApproval: true, ...community }}
      transport={transport()}
      navigation={{ hrefs, navigate: vi.fn(), onDone: vi.fn() }}
    />,
  );
}

beforeEach(() => {
  try { localStorage.setItem("us-first-time-creator-seen::orbis::event", "1"); } catch { /* ignore */ }
});

describe("EventCreateWizard: the event image shape", () => {
  it("frames square when the host app passes no shape (the admin, the community app)", async () => {
    renderWizard();
    expect((await screen.findByTestId("event-form")).getAttribute("data-aspect")).toBe("1");
  });

  it("frames to the host app's shape (TEJÁ House: 4:5 portrait)", async () => {
    renderWizard({ eventImageAspect: 4 / 5 });
    expect((await screen.findByTestId("event-form")).getAttribute("data-aspect")).toBe("0.8");
  });
});
