/**
 * ticketsLayout (v1 host apps, TEJÁ) and hiding steps on the v1 flow.
 *
 * "presets" (the default) keeps the classic pricing step; "sections" draws v2's
 * tickets slice on it instead. Both create from the same form state, so what
 * this pins is the wizard's half: which page the form is shown, what reaches
 * the create body, the member-price check on that step, and where a draft
 * reopens when the step it was saved on is now hidden. EventForm is mocked: its
 * own half (the sections themselves) is pinned in
 * EventForm.hostAppV1Options.test.tsx.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({ fake: null as any, props: [] as any[] }));

vi.mock("../components/EventForm", async () => {
  const { useEffect } = await vi.importActual<typeof import("react")>("react");
  return {
    EventForm: (props: any) => {
      h.props.push(props);
      useEffect(() => { props.onChange?.(h.fake); }, []);
      return <div data-testid="event-form" data-page={props.page} />;
    },
  };
});

import { EventCreateWizard } from "../create-wizard/EventCreateWizard";
import type { EventCreateWizardTransport, EventCreateWizardProps } from "../create-wizard/types";

function fake(over: any = {}) {
  return {
    name: "Supper club", description: "", bannerUrl: "",
    startDate: new Date("2027-01-20T00:00:00Z"), endDate: new Date("2027-01-20T00:00:00Z"),
    startTime: "19:00", endTime: "22:00", timezone: "Europe/Lisbon",
    physicalLocation: "", onlineUrl: "", requiresApproval: false, attendeeVisibility: "PUBLIC",
    locationVisibility: "PUBLIC", listed: true,
    tiers: [{ name: "General", price: "0", capacity: null }], tags: [], categoryId: null, subCategoryId: null, ...over,
  };
}

function transport(over: Partial<EventCreateWizardTransport> = {}): EventCreateWizardTransport {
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
    ...over,
  };
}

const hrefs = {
  events: "/events", connectStripe: "/stripe", howItWorks: "/how", sellingGuide: "/guide", fullGuide: "/full",
  createAnother: "/events/new", viewEvent: (s: string) => `/events/${s}`, manageEvent: (s: string) => `/events/${s}/manage`,
  reviewListing: (s: string) => `/events/${s}/review`,
};

/** TEJÁ's shape (HostEventWizard.tsx), without its house steps. */
function props(over: Partial<EventCreateWizardProps> = {}): EventCreateWizardProps {
  return {
    community: { tag: "tejahouse", id: "c-teja", name: "TEJÁ House", memberFeeModel: "FLAT", memberRequireApproval: false },
    canCreateForCommunity: false,
    ownershipMode: "personalOnly",
    initialDrafts: [],
    transport: transport(),
    navigation: { hrefs, navigate: vi.fn(), onDone: vi.fn(), connectStripeInNewTab: true },
    hideArrangementStep: true,
    eventWideRows: true,
    portal: "inline",
    syncStepToUrl: false,
    ...over,
  } as EventCreateWizardProps;
}

const lastForm = () => h.props.at(-1);
const page = () => screen.getByTestId("event-form").getAttribute("data-page");
const buttons = () => screen.getAllByRole("button").map((b) => b.textContent ?? "");
function press(label: string) {
  const b = screen.getAllByRole("button").find((x) => x.textContent === label);
  if (!b) throw new Error(`no "${label}"; have ${JSON.stringify(buttons())}`);
  fireEvent.click(b);
}
function walk() { for (let i = 0; i < 10 && buttons().includes("Next"); i++) press("Next"); }

beforeEach(() => {
  h.fake = fake();
  h.props = [];
  try { localStorage.setItem("us-first-time-creator-seen::tejahouse::event", "1"); } catch { /* ignore */ }
});

describe("ticketsLayout on the pricing step", () => {
  it("unset: the classic step (page commerce), member prices still off for a personal-only host", async () => {
    render(<EventCreateWizard {...props()} />);
    await screen.findByTestId("event-form");
    press("Next");
    await waitFor(() => expect(page()).toBe("commerce"));
    expect(lastForm().showMemberPricing).toBe(false);
  });

  it("v2 ignores it: the form never gets the v1 pricing page", async () => {
    render(<EventCreateWizard {...props({ flow: "v2", ticketsLayout: "sections" })} />);
    await screen.findByTestId("event-form");
    expect(h.props.every((p) => p.page !== "commerce")).toBe(true);
    expect(lastForm().eventWideRows).toBeUndefined();
  });

  it('"sections": the pricing step shows the tickets slice, with member prices', async () => {
    render(<EventCreateWizard {...props({ ticketsLayout: "sections" })} />);
    await screen.findByTestId("event-form");
    expect(page()).toBe("listing");
    press("Next");
    await waitFor(() => expect(page()).toBe("tickets"));
    expect(lastForm().showMemberPricing).toBe(true);
    // The v1 options still reach the form.
    expect(lastForm().eventWideRows).toBe(true);
  });

  it('"sections": the event\'s places and its own form reach the create, even without eventWideRows', async () => {
    const tr = transport();
    h.fake = fake({ eventCapacity: "40", sharedForm: { fields: [{ id: "q1", label: "Dietary needs", type: "text" }] } });
    render(<EventCreateWizard {...props({ transport: tr, ticketsLayout: "sections", eventWideRows: undefined })} />);
    await screen.findByTestId("event-form");
    walk();
    press("Create & List");
    await waitFor(() => expect(tr.createEvent).toHaveBeenCalledTimes(1));
    expect((tr.createEvent as any).mock.calls[0][0]).toMatchObject({
      eventCapacity: 40,
      sharedForm: { fields: [{ id: "q1", label: "Dietary needs", type: "text" }] },
    });
  });

  it('"sections": an amount off larger than a ticket holds Next on the pricing step', async () => {
    h.fake = fake({ memberPricingError: "Members get more off than General costs." });
    render(<EventCreateWizard {...props({ ticketsLayout: "sections" })} />);
    await screen.findByTestId("event-form");
    press("Next");
    await waitFor(() => expect(page()).toBe("tickets"));
    press("Next");
    expect(await screen.findByText("Members get more off than General costs.")).toBeTruthy();
    expect(page()).toBe("tickets");
  });

  it("the classic layout keeps today's behaviour: no member-price check on its pricing step", async () => {
    h.fake = fake({ memberPricingError: "Members get more off than General costs." });
    render(<EventCreateWizard {...props()} />);
    await screen.findByTestId("event-form");
    press("Next");
    await waitFor(() => expect(page()).toBe("commerce"));
    press("Next");
    await waitFor(() => expect(page()).toBe("settings"));
  });
});

describe("hiding Policies on the v1 flow", () => {
  it("still submits its values, at their defaults", async () => {
    const tr = transport();
    render(<EventCreateWizard {...props({ transport: tr, hideSteps: ["settings"] })} />);
    await screen.findByTestId("event-form");
    walk();
    expect(h.props.every((p) => p.page !== "settings")).toBe(true);
    press("Create & List");
    await waitFor(() => expect(tr.createEvent).toHaveBeenCalledTimes(1));
    expect((tr.createEvent as any).mock.calls[0][0]).toMatchObject({
      requiresApproval: false,
      attendeeVisibility: "PUBLIC",
      locationVisibility: "PUBLIC",
      listed: true,
    });
  });

  it("a choice made on the tickets slice (approval) is what is sent", async () => {
    const tr = transport();
    h.fake = fake({ requiresApproval: true });
    render(<EventCreateWizard {...props({ transport: tr, hideSteps: ["settings"], ticketsLayout: "sections" })} />);
    await screen.findByTestId("event-form");
    walk();
    press("Create & List");
    await waitFor(() => expect(tr.createEvent).toHaveBeenCalledTimes(1));
    expect((tr.createEvent as any).mock.calls[0][0].requiresApproval).toBe(true);
  });
});

describe("reopening a draft saved on a step that is now hidden", () => {
  const row = (draftStep: string) => ({ id: "d-1", name: "Supper club", draftStep, communityId: null });

  it("lands on the nearest earlier step that is still shown", async () => {
    const tr = transport({ getDraft: vi.fn(async () => row("settings") as any) });
    render(<EventCreateWizard {...props({ transport: tr, draftId: "d-1", hideSteps: ["settings"] })} />);
    await waitFor(() => expect(page()).toBe("commerce"));
  });

  it("skips back over several hidden steps", async () => {
    const tr = transport({ getDraft: vi.fn(async () => row("settings") as any) });
    render(<EventCreateWizard {...props({ transport: tr, draftId: "d-1", hideSteps: ["commerce", "settings"] })} />);
    await waitFor(() => expect(page()).toBe("listing"));
  });

  it("a step that is still shown reopens as before", async () => {
    const tr = transport({ getDraft: vi.fn(async () => row("settings") as any) });
    render(<EventCreateWizard {...props({ transport: tr, draftId: "d-1" })} />);
    await waitFor(() => expect(page()).toBe("settings"));
  });
});
