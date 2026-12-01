/**
 * EventCreateWizard's `api` prop: a host whose API is on another origin with a
 * Bearer token (the admin app) hands the wizard its base URL and headers, so
 * the form's member-pricing reads reach that API. Without it the wizard keeps
 * the same-origin, cookie-session config the community app relies on.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("../components/EventForm", async () => {
  const { useEventManagementConfig } = await vi.importActual<typeof import("../config")>("../config");
  return {
    EventForm: () => {
      const { apiBaseUrl, authHeaders } = useEventManagementConfig();
      return <div data-testid="event-form" data-base={apiBaseUrl} data-auth={JSON.stringify(authHeaders())} />;
    },
  };
});

import { EventCreateWizard } from "../create-wizard/EventCreateWizard";
import type { EventCreateWizardTransport, EventCreateWizardProps } from "../create-wizard/types";

function transport(): EventCreateWizardTransport {
  return {
    listDrafts: vi.fn(async () => []),
    getDraft: vi.fn(async () => null),
    saveDraft: vi.fn(async () => ({ ok: true as const })),
    deleteDraft: vi.fn(async () => {}),
    myPackages: vi.fn(async () => []),
    stripeStatus: vi.fn(async () => ({ connected: true, chargesEnabled: true })),
    permissions: vi.fn(async () => ({ eventsCreate: true })),
    categories: vi.fn(async () => []),
    tiers: vi.fn(async () => []),
    searchTags: vi.fn(async () => []),
    createTag: vi.fn(async (name: string) => ({ id: "t", name })),
    createEvent: vi.fn(async () => ({ ok: true as const, event: { id: "ev-1", slug: "s" } })),
    saveDonations: vi.fn(async () => {}),
  };
}

const hrefs = {
  events: "/events", connectStripe: "/stripe", howItWorks: "/how", sellingGuide: "/guide", fullGuide: "/full",
  createAnother: "/events/new", viewEvent: (s: string) => `/events/${s}`, manageEvent: (s: string) => `/events/${s}/manage`,
  reviewListing: (s: string) => `/events/${s}/review`,
};

function renderWizard(over: Partial<EventCreateWizardProps> = {}) {
  return render(
    <EventCreateWizard
      community={{ tag: "orbis", id: "c1", name: "Orbis", memberFeeModel: null, memberRequireApproval: false }}
      transport={transport()}
      navigation={{ hrefs, navigate: vi.fn() }}
      initialDrafts={[]}
      canCreateForCommunity={false}
      {...over}
    />,
  );
}

describe("EventCreateWizard api prop", () => {
  it("keeps the same-origin config when the host passes no api", async () => {
    renderWizard();
    const form = await screen.findByTestId("event-form");
    expect(form.getAttribute("data-base")).toBe("");
    expect(form.getAttribute("data-auth")).toBe("{}");
  });

  it("hands the form the host's API base and headers", async () => {
    renderWizard({ api: { baseUrl: "https://api.example.com", authHeaders: () => ({ Authorization: "Bearer t1" }) } });
    const form = await screen.findByTestId("event-form");
    expect(form.getAttribute("data-base")).toBe("https://api.example.com");
    expect(form.getAttribute("data-auth")).toBe(JSON.stringify({ Authorization: "Bearer t1" }));
  });
});
