import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

/**
 * Creation wizard v2 (T-445), flow="v2".
 *
 * The rules under test are the product's, not the layout's:
 *   - the event is CREATED on the access step, with no listing for a member's
 *     own event, and the next screen says created, not live;
 *   - the listing is asked for afterwards, under a package the host picked on
 *     purpose: nothing is preselected, even when there is only one;
 *   - a community's own event is live at create and the flow ends there;
 *   - a leader's ownership step starts with nothing picked.
 */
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
    name: "Long Table Dinner", description: "", bannerUrl: "",
    startDate: new Date("2026-12-13T00:00:00Z"), endDate: new Date("2026-12-13T00:00:00Z"),
    startTime: "20:00", endTime: "23:00", timezone: "Europe/Lisbon",
    physicalLocation: "Rua da Rosa 12", onlineUrl: "", requiresApproval: false, attendeeVisibility: "PUBLIC",
    tiers: [{ name: "Dinner", price: "65", capacity: null, currency: "EUR" }], tags: [], categoryId: null, subCategoryId: null, ...over,
  };
}

function transport(over: Partial<EventCreateWizardTransport> = {}): EventCreateWizardTransport {
  return {
    listDrafts: vi.fn(async () => []),
    getDraft: vi.fn(async () => null),
    saveDraft: vi.fn(async () => ({ ok: true as const })),
    deleteDraft: vi.fn(async () => {}),
    myPackages: vi.fn(async () => [
      { id: "self", name: "Self-run", description: "Your event, your logistics.", rate: 8 },
      { id: "co", name: "Co-run", description: "We help you run it.", rate: 15 },
    ]),
    stripeStatus: vi.fn(async () => ({ connected: true, chargesEnabled: true })),
    permissions: vi.fn(async () => ({ eventsCreate: false })),
    categories: vi.fn(async () => []),
    tiers: vi.fn(async () => []),
    searchTags: vi.fn(async () => []),
    createTag: vi.fn(async (name: string) => ({ id: "t", name })),
    createEvent: vi.fn(async () => ({ ok: true as const, event: { id: "ev-1", slug: "long-table-dinner" } })),
    saveDonations: vi.fn(async () => {}),
    requestListing: vi.fn(async () => ({ ok: true as const })),
    ...over,
  };
}

const hrefs = {
  events: "/events", connectStripe: "/stripe", howItWorks: "/how", sellingGuide: "/guide", fullGuide: "/full",
  createAnother: "/events/new", viewEvent: (s: string) => `/events/${s}`, manageEvent: (s: string) => `/events/${s}/manage`,
  reviewListing: (s: string) => `/events/${s}/review`,
};

function renderWizard(over: Partial<EventCreateWizardProps> = {}) {
  const tr = (over.transport as EventCreateWizardTransport) ?? transport();
  const navigate = vi.fn();
  const onDone = vi.fn();
  const utils = render(
    <EventCreateWizard
      flow="v2"
      community={{ tag: "cobuntu", id: "c1", name: "Cobuntu", memberFeeModel: "FLAT", memberRequireApproval: true, payments: { connected: true, chargesEnabled: true } } as any}
      transport={tr}
      navigation={{ hrefs, navigate, onDone }}
      {...over}
    />,
  );
  return { ...utils, tr, navigate, onDone };
}

const button = (label: string) => screen.getAllByRole("button").find((b) => b.textContent === label);
function press(label: string) {
  const b = button(label);
  if (!b) throw new Error(`no "${label}"; have ${JSON.stringify(screen.getAllByRole("button").map((x) => x.textContent))}`);
  fireEvent.click(b);
}
const page = () => h.props[h.props.length - 1]?.page;

beforeEach(() => {
  h.fake = fake();
  h.props = [];
  try { localStorage.setItem("us-first-time-creator-seen::cobuntu::event", "1"); } catch { /* ignore */ }
});

describe("EventCreateWizard v2: a member's own event", () => {
  it("walks details, tickets, access, and creates on access with no listing", async () => {
    const { tr, onDone } = renderWizard();
    await waitFor(() => expect(page()).toBe("details"));
    press("Next");
    await waitFor(() => expect(page()).toBe("tickets"));
    press("Next");
    await waitFor(() => expect(page()).toBe("access"));
    expect(button("Next")).toBeUndefined();
    press("Create event");
    await waitFor(() => expect(tr.createEvent).toHaveBeenCalled());
    const body = (tr.createEvent as any).mock.calls[0][0];
    expect(body.requestListing).toBe(false);
    expect(body.packageId).toBeUndefined();
    await waitFor(() => expect(screen.getByText("Congratulations, it's created")).toBeTruthy());
    // The flow goes on: onDone waits until the host leaves it.
    expect(onDone).not.toHaveBeenCalled();
  });

  it("sends the event's own sign-up form with the create (T-421)", async () => {
    const form = { fields: [{ id: "diet", type: "SHORT_TEXT", label: "Dietary needs" }], stepLabels: [""] };
    h.fake = fake({ sharedForm: form });
    const { tr } = renderWizard();
    await waitFor(() => expect(page()).toBe("details"));
    press("Next"); press("Next");
    await waitFor(() => expect(page()).toBe("access"));
    press("Create event");
    await waitFor(() => expect(tr.createEvent).toHaveBeenCalled());
    expect((tr.createEvent as any).mock.calls[0][0].sharedForm).toEqual(form);
  });

  it("sends no event form when it asks nothing", async () => {
    h.fake = fake({ sharedForm: { fields: [] } });
    const { tr } = renderWizard();
    await waitFor(() => expect(page()).toBe("details"));
    press("Next"); press("Next");
    press("Create event");
    await waitFor(() => expect(tr.createEvent).toHaveBeenCalled());
    expect((tr.createEvent as any).mock.calls[0][0].sharedForm).toBeUndefined();
  });

  it("lists afterwards under a package the host picked; nothing is preselected", async () => {
    const { tr } = renderWizard();
    await waitFor(() => expect(page()).toBe("details"));
    press("Next"); press("Next");
    await waitFor(() => expect(page()).toBe("access"));
    press("Create event");
    await waitFor(() => expect(screen.getByText("Congratulations, it's created")).toBeTruthy());
    press("Continue");
    await waitFor(() => expect(screen.getAllByText("Choose").length).toBe(2));
    expect(button("Request listing")?.hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getAllByText("Choose")[1]!);
    await waitFor(() => expect(button("Request listing")?.hasAttribute("disabled")).toBe(false));
    press("Request listing");
    await waitFor(() => expect(tr.requestListing).toHaveBeenCalledWith({ eventId: "ev-1", communityTag: "cobuntu", packageId: "co" }));
    await waitFor(() => expect(screen.getAllByText("Request sent").length).toBeGreaterThan(0));
  });

  it("does not preselect even a single package", async () => {
    const tr = transport({ myPackages: vi.fn(async () => [{ id: "self", name: "Self-run", description: null, rate: 8 }]) });
    renderWizard({ transport: tr });
    await waitFor(() => expect(page()).toBe("details"));
    press("Next"); press("Next");
    press("Create event");
    await waitFor(() => expect(screen.getByText("Congratulations, it's created")).toBeTruthy());
    press("Continue");
    await waitFor(() => expect(screen.getByText("Choose")).toBeTruthy());
    expect(button("Request listing")?.hasAttribute("disabled")).toBe(true);
  });

  it("Not now leaves the flow and only then reports it done", async () => {
    const { navigate, onDone } = renderWizard();
    await waitFor(() => expect(page()).toBe("details"));
    press("Next"); press("Next");
    press("Create event");
    await waitFor(() => expect(screen.getByText("Congratulations, it's created")).toBeTruthy());
    press("Not now");
    expect(onDone).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith("/events/long-table-dinner/manage");
  });
});

describe("EventCreateWizard v2: a leader", () => {
  it("starts the ownership step with nothing picked", async () => {
    renderWizard({ canCreateForCommunity: true });
    await waitFor(() => expect(screen.getAllByText("Who is hosting this?").length).toBeGreaterThan(0));
    expect(button("Next")?.hasAttribute("disabled")).toBe(true);
  });

  it("the community's own event is live at create, with the listing asked for in the same call", async () => {
    const { tr } = renderWizard({ canCreateForCommunity: true });
    await waitFor(() => expect(screen.getAllByText("Who is hosting this?").length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText("Cobuntu")[0]!.closest("button")!);
    press("Next");
    await waitFor(() => expect(page()).toBe("details"));
    press("Next"); press("Next");
    await waitFor(() => expect(page()).toBe("access"));
    press("Create event");
    await waitFor(() => expect(tr.createEvent).toHaveBeenCalled());
    expect((tr.createEvent as any).mock.calls[0][0].requestListing).toBe(true);
    await waitFor(() => expect(screen.getByText("Congratulations, it's live")).toBeTruthy());
    expect(button("Continue")).toBeUndefined();
    expect(button("Done")).toBeTruthy();
  });

  async function createCommunityOwned(tr: ReturnType<typeof renderWizard>["tr"]) {
    await waitFor(() => expect(screen.getAllByText("Who is hosting this?").length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText("Cobuntu")[0]!.closest("button")!);
    press("Next");
    await waitFor(() => expect(page()).toBe("details"));
    press("Next"); press("Next");
    await waitFor(() => expect(page()).toBe("access"));
    press("Create event");
    await waitFor(() => expect(tr.createEvent).toHaveBeenCalled());
  }

  it("follows the SERVER: a community-owned create the server says is PENDING is not shown as live", async () => {
    const { tr } = renderWizard({
      canCreateForCommunity: true,
      transport: transport({
        createEvent: vi.fn(async () => ({
          ok: true as const,
          event: { id: "ev-1", slug: "long-table-dinner", listing: { communityId: "c1", status: "PENDING", isSelfListing: false } },
        })) as any,
      }),
    });
    await createCommunityOwned(tr);
    await waitFor(() => expect(screen.getByText("Waiting for review")).toBeTruthy());
    expect(screen.queryByText("Congratulations, it's live")).toBeNull();
    expect(button("Done")).toBeTruthy();
  });

  it("an ACTIVE listing from the server is live", async () => {
    const { tr } = renderWizard({
      canCreateForCommunity: true,
      transport: transport({
        createEvent: vi.fn(async () => ({
          ok: true as const,
          event: { id: "ev-1", slug: "long-table-dinner", listing: { communityId: "c1", status: "ACTIVE", isSelfListing: true } },
        })) as any,
      }),
    });
    await createCommunityOwned(tr);
    await waitFor(() => expect(screen.getByText("Congratulations, it's live")).toBeTruthy());
    expect(screen.queryByText("Waiting for review")).toBeNull();
  });
});

/*
 * The admin app hosts this same wizard (T-445): everything made there is the
 * community's, so it pins ownership and leaves out the one-card ownership
 * step, has no member selling guide, and sends Done back to its events list.
 */
describe("EventCreateWizard v2: a host that pins community ownership (admin)", () => {
  const admin = {
    canCreateForCommunity: true,
    ownershipMode: "communityOnly" as const,
    hideSteps: ["ownership" as const],
  };
  const adminHrefs = { ...hrefs, howItWorks: "", done: "/cobuntu/events" };

  it("opens on the event itself, with no ownership step and no How it works", async () => {
    renderWizard({ ...admin, navigation: { hrefs: adminHrefs, navigate: vi.fn() } });
    await waitFor(() => expect(page()).toBe("details"));
    expect(screen.queryByText("Who is hosting this?")).toBeNull();
    expect(screen.queryByText("How it works")).toBeNull();
    expect(button("Cancel")).toBeTruthy();
  });

  it("creates the community's event live on access, and Done goes back to the host's list", async () => {
    const navigate = vi.fn();
    const { tr } = renderWizard({ ...admin, navigation: { hrefs: adminHrefs, navigate } });
    await waitFor(() => expect(page()).toBe("details"));
    press("Next"); press("Next");
    await waitFor(() => expect(page()).toBe("access"));
    press("Create event");
    await waitFor(() => expect(tr.createEvent).toHaveBeenCalled());
    const body = (tr.createEvent as any).mock.calls[0][0];
    expect(body.communityOwnership).toBe(true);
    expect(body.requestListing).toBe(true);
    await waitFor(() => expect(screen.getByText("Congratulations, it's live")).toBeTruthy());
    press("Done");
    expect(navigate).toHaveBeenCalledWith("/cobuntu/events");
  });

  it("a draft left on the ownership step reopens on the first step this flow has", async () => {
    const tr = transport({ getDraft: vi.fn(async () => ({ id: "d1", name: "Long Table Dinner", communityId: "c1", draftStep: "ownership" })) });
    renderWizard({ ...admin, transport: tr, draftId: "d1", navigation: { hrefs: adminHrefs, navigate: vi.fn() } });
    await waitFor(() => expect(page()).toBe("details"));
    expect(screen.queryByText("Congratulations, it's live")).toBeNull();
  });

  it("keeps the step when ownership is a real choice: hiding it would pick for them", async () => {
    renderWizard({ canCreateForCommunity: true, hideSteps: ["ownership"] });
    await waitFor(() => expect(screen.getAllByText("Who is hosting this?").length).toBeGreaterThan(0));
  });

  it("without hideSteps a pinned host keeps its one-card step and How it works", async () => {
    renderWizard({ canCreateForCommunity: true, ownershipMode: "communityOnly" });
    await waitFor(() => expect(screen.getAllByText("Who is hosting this?").length).toBeGreaterThan(0));
    expect(screen.getByText("How it works")).toBeTruthy();
  });
});
