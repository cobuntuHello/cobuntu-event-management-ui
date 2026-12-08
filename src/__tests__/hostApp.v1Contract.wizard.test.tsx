/**
 * THE v1 FLOW IS A SUPPORTED FLOW: the host-app contract, wizard side.
 *
 * TEJÁ House's host form (tejahouse.com, AvishagGaya/teja-website,
 * components/HostEventWizard.tsx) runs EventCreateWizard on the v1 flow with
 * its own steps, its own copy and its own CSS, and it shapes the screens by
 * the labels and test ids the form renders (hostApp.v1Contract.form.test.tsx
 * pins those). Nothing here is a default someone may tidy away: if a change
 * makes one of these fail, it breaks a live host form. Change the host app
 * first, then this file.
 *
 * This half pins the wizard: v1 stays the default, the host's own steps run
 * after details, and the v1-only options reach the form and the create.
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
import type { EventCreateWizardTransport, EventCreateWizardProps, EventCreateWizardExtraStep } from "../create-wizard/types";

function fake(over: any = {}) {
  return {
    name: "Supper club", description: "", bannerUrl: "",
    startDate: new Date("2027-01-20T00:00:00Z"), endDate: new Date("2027-01-20T00:00:00Z"),
    startTime: "19:00", endTime: "22:00", timezone: "Europe/Lisbon",
    physicalLocation: "", onlineUrl: "", requiresApproval: false, attendeeVisibility: "PUBLIC",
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

/** A house step like TEJÁ's "About you": renders in its slot, valid once shown. */
const aboutYou: EventCreateWizardExtraStep<{ phone: string }> = {
  id: "about-you",
  label: "About you",
  initialValue: { phone: "" },
  render: () => <div data-testid="house-step">About you</div>,
  validate: () => null,
} as any;

/** TEJÁ's prop set (HostEventWizard.tsx), minus what a test cannot carry. */
function tejaProps(over: Partial<EventCreateWizardProps> = {}): EventCreateWizardProps {
  return {
    community: { tag: "tejahouse", id: "c-teja", name: "TEJÁ House", memberFeeModel: "FLAT", memberRequireApproval: false },
    canCreateForCommunity: false,
    ownershipMode: "personalOnly",
    transport: transport(),
    navigation: { hrefs, navigate: vi.fn(), onDone: vi.fn(), connectStripeInNewTab: true },
    extraSteps: [aboutYou],
    extraStepsAfter: "details",
    hideArrangementStep: true,
    eventWideRows: true,
    inlineTierPrice: true,
    presetPrices: { paid: 11, pwyw: { suggested: 10, min: 5 } },
    quickTiers: [{ name: "Early bird", price: 7 }],
    disableNextOnInvalidExtraStep: true,
    theme: { bgColor: "#F4F4F2", textColor: "#0A0A0B", brandColor: "#6E1A2B", brandContrast: "#F4F4F2", buttonRadius: "0px", cardRadius: "0px" },
    portal: "inline",
    syncStepToUrl: false,
    ...over,
  } as EventCreateWizardProps;
}

const lastForm = () => h.props.at(-1);

beforeEach(() => {
  h.fake = fake();
  h.props = [];
  try { localStorage.setItem("us-first-time-creator-seen::tejahouse::event", "1"); } catch { /* ignore */ }
});

const buttons = () => screen.getAllByRole("button").map((b) => b.textContent ?? "");
function press(label: string) {
  const b = screen.getAllByRole("button").find((x) => x.textContent === label);
  if (!b) throw new Error(`no "${label}"; have ${JSON.stringify(buttons())}`);
  fireEvent.click(b);
}
function walk() { for (let i = 0; i < 10 && buttons().includes("Next"); i++) press("Next"); }

describe("host-app contract: the wizard (v1)", () => {
  it("v1 is the default flow: the form opens on the v1 listing page, not v2's details slice", async () => {
    const { container } = render(<EventCreateWizard {...tejaProps()} />);
    await waitFor(() => expect(screen.getByTestId("event-form")).toBeTruthy());
    expect(screen.getByTestId("event-form").getAttribute("data-page")).toBe("listing");
    // the host's CSS is scoped under this class
    expect(container.querySelector(".cbt-event-wizard")).not.toBeNull();
  });

  it("passes the v1 options to the form", async () => {
    render(<EventCreateWizard {...tejaProps()} />);
    await waitFor(() => expect(lastForm()).toBeTruthy());
    expect(lastForm()).toMatchObject({
      eventWideRows: true,
      inlineTierPrice: true,
      presetPrices: { paid: 11, pwyw: { suggested: 10, min: 5 } },
      quickTiers: [{ name: "Early bird", price: 7 }],
    });
  });

  it("does not pass them on v2 (v2 draws its own tickets step)", async () => {
    render(<EventCreateWizard {...tejaProps({ flow: "v2" })} />);
    await waitFor(() => expect(lastForm()).toBeTruthy());
    expect(lastForm().eventWideRows).toBeUndefined();
    expect(lastForm().quickTiers).toBeUndefined();
  });

  it("without the options the form gets none of them", async () => {
    render(<EventCreateWizard {...tejaProps({ eventWideRows: undefined, inlineTierPrice: undefined, presetPrices: undefined, quickTiers: undefined })} />);
    await waitFor(() => expect(lastForm()).toBeTruthy());
    expect(lastForm().eventWideRows).toBe(false);
    expect(lastForm().inlineTierPrice).toBe(false);
    expect(lastForm().presetPrices).toBeUndefined();
    expect(lastForm().quickTiers).toBeUndefined();
  });

  it("the house's own step comes right after details", async () => {
    render(<EventCreateWizard {...tejaProps()} />);
    await waitFor(() => expect(screen.getByTestId("event-form")).toBeTruthy());
    const next = screen.getAllByRole("button").filter((b) => /^Next/.test(b.textContent ?? "")).pop()!;
    fireEvent.click(next);
    await waitFor(() => expect(screen.getByTestId("house-step")).toBeTruthy());
  });

  it("sends the event's places and its own form with the create when eventWideRows is on", async () => {
    const tr = transport();
    h.fake = fake({ eventCapacity: "40", sharedForm: { fields: [{ id: "q1", label: "Dietary needs", type: "text" }] } });
    render(<EventCreateWizard {...tejaProps({ transport: tr, extraSteps: [] })} />);
    await screen.findByTestId("event-form");
    walk();
    press("Create & Request Listing");
    await waitFor(() => expect(tr.createEvent).toHaveBeenCalledTimes(1));
    expect((tr.createEvent as any).mock.calls[0][0]).toMatchObject({
      eventCapacity: 40,
      sharedForm: { fields: [{ id: "q1", label: "Dietary needs", type: "text" }] },
    });
  });

  it("sends neither on v1 without eventWideRows", async () => {
    const tr = transport();
    h.fake = fake({ eventCapacity: "40", sharedForm: { fields: [{ id: "q1", label: "Dietary needs", type: "text" }] } });
    render(<EventCreateWizard {...tejaProps({ transport: tr, extraSteps: [], eventWideRows: undefined })} />);
    await screen.findByTestId("event-form");
    walk();
    press("Create & Request Listing");
    await waitFor(() => expect(tr.createEvent).toHaveBeenCalledTimes(1));
    const body = (tr.createEvent as any).mock.calls[0][0];
    expect(body.eventCapacity).toBeUndefined();
    expect(body.sharedForm).toBeUndefined();
  });
});
