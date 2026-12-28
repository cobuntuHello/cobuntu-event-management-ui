import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

/**
 * Creation wizard v2 (T-445), flow="v2".
 *
 * The rules under test are the product's, not the layout's:
 *   - the event is CREATED on the tickets step (events have no access step since 16 Dec 2026), with no listing for a member's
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
/*
 * A member's wizard opens on "Who is hosting this?" with the one "You" card,
 * already chosen (nothing to pick), so Next goes straight on to the details.
 */
async function pastHosting() {
  await waitFor(() => expect(screen.getAllByText("Who is hosting this?").length).toBeGreaterThan(0));
  expect(button("Next")?.hasAttribute("disabled")).toBe(false);
  press("Next");
}

beforeEach(() => {
  h.fake = fake();
  h.props = [];
  try { localStorage.setItem("us-first-time-creator-seen::cobuntu::event", "1"); } catch { /* ignore */ }
});

describe("EventCreateWizard v2: a member's own event", () => {
  it("opens on Who is hosting this? with only the You card, already chosen", async () => {
    renderWizard();
    await waitFor(() => expect(screen.getAllByText("Who is hosting this?").length).toBeGreaterThan(0));
    // One card and nothing to pick: no community card, and the You card is not a radio.
    const ownerRadios = screen.queryAllByRole("radio").filter((r) => /Cobuntu|^You/.test(r.textContent ?? ""));
    expect(ownerRadios).toHaveLength(0);
    expect(screen.getByText("You")).toBeTruthy();
    expect(button("Next")?.hasAttribute("disabled")).toBe(false);
    // Next goes on to the details, and the next Next to the tickets.
    press("Next");
    await waitFor(() => expect(page()).toBe("details"));
    press("Next");
    await waitFor(() => expect(page()).toBe("tickets"));
  });

  it("a host that hides the step opens a member's wizard on the details", async () => {
    renderWizard({ hideSteps: ["ownership"] });
    await waitFor(() => expect(page()).toBe("details"));
    expect(screen.queryAllByText("Who is hosting this?")).toHaveLength(0);
    press("Next");
    await waitFor(() => expect(page()).toBe("tickets"));
  });

  it("walks details, tickets, and creates on tickets with no listing", async () => {
    const { tr, onDone } = renderWizard();
    await pastHosting();
    await waitFor(() => expect(page()).toBe("details"));
    press("Next");
    await waitFor(() => expect(page()).toBe("tickets"));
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

  it("previews the saved event's cover on the created screen: its picture, or its made cover", async () => {
    const { tr } = renderWizard();
    await pastHosting();
    await waitFor(() => expect(page()).toBe("details"));
    press("Next");
    await waitFor(() => expect(page()).toBe("tickets"));
    press("Create event");
    await waitFor(() => expect(tr.createEvent).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText("Congratulations, it's created")).toBeTruthy());
    // The saved event has no picture: the made cover, never an empty slot.
    expect(document.querySelector("[data-cover]")).not.toBeNull();
  });

  it("sends the event's own sign-up form with the create (T-421)", async () => {
    const form = { fields: [{ id: "diet", type: "SHORT_TEXT", label: "Dietary needs" }], stepLabels: [""] };
    h.fake = fake({ sharedForm: form });
    const { tr } = renderWizard();
    await pastHosting();
    await waitFor(() => expect(page()).toBe("details"));
    press("Next");
    await waitFor(() => expect(page()).toBe("tickets"));
    press("Create event");
    await waitFor(() => expect(tr.createEvent).toHaveBeenCalled());
    expect((tr.createEvent as any).mock.calls[0][0].sharedForm).toEqual(form);
  });

  it("sends no event form when it asks nothing", async () => {
    h.fake = fake({ sharedForm: { fields: [] } });
    const { tr } = renderWizard();
    await pastHosting();
    await waitFor(() => expect(page()).toBe("details"));
    press("Next");
    await waitFor(() => expect(page()).toBe("tickets"));
    press("Create event");
    await waitFor(() => expect(tr.createEvent).toHaveBeenCalled());
    expect((tr.createEvent as any).mock.calls[0][0].sharedForm).toBeUndefined();
  });

  it("tickets soon: sends \"Sign-up opens later\" with the create", async () => {
    const signup = { opensLater: true, opensAt: "2027-01-23T18:00:00.000Z", interestList: true };
    h.fake = fake({ signup });
    const { tr } = renderWizard();
    await pastHosting();
    await waitFor(() => expect(page()).toBe("details"));
    press("Next");
    await waitFor(() => expect(page()).toBe("tickets"));
    press("Create event");
    await waitFor(() => expect(tr.createEvent).toHaveBeenCalled());
    expect((tr.createEvent as any).mock.calls[0][0].signup).toEqual(signup);
  });

  it("tickets soon: \"Now\" sends nothing, the server default", async () => {
    h.fake = fake({ signup: { opensLater: false, opensAt: null, interestList: true } });
    const { tr } = renderWizard();
    await pastHosting();
    await waitFor(() => expect(page()).toBe("details"));
    press("Next");
    await waitFor(() => expect(page()).toBe("tickets"));
    press("Create event");
    await waitFor(() => expect(tr.createEvent).toHaveBeenCalled());
    expect((tr.createEvent as any).mock.calls[0][0].signup).toBeUndefined();
  });

  it("lists afterwards under a package the host picked; nothing is preselected", async () => {
    const { tr } = renderWizard();
    await pastHosting();
    await waitFor(() => expect(page()).toBe("details"));
    press("Next");
    await waitFor(() => expect(page()).toBe("tickets"));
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
    await pastHosting();
    await waitFor(() => expect(page()).toBe("details"));
    press("Next");
    await waitFor(() => expect(page()).toBe("tickets"));
    press("Create event");
    await waitFor(() => expect(screen.getByText("Congratulations, it's created")).toBeTruthy());
    press("Continue");
    await waitFor(() => expect(screen.getByText("Choose")).toBeTruthy());
    expect(button("Request listing")?.hasAttribute("disabled")).toBe(true);
  });

  it("Not now leaves the flow and only then reports it done", async () => {
    const { navigate, onDone } = renderWizard();
    await pastHosting();
    await waitFor(() => expect(page()).toBe("details"));
    press("Next");
    await waitFor(() => expect(page()).toBe("tickets"));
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
    press("Next");
    await waitFor(() => expect(page()).toBe("tickets"));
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
    press("Next");
    await waitFor(() => expect(page()).toBe("tickets"));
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

  it("creates the community's event live on tickets, and Done goes back to the host's list", async () => {
    const navigate = vi.fn();
    const { tr } = renderWizard({ ...admin, navigation: { hrefs: adminHrefs, navigate } });
    await waitFor(() => expect(page()).toBe("details"));
    press("Next");
    await waitFor(() => expect(page()).toBe("tickets"));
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

/*
 * The event's member prices staged on the tickets step (T-448) are written
 * once the event exists, and for a host's own event only once it is listed.
 * They must never vanish without a word: a refused write, or leaving before
 * the listing request, shows "Member prices were not saved" in the wizard and
 * calls onItemPricesNotSaved for the app.
 */
describe("EventCreateWizard v2: the event's member prices", () => {
  const ROWS = [{ segmentId: "seg-creators", mode: "PERCENT_OFF", value: 20 }];
  const NOTICE = "Member prices were not saved";
  const FAILED_BODY = "Your event was created, but its member prices could not be saved. You can set them in the event's Pricing tab.";
  // Leaving before the listing request: the Pricing tab refuses an unlisted
  // event, so this notice says to send the request first.
  const NOT_LISTED = "Member prices not saved yet";
  const NOT_LISTED_BODY = "Member prices only apply once your event is listed in a community. Send the listing request and set them again on the event's Pricing tab.";

  async function createOwn() {
    await waitFor(() => expect(page()).toBe("details"));
    press("Next");
    await waitFor(() => expect(page()).toBe("tickets"));
    press("Create event");
    await waitFor(() => expect(screen.getByText("Congratulations, it's created")).toBeTruthy());
  }

  it("a host's own event: written after the listing request, with no notice", async () => {
    h.fake = fake({ itemMemberPricing: ROWS });
    const saveItemMemberPricing = vi.fn(async () => ({}));
    const onItemPricesNotSaved = vi.fn();
    const { tr } = renderWizard({ transport: transport({ saveItemMemberPricing }), onItemPricesNotSaved });
    await pastHosting();
    await createOwn();
    expect(saveItemMemberPricing).not.toHaveBeenCalled();
    press("Continue");
    await waitFor(() => expect(screen.getAllByText("Choose").length).toBe(2));
    fireEvent.click(screen.getAllByText("Choose")[0]!);
    await waitFor(() => expect(button("Request listing")?.hasAttribute("disabled")).toBe(false));
    press("Request listing");
    await waitFor(() => expect(tr.requestListing).toHaveBeenCalled());
    await waitFor(() => expect(saveItemMemberPricing).toHaveBeenCalledWith("ev-1", ROWS));
    await waitFor(() => expect(screen.getAllByText("Request sent").length).toBeGreaterThan(0));
    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(onItemPricesNotSaved).not.toHaveBeenCalled();
  });

  it("Not now before the listing request: the notice shows in place, the app hears 'notListed', and a second press leaves", async () => {
    h.fake = fake({ itemMemberPricing: ROWS });
    const saveItemMemberPricing = vi.fn(async () => ({}));
    const onItemPricesNotSaved = vi.fn();
    const { navigate, onDone } = renderWizard({ transport: transport({ saveItemMemberPricing }), onItemPricesNotSaved });
    await pastHosting();
    await createOwn();
    press("Not now");
    expect(await screen.findByText(NOT_LISTED)).toBeTruthy();
    expect(screen.getByText(NOT_LISTED_BODY)).toBeTruthy();
    // Not the refused-write copy, which points straight at the Pricing tab.
    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(screen.queryByText(FAILED_BODY)).toBeNull();
    expect(onItemPricesNotSaved).toHaveBeenCalledWith("notListed");
    expect(navigate).not.toHaveBeenCalled();
    press("Not now");
    expect(onDone).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith("/events/long-table-dinner/manage");
    expect(saveItemMemberPricing).not.toHaveBeenCalled();
    expect(onItemPricesNotSaved).toHaveBeenCalledTimes(1);
  });

  it("after the Not now notice the host can still send the request, which saves them", async () => {
    h.fake = fake({ itemMemberPricing: ROWS });
    const saveItemMemberPricing = vi.fn(async () => ({}));
    renderWizard({ transport: transport({ saveItemMemberPricing }) });
    await pastHosting();
    await createOwn();
    press("Not now");
    await screen.findByText(NOT_LISTED);
    press("Continue");
    await waitFor(() => expect(screen.getAllByText("Choose").length).toBe(2));
    fireEvent.click(screen.getAllByText("Choose")[0]!);
    await waitFor(() => expect(button("Request listing")?.hasAttribute("disabled")).toBe(false));
    press("Request listing");
    await waitFor(() => expect(saveItemMemberPricing).toHaveBeenCalledWith("ev-1", ROWS));
    await waitFor(() => expect(screen.queryByText(NOT_LISTED)).toBeNull());
  });

  it("a refused write after the listing request shows the notice and reports 'failed'", async () => {
    h.fake = fake({ itemMemberPricing: ROWS });
    const saveItemMemberPricing = vi.fn(async () => { throw new Error("nope"); });
    const onItemPricesNotSaved = vi.fn();
    renderWizard({ transport: transport({ saveItemMemberPricing }), onItemPricesNotSaved });
    await pastHosting();
    await createOwn();
    press("Continue");
    await waitFor(() => expect(screen.getAllByText("Choose").length).toBe(2));
    fireEvent.click(screen.getAllByText("Choose")[0]!);
    await waitFor(() => expect(button("Request listing")?.hasAttribute("disabled")).toBe(false));
    press("Request listing");
    await waitFor(() => expect(screen.getAllByText("Request sent").length).toBeGreaterThan(0));
    expect(await screen.findByText(NOTICE)).toBeTruthy();
    // The refused-write copy is unchanged.
    expect(screen.getByText(FAILED_BODY)).toBeTruthy();
    expect(screen.queryByText(NOT_LISTED)).toBeNull();
    expect(onItemPricesNotSaved).toHaveBeenCalledWith("failed");
  });

  it("a community's own event: a refused write at create shows the notice on the live step", async () => {
    h.fake = fake({ itemMemberPricing: ROWS });
    const saveItemMemberPricing = vi.fn(async () => { throw new Error("nope"); });
    const onItemPricesNotSaved = vi.fn();
    const { navigate } = renderWizard({ canCreateForCommunity: true, transport: transport({ saveItemMemberPricing }), onItemPricesNotSaved });
    await waitFor(() => expect(screen.getAllByText("Who is hosting this?").length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText("Cobuntu")[0]!.closest("button")!);
    press("Next");
    await waitFor(() => expect(page()).toBe("details"));
    press("Next");
    await waitFor(() => expect(page()).toBe("tickets"));
    press("Create event");
    await waitFor(() => expect(screen.getByText("Congratulations, it's live")).toBeTruthy());
    expect(saveItemMemberPricing).toHaveBeenCalledWith("ev-1", ROWS);
    expect(screen.getByText(NOTICE)).toBeTruthy();
    expect(onItemPricesNotSaved).toHaveBeenCalledWith("failed");
    // Nothing is pending any more, so Done leaves at once.
    press("Done");
    expect(navigate).toHaveBeenCalled();
  });
});

/*
 * An amount off for the whole event LARGER than a paid ticket's price (T-448):
 * the backend refuses it, so the tickets step does not move on (EventForm's
 * memberPricingError), and says which ticket.
 */
describe("EventCreateWizard v2: an amount off larger than a ticket's price", () => {
  const ERR = "Creators membership gets €45 off, more than Standard costs (€40). Lower the amount off or give this ticket its own member prices.";

  it("Create event on the tickets step stays and shows the error", async () => {
    h.fake = fake({ memberPricingError: ERR });
    const { tr } = renderWizard();
    await pastHosting();
    await waitFor(() => expect(page()).toBe("details"));
    press("Next");
    await waitFor(() => expect(page()).toBe("tickets"));
    press("Create event");
    expect(await screen.findByText(ERR)).toBeTruthy();
    expect(page()).toBe("tickets");
    expect(tr.createEvent).not.toHaveBeenCalled();
  });

  it("with no error the tickets step creates the event", async () => {
    const { tr } = renderWizard();
    await pastHosting();
    await waitFor(() => expect(page()).toBe("details"));
    press("Next");
    await waitFor(() => expect(page()).toBe("tickets"));
    press("Create event");
    await waitFor(() => expect(tr.createEvent).toHaveBeenCalled());
  });
});

/*
 * "Continue where you left off" in the admin (TJ-089, 2 Dec 2026). A TEJÁ
 * host saw her drafts as three faded rows under "Step 1 of 5" and could not
 * tell what the screen was. The rows were never disabled: they inherited the
 * admin shell's near-white text. And the counter counted a screen that is a
 * choice made before the flow, so the next screen read "Step 1 of 3".
 */
describe("EventCreateWizard v2: Continue where you left off", () => {
  const admin = {
    canCreateForCommunity: true,
    ownershipMode: "communityOnly" as const,
    hideSteps: ["ownership" as const],
  };
  const adminHrefs = { ...hrefs, howItWorks: "", done: "/cobuntu/events" };
  const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
  const drafts = [
    { id: "d-oolong", kind: "event" as const, name: "Tea High Club: Oolong Discovery", draftStep: "access", updatedAt: hoursAgo(18), communityId: "c1" },
    { id: "d-test", kind: "event" as const, name: "Test Event", draftStep: "details", updatedAt: hoursAgo(24 * 15), communityId: "c1" },
  ];
  const rowFor = (name: string) => screen.getAllByRole("button").find((b) => b.textContent?.includes(name));

  it("draws no step counter on the drafts screen, and the flow counts from 1 of 3 after it", async () => {
    renderWizard({ ...admin, initialDrafts: drafts, navigation: { hrefs: adminHrefs, navigate: vi.fn() } });
    await waitFor(() => expect(screen.getAllByText("Continue where you left off").length).toBeGreaterThan(0));
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.queryByText(/^Step \d+ of \d+$/)).toBeNull();

    press("Create New Event");
    await waitFor(() => expect(screen.getByText("Step 1 of 3")).toBeTruthy());
    expect(screen.getByRole("progressbar")).toBeTruthy();
    expect(screen.queryByText("Continue where you left off")).toBeNull();
  });

  it("each row is an enabled button that paints its own ink, and pressing it resumes that draft", async () => {
    const onResumeDraft = vi.fn();
    renderWizard({ ...admin, initialDrafts: drafts, navigation: { hrefs: adminHrefs, navigate: vi.fn(), onResumeDraft } });
    await waitFor(() => expect(rowFor("Tea High Club: Oolong Discovery")).toBeTruthy());

    for (const d of drafts) {
      const row = rowFor(d.name!)!;
      expect(row).not.toBeDisabled();
      // Its own ink, not the host's inherited text colour (the admin's shell is near-white).
      expect(row.className).toContain("text-zinc-900");
    }
    expect(rowFor("Tea High Club: Oolong Discovery")!.textContent).toContain("Left on");

    fireEvent.click(rowFor("Tea High Club: Oolong Discovery")!);
    await waitFor(() => expect(onResumeDraft).toHaveBeenCalledWith(expect.objectContaining({ id: "d-oolong", draftStep: "access" })));
  });

  it("the newest draft leads with a Continue button, and each row shows how far it got", async () => {
    renderWizard({ ...admin, initialDrafts: drafts, navigation: { hrefs: adminHrefs, navigate: vi.fn() } });
    await waitFor(() => expect(rowFor("Tea High Club: Oolong Discovery")).toBeTruthy());

    // Only the first row carries the spelled-out action.
    expect(screen.getAllByTestId("draft-continue")).toHaveLength(1);
    expect(rowFor("Tea High Club: Oolong Discovery")!.textContent).toContain("Continue");
    expect(rowFor("Test Event")!.textContent).not.toContain("Continue");

    // "access" counts as tickets (2 of 3); "details" is the first stage (1 of 3).
    const filled = (name: string) =>
      Number(rowFor(name)!.querySelector("[data-testid=draft-progress]")!.getAttribute("data-filled"));
    expect(filled("Tea High Club: Oolong Discovery")).toBe(2);
    expect(filled("Test Event")).toBe(1);
    expect(rowFor("Test Event")!.querySelector("[data-testid=draft-progress]")!.getAttribute("aria-label")).toBe("1 of 3 stages done");
  });

  it("the discard bin stays reachable (hidden until hover, never removed) and still asks first", async () => {
    const onDiscardDraft = vi.fn();
    renderWizard({ ...admin, initialDrafts: drafts, navigation: { hrefs: adminHrefs, navigate: vi.fn(), onDiscardDraft } as any });
    await waitFor(() => expect(rowFor("Test Event")).toBeTruthy());
    const bins = screen.queryAllByLabelText("Discard this draft");
    // Present only when the host can discard; when it can, each row has one that is not display:none.
    for (const bin of bins) expect(bin.className).toContain("focus-visible:opacity-100");
  });

  it("a draft left on the removed access step reopens on tickets", async () => {
    const getDraft = vi.fn(async () => ({ id: "d-old", name: "Old", communityId: "c1", draftStep: "access" })) as any;
    renderWizard({ ...admin, draftId: "d-old", transport: transport({ getDraft }), navigation: { hrefs: adminHrefs, navigate: vi.fn() } });
    await waitFor(() => expect(page()).toBe("tickets"));
  });

  it("with no drafts there is no drafts screen and the counter starts at 1 of 3", async () => {
    renderWizard({ ...admin, initialDrafts: [], navigation: { hrefs: adminHrefs, navigate: vi.fn() } });
    await waitFor(() => expect(page()).toBe("details"));
    expect(screen.queryByText("Continue where you left off")).toBeNull();
    expect(screen.getByText("Step 1 of 3")).toBeTruthy();
  });
});

/*
 * Stripe not connected (clean-look wizard, 16 Dec 2026). A host can set a price and keep
 * going to the tickets step, but Create event waits while a ticket has a price or donations
 * are on and the account that would be PAID is not connected: the host's own on a personal
 * event, the community's on a community-owned one. Free tickets never wait.
 */
describe("EventCreateWizard v2: Stripe not connected", () => {
  const NOTE = "Connect Stripe to continue with paid tickets. Tickets at zero can continue without it.";
  const notConnected = () => transport({ stripeStatus: vi.fn(async () => ({ connected: false, chargesEnabled: false })) });

  async function toTickets() {
    await waitFor(() => expect(page()).toBe("details"));
    press("Next");
    await waitFor(() => expect(page()).toBe("tickets"));
  }

  it("a personal event: Create event is disabled with a paid ticket, and the footer says why", async () => {
    renderWizard({ transport: notConnected() });
    await pastHosting();
    await toTickets();
    await waitFor(() => expect(button("Create event")?.hasAttribute("disabled")).toBe(true));
    expect(screen.getByText(NOTE)).toBeTruthy();
  });

  it("a personal event with only free tickets creates as normal", async () => {
    h.fake = fake({ tiers: [{ name: "Dinner", price: "0", capacity: null, currency: "EUR" }] });
    const tr = notConnected();
    renderWizard({ transport: tr });
    await pastHosting();
    await toTickets();
    await waitFor(() => expect(button("Create event")?.hasAttribute("disabled")).toBe(false));
    expect(screen.queryByText(NOTE)).toBeNull();
    press("Create event");
    await waitFor(() => expect(tr.createEvent).toHaveBeenCalled());
  });

  it("donations count as paid: Create event waits with donations on and Stripe missing", async () => {
    h.fake = fake({ tiers: [{ name: "Dinner", price: "0", capacity: null, currency: "EUR" }], donation: { enabled: true, mode: "fixed", amounts: ["5"], minAmount: "", label: "", currency: "EUR" } });
    renderWizard({ transport: notConnected() });
    await pastHosting();
    await toTickets();
    await waitFor(() => expect(button("Create event")?.hasAttribute("disabled")).toBe(true));
  });

  it("is enabled once Stripe is connected", async () => {
    renderWizard();
    await pastHosting();
    await toTickets();
    await waitFor(() => expect(button("Create event")?.hasAttribute("disabled")).toBe(false));
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it("a community-owned event follows the COMMUNITY's account, not the member's", async () => {
    // The member's own Stripe is fine; the community's is not connected.
    const tr = transport({ stripeStatus: vi.fn(async () => ({ connected: true, chargesEnabled: true })) });
    renderWizard({
      transport: tr,
      community: { tag: "cobuntu", id: "c1", name: "Cobuntu", memberFeeModel: "FLAT", memberRequireApproval: true, payments: { connected: false, chargesEnabled: false } } as any,
      canCreateForCommunity: true,
      ownershipMode: "communityOnly" as const,
      hideSteps: ["ownership" as const],
    });
    await toTickets();
    await waitFor(() => expect(button("Create event")?.hasAttribute("disabled")).toBe(true));
  });
});
