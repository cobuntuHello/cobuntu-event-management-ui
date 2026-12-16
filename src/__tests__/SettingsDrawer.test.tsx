/**
 * The event Settings drawer, on management-ui-shared's SettingsDrawer (T-444).
 *
 * Three groups, the same rows and words as products and courses:
 *
 *   Who can find it   Visibility, Access
 *   Privacy           Guest list, Location (moved here from the creation wizard, 16 Dec 2026)
 *   Where people go   Landing page, After checkout
 *   How you sell      Approval, Refund policy
 *
 * A community's own event keeps its tier pickers; a member's own event opens
 * the shared MemberAccessModal. Featured is gone. Refund policy is the
 * seller's on every paid event and greyed out on a free one.
 */
import { describe, it, expect, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SettingsDrawer, activeListingNames } from "../components/SettingsDrawer";
import { renderWithConfig, mockFetch } from "./test-utils";

/** A COMMUNITY-owned, PAID event. */
const communityEvent = (overrides: Record<string, unknown> = {}) => ({
    id: "evt-1",
    name: "Sessão de Boas-Vindas",
    communityId: "com-fsc",
    slug: "boas-vindas",
    viewability: "PUBLIC",
    accessibility: "PUBLIC",
    detailSource: "NATIVE",
    externalDetailUrl: null,
    featured: true,
    refundPolicy: null,
    requiresApproval: false,
    ticketProduct: { price: 1500 },
    communities: [
        { communityId: "com-fsc", status: "ACTIVE", community: { id: "com-fsc", name: "Finance Social Club" } },
    ],
    ...overrides,
});

/** A MEMBER-owned, PAID event, listed by PBN (active) and FSC (pending). */
const memberEvent = (overrides: Record<string, unknown> = {}) => ({
    id: "evt-2",
    name: "The Build Room",
    communityId: null,
    slug: "the-build-room",
    viewability: "PUBLIC",
    accessibility: "PUBLIC",
    listed: true,
    detailSource: "NATIVE",
    externalDetailUrl: null,
    refundPolicy: null,
    requiresApproval: false,
    ticketProduct: { price: 2000 },
    viewerCanConfigureAccess: true,
    viewerCanUseUpsell: false,
    communities: [
        { communityId: "com-pbn", status: "ACTIVE", community: { id: "com-pbn", name: "PBN" } },
        { communityId: "com-fsc", status: "PENDING", community: { id: "com-fsc", name: "Finance Social Club" } },
    ],
    ...overrides,
});

const props = (event: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
    event,
    communityTag: "pbn",
    isOpen: true,
    onClose: vi.fn(),
    onSaved: vi.fn(),
    showToast: vi.fn(),
    ...extra,
});

const row = (id: string) => screen.getByTestId(`settings-row-${id}`);
const group = (id: string) => screen.getByTestId(`settings-group-${id}`);

describe("a community's own event", () => {
    it("puts the six rows in the three groups, in order", () => {
        renderWithConfig(<SettingsDrawer {...props(communityEvent())} />);
        expect(within(group("find")).getByText("Who can find it")).toBeInTheDocument();
        expect(within(group("find")).getByText("Visibility")).toBeInTheDocument();
        expect(within(group("find")).getByText("Access")).toBeInTheDocument();
        expect(within(group("go")).getByText("Where people go")).toBeInTheDocument();
        expect(within(group("go")).getByText("Landing page")).toBeInTheDocument();
        expect(within(group("go")).getByText("After checkout")).toBeInTheDocument();
        expect(within(group("sell")).getByText("How you sell")).toBeInTheDocument();
        expect(within(group("sell")).getByText("Approval")).toBeInTheDocument();
        expect(within(group("sell")).getByText("Refund policy")).toBeInTheDocument();
    });

    it("says which community the access settings apply on", () => {
        renderWithConfig(<SettingsDrawer {...props(communityEvent())} />);
        expect(within(group("find")).getByText("Applies on Finance Social Club.")).toBeInTheDocument();
    });

    it("shows no Featured anywhere, even on an event still flagged featured", () => {
        renderWithConfig(<SettingsDrawer {...props(communityEvent({ featured: true }))} />);
        expect(screen.getByTestId("settings-drawer")).not.toHaveTextContent(/featured/i);
        expect(screen.getByTestId("settings-drawer").textContent).not.toContain("⭐");
    });

    it("reads the values off the event", () => {
        renderWithConfig(<SettingsDrawer {...props(communityEvent({ requiresApproval: true }))} />);
        expect(row("visibility")).toHaveTextContent("Everyone");
        expect(row("access")).toHaveTextContent("Everyone");
        expect(row("landing-page")).toHaveTextContent("Cobuntu event page");
        expect(row("after-checkout")).toHaveTextContent("Normal confirmation");
        expect(row("approval")).toHaveTextContent("You approve each one");
        expect(row("refund-policy")).toHaveTextContent("Standard refunds");
    });

    it("says Your own page and Send to a page for the external choices", () => {
        renderWithConfig(
            <SettingsDrawer
                {...props(communityEvent({
                    detailSource: "EXTERNAL",
                    externalDetailUrl: "https://x.example.com",
                    afterCheckoutMode: "EXTERNAL",
                    postCheckoutUrl: "https://x.example.com/thanks",
                    refundPolicy: { customBuyerWindowDays: 0 },
                }))}
            />,
        );
        expect(row("landing-page")).toHaveTextContent("Your own page");
        expect(row("after-checkout")).toHaveTextContent("Send to a page");
        expect(row("refund-policy")).toHaveTextContent("No self-service refunds");
    });

    it("names a membership upsell", () => {
        renderWithConfig(<SettingsDrawer {...props(communityEvent({ afterCheckoutMode: "MEMBERSHIP_UPSELL" }))} />);
        expect(row("after-checkout")).toHaveTextContent("Membership upsell");
    });

    it("summarises the tiers on Visibility: all members, or the ones granted", () => {
        const { unmount } = renderWithConfig(<SettingsDrawer {...props(communityEvent({ viewability: "MEMBERS_ONLY" }))} />);
        expect(row("visibility")).toHaveTextContent(/All members/);
        unmount();
        renderWithConfig(
            <SettingsDrawer
                {...props(communityEvent({ viewability: "MEMBERS_ONLY" }), {
                    membershipTiers: [{ id: "t1", name: "Founding" }, { id: "t2", name: "Alumni" }],
                    viewTierIds: ["t1"],
                })}
            />,
        );
        expect(row("visibility")).toHaveTextContent(/Founding/);
    });

    it("opens the tier-aware Visibility modal from its row", async () => {
        renderWithConfig(<SettingsDrawer {...props(communityEvent())} />);
        await userEvent.click(row("visibility"));
        expect(await screen.findByText("Who can see this event's detail page.")).toBeInTheDocument();
    });

    it("opens the tier-aware Access modal from its row", async () => {
        renderWithConfig(<SettingsDrawer {...props(communityEvent())} />);
        await userEvent.click(row("access"));
        expect(await screen.findByText("Who can register / RSVP for this event.")).toBeInTheDocument();
    });

    it("opens the landing page modal, with no Featured toggle in it", async () => {
        renderWithConfig(<SettingsDrawer {...props(communityEvent())} />);
        await userEvent.click(row("landing-page"));
        expect(await screen.findByText("Where people land when they open this event.")).toBeInTheDocument();
        expect(screen.queryByRole("checkbox")).toBeNull();
        expect(screen.queryByText(/featured/i)).toBeNull();
    });

    it("offers the membership upsell after checkout to a leader", async () => {
        renderWithConfig(<SettingsDrawer {...props(communityEvent({ viewerCanUseUpsell: true }))} />);
        await userEvent.click(row("after-checkout"));
        expect(await screen.findByRole("radio", { name: /membership upsell/i })).toBeInTheDocument();
    });
});

describe("a community event whose viewer cannot configure it", () => {
    const lockedEvent = () => communityEvent({ viewerCanConfigureAccess: false, viewerCanUseUpsell: false });

    it("locks Visibility, Access, Landing page and After checkout, with who can change them", () => {
        renderWithConfig(<SettingsDrawer {...props(lockedEvent())} />);
        expect(within(group("find")).getByTestId("settings-group-locked-note")).toHaveTextContent(
            "Only community leaders with event permissions can change these.",
        );
        for (const id of ["visibility", "access", "landing-page", "after-checkout"]) {
            expect(row(id), id).toHaveAttribute("data-locked", "true");
            expect(row(id).tagName, id).toBe("DIV");
        }
    });

    it("cannot open their editors", async () => {
        renderWithConfig(<SettingsDrawer {...props(lockedEvent())} />);
        await userEvent.click(row("visibility"));
        await userEvent.click(row("landing-page"));
        expect(screen.queryByText("Who can see this event's detail page.")).toBeNull();
        expect(screen.queryByText("Where people land when they open this event.")).toBeNull();
    });

    it("sees After checkout locked even when the consumer asked to hide it", () => {
        renderWithConfig(<SettingsDrawer {...props(communityEvent({ viewerCanConfigureCommunity: false }), { hideAfterCheckout: true })} />);
        expect(row("after-checkout")).toHaveAttribute("data-locked", "true");
    });

    it("still sets Approval and the refund policy, which are the seller's", () => {
        renderWithConfig(<SettingsDrawer {...props(lockedEvent())} />);
        expect(row("approval").tagName).toBe("BUTTON");
        expect(row("refund-policy").tagName).toBe("BUTTON");
    });

    it("falls back to viewerCanConfigureCommunity on a payload without the new flag", () => {
        renderWithConfig(<SettingsDrawer {...props(communityEvent({ viewerCanConfigureCommunity: false }))} />);
        expect(row("visibility")).toHaveAttribute("data-locked", "true");
        expect(screen.getByTestId("settings-group-locked-note")).toBeInTheDocument();
    });

    it("lets the new flag win over the old one", () => {
        renderWithConfig(
            <SettingsDrawer {...props(communityEvent({ viewerCanConfigureAccess: true, viewerCanConfigureCommunity: false }))} />,
        );
        expect(row("visibility").tagName).toBe("BUTTON");
        expect(screen.queryByTestId("settings-group-locked-note")).toBeNull();
    });

    it("keeps rows editable when the payload says neither", () => {
        renderWithConfig(<SettingsDrawer {...props(communityEvent())} />);
        expect(row("visibility").tagName).toBe("BUTTON");
        expect(row("after-checkout").tagName).toBe("BUTTON");
        expect(screen.queryByTestId("settings-group-locked-note")).toBeNull();
    });

    it("honours hideAfterCheckout only on a payload that predates the flags", () => {
        const { unmount } = renderWithConfig(<SettingsDrawer {...props(communityEvent(), { hideAfterCheckout: true })} />);
        expect(screen.queryByTestId("settings-row-after-checkout")).toBeNull();
        unmount();
        renderWithConfig(
            <SettingsDrawer {...props(communityEvent({ viewerCanConfigureAccess: true }), { hideAfterCheckout: true })} />,
        );
        expect(row("after-checkout").tagName).toBe("BUTTON");
    });
});

describe("a member's own event", () => {
    it("names the communities that list it, ACTIVE listings only", () => {
        expect(activeListingNames(memberEvent())).toEqual(["PBN"]);
        renderWithConfig(<SettingsDrawer {...props(memberEvent())} />);
        expect(within(group("find")).getByText(/Your event is listed by PBN\./)).toBeInTheDocument();
    });

    it("has the same six rows, none locked", () => {
        renderWithConfig(<SettingsDrawer {...props(memberEvent())} />);
        for (const id of ["visibility", "access", "landing-page", "after-checkout", "approval", "refund-policy"]) {
            expect(row(id).tagName, id).toBe("BUTTON");
        }
        expect(screen.queryByTestId("settings-group-locked-note")).toBeNull();
    });

    it("says Everyone, Members only or Only people with the link", () => {
        const { unmount } = renderWithConfig(<SettingsDrawer {...props(memberEvent())} />);
        expect(row("visibility")).toHaveTextContent("Everyone");
        expect(row("access")).toHaveTextContent("Everyone");
        unmount();
        const r2 = renderWithConfig(
            <SettingsDrawer {...props(memberEvent({ viewability: "MEMBERS_ONLY", accessibility: "MEMBERS_ONLY" }))} />,
        );
        expect(row("visibility")).toHaveTextContent("Members only");
        expect(row("access")).toHaveTextContent("Members only");
        r2.unmount();
        renderWithConfig(<SettingsDrawer {...props(memberEvent({ listed: false }))} />);
        expect(row("visibility")).toHaveTextContent("Only people with the link");
    });

    it("opens the member access modal from Visibility and saves through the event update", async () => {
        const fetchMock = mockFetch([
            { method: "PUT", url: "/api/communities/pbn/events/evt-2", body: {} },
        ]);
        const p = props(memberEvent());
        renderWithConfig(<SettingsDrawer {...p} />);
        await userEvent.click(row("visibility"));
        const dialog = await screen.findByTestId("member-access-view");
        expect(within(dialog).getByText("Today that is PBN. Each community shows it to its own members only.")).toBeInTheDocument();
        await userEvent.click(within(dialog).getByText("Only people with the link"));
        await userEvent.click(screen.getByRole("button", { name: "Save" }));
        await waitFor(() => expect(p.onSaved).toHaveBeenCalled());
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe("http://api.test/api/communities/pbn/events/evt-2");
        expect(init.method).toBe("PUT");
        expect(JSON.parse(init.body)).toEqual({ viewability: "PUBLIC", listed: false });
        expect(p.showToast).toHaveBeenCalledWith("Visibility updated");
    });

    it("opens the member access modal from Access and saves members-only", async () => {
        const fetchMock = mockFetch([
            { method: "PUT", url: "/api/communities/pbn/events/evt-2", body: {} },
        ]);
        const p = props(memberEvent());
        renderWithConfig(<SettingsDrawer {...p} />);
        await userEvent.click(row("access"));
        const dialog = await screen.findByTestId("member-access-buy");
        await userEvent.click(within(dialog).getByText("Members of the communities that list it"));
        await userEvent.click(screen.getByRole("button", { name: "Save" }));
        await waitFor(() => expect(p.onSaved).toHaveBeenCalled());
        expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ accessibility: "MEMBERS_ONLY" });
        expect(p.showToast).toHaveBeenCalledWith("Access updated");
    });

    it("shows the server's refusal in the modal and does not reload", async () => {
        mockFetch([
            { method: "PUT", url: "/api/communities/pbn/events/evt-2", status: 403, body: { error: "Not yours" } },
        ]);
        const p = props(memberEvent());
        renderWithConfig(<SettingsDrawer {...p} />);
        await userEvent.click(row("visibility"));
        const dialog = await screen.findByTestId("member-access-view");
        await userEvent.click(within(dialog).getByText("Only people with the link"));
        await userEvent.click(screen.getByRole("button", { name: "Save" }));
        expect(await screen.findByRole("alert")).toHaveTextContent("Not yours");
        expect(p.onSaved).not.toHaveBeenCalled();
    });

    it("never opens the community's tier pickers", async () => {
        renderWithConfig(<SettingsDrawer {...props(memberEvent())} />);
        await userEvent.click(row("visibility"));
        await screen.findByTestId("member-access-view");
        expect(screen.queryByText("Who can see this event's detail page.")).toBeNull();
    });

    it("offers Normal confirmation and Send to a page after checkout, no upsell", async () => {
        renderWithConfig(<SettingsDrawer {...props(memberEvent())} />);
        await userEvent.click(row("after-checkout"));
        expect(await screen.findByRole("radio", { name: /normal confirmation/i })).toBeInTheDocument();
        expect(screen.getByRole("radio", { name: /send to a page/i })).toBeInTheDocument();
        expect(screen.queryByRole("radio", { name: /membership upsell/i })).toBeNull();
    });

    it("hides the upsell on a member event even from a payload without the flag", async () => {
        renderWithConfig(<SettingsDrawer {...props(memberEvent({ viewerCanUseUpsell: undefined }))} />);
        await userEvent.click(row("after-checkout"));
        await screen.findByRole("radio", { name: /normal confirmation/i });
        expect(screen.queryByRole("radio", { name: /membership upsell/i })).toBeNull();
    });

    it("sets the refund policy on a paid event", async () => {
        renderWithConfig(<SettingsDrawer {...props(memberEvent())} />);
        expect(row("refund-policy")).toHaveTextContent("Standard refunds");
        await userEvent.click(row("refund-policy"));
        expect(await screen.findByText("Refund policy", { selector: "h3" })).toBeInTheDocument();
    });

    it("with nobody listing it, says members-only means only the hosts", () => {
        renderWithConfig(<SettingsDrawer {...props(memberEvent({ communities: [] }))} />);
        expect(within(group("find")).getByText(/No community lists your event yet/)).toBeInTheDocument();
    });
});

describe("a free event", () => {
    it("shows Refund policy greyed out, with the reason", () => {
        renderWithConfig(<SettingsDrawer {...props(communityEvent({ ticketProduct: { price: 0 } }))} />);
        expect(row("refund-policy")).toHaveAttribute("aria-disabled", "true");
        expect(row("refund-policy")).toHaveTextContent("Add a paid ticket first");
        expect(row("refund-policy").tagName).toBe("DIV");
    });

    it("does the same on a member's own free event", () => {
        renderWithConfig(<SettingsDrawer {...props(memberEvent({ ticketProduct: { price: 0 } }))} />);
        expect(row("refund-policy")).toHaveAttribute("aria-disabled", "true");
        expect(row("refund-policy")).toHaveTextContent("Add a paid ticket first");
    });

    it("opens it once any tier costs something", () => {
        renderWithConfig(
            <SettingsDrawer {...props(communityEvent({ tiers: [{ product: { price: 0 } }, { product: { price: 900 } }] }))} />,
        );
        expect(row("refund-policy").tagName).toBe("BUTTON");
    });
});

describe("Approval", () => {
    it("opens the shared approval modal and saves requiresApproval", async () => {
        const fetchMock = mockFetch([
            { method: "PUT", url: "/api/communities/pbn/events/evt-1", body: {} },
        ]);
        const p = props(communityEvent({ requiresApproval: false }));
        renderWithConfig(<SettingsDrawer {...p} />);
        expect(row("approval")).toHaveTextContent("Confirm instantly");
        await userEvent.click(row("approval"));
        const dialog = await screen.findByTestId("approval-modal");
        await userEvent.click(within(dialog).getByText("You approve each one"));
        await userEvent.click(screen.getByRole("button", { name: "Save" }));
        await waitFor(() => expect(p.onSaved).toHaveBeenCalled());
        const put = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT")!;
        expect(JSON.parse(put[1].body)).toEqual({ requiresApproval: true });
        expect(p.showToast).toHaveBeenCalledWith("Registrations now need approval");
    });

    it("tells the host the people already waiting stay waiting", async () => {
        renderWithConfig(
            <SettingsDrawer {...props(memberEvent({ requiresApproval: true, pendingAttendeeCount: 3 }))} />,
        );
        await userEvent.click(row("approval"));
        const dialog = await screen.findByTestId("approval-modal");
        await userEvent.click(within(dialog).getByText("Confirm instantly"));
        expect(screen.getByTestId("approval-strand-note")).toHaveTextContent("3 people are already waiting.");
    });
});

describe("Privacy: guest list and location", () => {
    const withAddress = (o: Record<string, unknown> = {}) => communityEvent({ physicalLocation: "Rua do Alecrim 12, Lisboa", ...o });

    it("sits between Who can find it and Where people go, with both rows", () => {
        renderWithConfig(<SettingsDrawer {...props(withAddress())} />);
        const privacy = group("privacy");
        expect(within(privacy).getByText("Privacy")).toBeInTheDocument();
        expect(within(privacy).getByText("Guest list")).toBeInTheDocument();
        expect(within(privacy).getByText("Location")).toBeInTheDocument();
        const ids = screen.getAllByTestId(/^settings-group-(?!locked)/).map((g) => g.getAttribute("data-testid"));
        expect(ids.indexOf("settings-group-find")).toBeLessThan(ids.indexOf("settings-group-privacy"));
        expect(ids.indexOf("settings-group-privacy")).toBeLessThan(ids.indexOf("settings-group-go"));
    });

    it("reads the values off the event, Everyone when none is set", () => {
        renderWithConfig(<SettingsDrawer {...props(withAddress({ attendeeVisibility: "COUNT_ONLY", locationVisibility: "ATTENDEES_ONLY" }))} />);
        expect(row("privacy-guests")).toHaveTextContent("Just the number");
        expect(row("privacy-location")).toHaveTextContent("Attendees only");
    });

    it("defaults to Everyone on an event that predates the columns", () => {
        renderWithConfig(<SettingsDrawer {...props(withAddress())} />);
        expect(row("privacy-guests")).toHaveTextContent("Everyone");
        expect(row("privacy-location")).toHaveTextContent("Everyone");
    });

    it("saves the guest list choice as attendeeVisibility, and nothing else", async () => {
        const fetchMock = mockFetch([{ method: "PUT", url: "/api/communities/pbn/events/evt-1", body: {} }]);
        const p = props(withAddress());
        renderWithConfig(<SettingsDrawer {...p} />);
        await userEvent.click(row("privacy-guests"));
        expect(await screen.findByText("Who can see the guest list")).toBeInTheDocument();
        // Nothing is saved until Save, and Save waits for a change.
        expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
        await userEvent.click(screen.getByRole("radio", { name: /Attendees only/ }));
        await userEvent.click(screen.getByRole("button", { name: "Save" }));
        await waitFor(() => expect(p.onSaved).toHaveBeenCalled());
        const put = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT")!;
        expect(JSON.parse(put[1].body)).toEqual({ attendeeVisibility: "ATTENDEES_ONLY" });
        expect(p.showToast).toHaveBeenCalledWith("Guest list visibility updated");
    });

    it("saves the location choice as locationVisibility", async () => {
        const fetchMock = mockFetch([{ method: "PUT", url: "/api/communities/pbn/events/evt-1", body: {} }]);
        const p = props(withAddress());
        renderWithConfig(<SettingsDrawer {...p} />);
        await userEvent.click(row("privacy-location"));
        expect(await screen.findByText("Who can see the location")).toBeInTheDocument();
        await userEvent.click(screen.getByRole("radio", { name: /Attendees only/ }));
        await userEvent.click(screen.getByRole("button", { name: "Save" }));
        await waitFor(() => expect(p.onSaved).toHaveBeenCalled());
        const put = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT")!;
        expect(JSON.parse(put[1].body)).toEqual({ locationVisibility: "ATTENDEES_ONLY" });
    });

    it("Cancel leaves the event as it was", async () => {
        const fetchMock = mockFetch([{ method: "PUT", url: "/api/communities/pbn/events/evt-1", body: {} }]);
        const p = props(withAddress());
        renderWithConfig(<SettingsDrawer {...p} />);
        await userEvent.click(row("privacy-guests"));
        await userEvent.click(await screen.findByRole("radio", { name: /Nobody/ }));
        await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
        expect(fetchMock.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(false);
        expect(p.onSaved).not.toHaveBeenCalled();
    });

    it("greys out Location on an online-only event: there is no address to hide", async () => {
        renderWithConfig(<SettingsDrawer {...props(communityEvent({ physicalLocation: "" }))} />);
        expect(row("privacy-location")).toHaveTextContent("No physical address");
        await userEvent.click(row("privacy-location"));
        expect(screen.queryByText("Who can see the location")).toBeNull();
    });

    it("is not locked for a host who cannot configure the community's access rows", async () => {
        renderWithConfig(<SettingsDrawer {...props(withAddress({ viewerCanConfigureAccess: false }))} />);
        expect(row("privacy-guests")).not.toHaveAttribute("data-locked");
        await userEvent.click(row("privacy-guests"));
        expect(await screen.findByText("Who can see the guest list")).toBeInTheDocument();
    });
});

describe("the drawer itself", () => {
    it("renders nothing when closed", () => {
        renderWithConfig(<SettingsDrawer {...props(communityEvent(), { isOpen: false })} />);
        expect(screen.queryByTestId("settings-drawer")).toBeNull();
    });

    it("is square, not rounded", () => {
        renderWithConfig(<SettingsDrawer {...props(communityEvent())} />);
        expect(screen.getByTestId("settings-drawer").className).not.toMatch(/rounded/);
    });

    it("closes from its close button", async () => {
        const p = props(communityEvent());
        renderWithConfig(<SettingsDrawer {...p} />);
        await userEvent.click(screen.getByLabelText("Close settings"));
        expect(p.onClose).toHaveBeenCalled();
    });

    it("shows no note on an event that has not ended", () => {
        renderWithConfig(<SettingsDrawer {...props(communityEvent())} />);
        expect(screen.queryByTestId("settings-drawer-note")).toBeNull();
    });

    it("says the event has ended, without an em dash, and keeps the rows open", () => {
        renderWithConfig(<SettingsDrawer {...props(communityEvent(), { isPast: true })} />);
        const note = screen.getByTestId("settings-drawer-note");
        expect(note).toHaveTextContent("This event has ended.");
        expect(note.textContent).not.toContain("—");
        expect(row("visibility").tagName).toBe("BUTTON");
        expect(row("landing-page").tagName).toBe("BUTTON");
    });
});
