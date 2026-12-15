import { describe, it, expect, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HostsManagementSection } from "../components/hosts/HostsManagementSection";
import { renderWithConfig, mockFetch } from "./test-utils";

const userOwnedEvent = {
    id: "evt-user-1",
    communityId: null as string | null,
    createdByUserId: "u-creator",
};

const communityOwnedEvent = {
    id: "evt-com-1",
    communityId: "c-1" as string | null,
    createdByUserId: "u-leader",
};

const hostsResponse = [
    { id: "h-creator", userId: "u-creator", role: "CREATOR", user: { id: "u-creator", name: "Alice Creator", usertag: "alice" } },
    { id: "h-bob", userId: "u-bob", role: "CO_HOST", user: { id: "u-bob", name: "Bob", usertag: "bob" } },
    { id: "h-promoted", userId: "u-promoted", role: "CO_HOST", user: { id: "u-promoted", name: "Carol Promoted", usertag: "carol" } },
];

const attendeesResponse = [
    // Carol was promoted from an attendance, so she has an event_attendances row.
    { id: "att-carol", userId: "u-promoted", status: "APPROVED", user: { id: "u-promoted", name: "Carol Promoted", usertag: "carol" } },
    // Dave is APPROVED + paid + not a host → eligible for promote.
    { id: "att-dave", userId: "u-dave", status: "APPROVED", user: { id: "u-dave", name: "Dave Attendee", usertag: "dave" } },
];

/** A host's row: the button whose accessible name carries their name. */
const row = (name: string) => screen.getByRole("button", { name: new RegExp(name) });

async function openPanel(user: ReturnType<typeof userEvent.setup>, name: string) {
    await waitFor(() => expect(row(name)).toBeInTheDocument());
    await user.click(row(name));
    return screen.findByRole("dialog");
}

const REMOVE_ACTION = /^remove from hosts$|^demote to attendee$/i;

describe("HostsManagementSection — rendering", () => {
    it("shows a Loading placeholder before the hosts list resolves", async () => {
        let resolveHosts: (() => void) | null = null;
        global.fetch = vi.fn(async (url: string) => {
            if (String(url).endsWith("/hosts")) {
                await new Promise<void>((r) => { resolveHosts = r; });
                return new Response(JSON.stringify([]), { status: 200, headers: { "Content-Type": "application/json" } });
            }
            return new Response(JSON.stringify([]), { status: 200, headers: { "Content-Type": "application/json" } });
        }) as any;

        renderWithConfig(
            <HostsManagementSection event={userOwnedEvent} communityTag="c" canManage={true} />,
        );
        expect(await screen.findByText(/loading hosts/i)).toBeInTheDocument();
        (resolveHosts as any)?.();
    });

    it("renders all hosts after the fetch resolves", async () => {
        mockFetch([
            { url: "/hosts", body: hostsResponse },
        ]);
        renderWithConfig(
            <HostsManagementSection attendees={attendeesResponse} event={userOwnedEvent} communityTag="c" canManage={true} />,
        );
        await waitFor(() => {
            expect(screen.getByText("Alice Creator")).toBeInTheDocument();
            expect(screen.getByText("Bob")).toBeInTheDocument();
            expect(screen.getByText("Carol Promoted")).toBeInTheDocument();
        });
    });

    it("uses the standard header: Hosts + count, the subtitle, and Add host", async () => {
        mockFetch([
            { url: "/hosts", body: hostsResponse },
        ]);
        renderWithConfig(
            <HostsManagementSection attendees={attendeesResponse} event={userOwnedEvent} communityTag="c" canManage={true} />,
        );
        const header = screen.getByTestId("manage-section-header");
        await waitFor(() => expect(within(header).getByText("3")).toBeInTheDocument());
        expect(within(header).getByText("Hosts")).toBeInTheDocument();
        expect(within(header).getByText("People who can manage this event. Open someone to see what they can do.")).toBeInTheDocument();
        expect(within(header).getByRole("button", { name: "Add host" })).toBeInTheDocument();
    });

    it("marks the viewer's own row with You", async () => {
        mockFetch([
            { url: "/hosts", body: hostsResponse },
        ]);
        renderWithConfig(
            <HostsManagementSection attendees={attendeesResponse} event={userOwnedEvent} communityTag="c" canManage={true} currentUserId="u-bob" />,
        );
        await waitFor(() => expect(row("Bob")).toHaveTextContent("Bob · You"));
    });
});

describe("HostsManagementSection — rows open the host panel, no inline Remove", () => {
    it("has no Remove or Demote on the rows", async () => {
        mockFetch([
            { url: "/hosts", body: hostsResponse },
        ]);
        renderWithConfig(
            <HostsManagementSection attendees={attendeesResponse} event={userOwnedEvent} communityTag="c" canManage={true} />,
        );
        await waitFor(() => expect(screen.getByText("Bob")).toBeInTheDocument());
        expect(screen.queryByRole("button", { name: /^remove|demote to attendee/i })).not.toBeInTheDocument();
    });

    it("clicking a row opens the panel with their name, handle and role", async () => {
        const user = userEvent.setup();
        mockFetch([
            { url: "/hosts", body: hostsResponse },
        ]);
        renderWithConfig(
            <HostsManagementSection attendees={attendeesResponse} event={userOwnedEvent} communityTag="c" canManage={true} />,
        );
        const panel = await openPanel(user, "Bob");
        expect(within(panel).getByRole("heading", { name: "Bob" })).toBeInTheDocument();
        expect(within(panel).getByText("@bob · Co-host on this event")).toBeInTheDocument();
        expect(within(panel).getByText("Full access")).toBeInTheDocument();
    });

    it("lists only what a host can do on this page (no slot tabs by default)", async () => {
        const user = userEvent.setup();
        mockFetch([
            { url: "/hosts", body: hostsResponse },
        ]);
        renderWithConfig(
            <HostsManagementSection attendees={attendeesResponse} event={userOwnedEvent} communityTag="c" canManage={true} />,
        );
        const panel = await openPanel(user, "Bob");
        const items = within(panel).getAllByRole("listitem").map((li) => li.textContent);
        expect(items).toEqual(["Details and pricing", "Agenda", "Attendees and invites", "Gifts", "Activity", "Hosts"]);
    });

    it("adds Affiliates, Reviews and the Ledger when the page gives hosts those tabs", async () => {
        const user = userEvent.setup();
        mockFetch([
            { url: "/hosts", body: hostsResponse },
        ]);
        renderWithConfig(
            <HostsManagementSection attendees={attendeesResponse}
                event={userOwnedEvent}
                communityTag="c"
                canManage={true}
                hostViews={["overview", "details", "pricing", "hosts", "attendees", "referrals", "reviews", "agenda", "ledger", "activity"]}
            />,
        );
        const panel = await openPanel(user, "Bob");
        const items = within(panel).getAllByRole("listitem").map((li) => li.textContent);
        expect(items).toEqual([
            "Details and pricing", "Agenda", "Attendees and invites", "Gifts", "Affiliates", "Reviews", "Ledger and activity", "Hosts",
        ]);
    });

    it("Escape closes the panel and the close button does too", async () => {
        const user = userEvent.setup();
        mockFetch([
            { url: "/hosts", body: hostsResponse },
        ]);
        renderWithConfig(
            <HostsManagementSection attendees={attendeesResponse} event={userOwnedEvent} communityTag="c" canManage={true} />,
        );
        const panel = await openPanel(user, "Bob");
        // Focus moves into the panel, onto its close button.
        expect(within(panel).getByRole("button", { name: "Close" })).toHaveFocus();
        await user.keyboard("{Escape}");
        await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

        const again = await openPanel(user, "Bob");
        await user.click(within(again).getByRole("button", { name: "Close" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    });
});

describe("HostsManagementSection — Message and View profile", () => {
    it("Message calls the host app's onMessageUser with the host's user id", async () => {
        const user = userEvent.setup();
        const onMessageUser = vi.fn();
        mockFetch([
            { url: "/hosts", body: hostsResponse },
        ]);
        renderWithConfig(
            <HostsManagementSection attendees={attendeesResponse} event={userOwnedEvent} communityTag="c" canManage={true} />,
            { config: { onMessageUser } },
        );
        const panel = await openPanel(user, "Bob");
        await user.click(within(panel).getByRole("button", { name: "Message" }));
        expect(onMessageUser).toHaveBeenCalledWith("u-bob");
    });

    it("hides Message when the host app has no messaging, and on yourself", async () => {
        const user = userEvent.setup();
        mockFetch([
            { url: "/hosts", body: hostsResponse },
        ]);
        const { unmount } = renderWithConfig(
            <HostsManagementSection attendees={attendeesResponse} event={userOwnedEvent} communityTag="c" canManage={true} />,
        );
        let panel = await openPanel(user, "Bob");
        expect(within(panel).queryByRole("button", { name: "Message" })).not.toBeInTheDocument();
        unmount();

        renderWithConfig(
            <HostsManagementSection attendees={attendeesResponse} event={userOwnedEvent} communityTag="c" canManage={true} currentUserId="u-bob" />,
            { config: { onMessageUser: vi.fn() } },
        );
        panel = await openPanel(user, "Bob");
        expect(within(panel).queryByRole("button", { name: "Message" })).not.toBeInTheDocument();
    });

    it("View profile links to the member's profile from the host app's URL builder", async () => {
        const user = userEvent.setup();
        mockFetch([
            { url: "/hosts", body: hostsResponse },
        ]);
        renderWithConfig(
            <HostsManagementSection attendees={attendeesResponse} event={userOwnedEvent} communityTag="c" canManage={true} />,
            { config: { memberProfileUrl: (tag) => `/members/${tag}` } },
        );
        const panel = await openPanel(user, "Bob");
        const link = within(panel).getByRole("link", { name: "View profile" });
        expect(link).toHaveAttribute("href", "/members/bob");
        expect(link).not.toHaveAttribute("target");
    });

    it("hides View profile with no URL builder", async () => {
        const user = userEvent.setup();
        mockFetch([
            { url: "/hosts", body: hostsResponse },
        ]);
        renderWithConfig(
            <HostsManagementSection attendees={attendeesResponse} event={userOwnedEvent} communityTag="c" canManage={true} />,
        );
        const panel = await openPanel(user, "Bob");
        expect(within(panel).queryByRole("link", { name: "View profile" })).not.toBeInTheDocument();
    });
});

describe("HostsManagementSection — creator-immutability", () => {
    it("calls the user-owned event's creator the Owner, once", async () => {
        mockFetch([
            { url: "/hosts", body: hostsResponse },
        ]);
        renderWithConfig(
            <HostsManagementSection attendees={attendeesResponse} event={userOwnedEvent} communityTag="c" canManage={true} />,
        );
        await waitFor(() => expect(screen.getByText("Alice Creator")).toBeInTheDocument());
        expect(screen.getAllByText(/^owner$/i)).toHaveLength(1);
        expect(screen.getAllByText(/^co-host$/i)).toHaveLength(2);
    });

    it("has no Owner on community-owned events (no immutability)", async () => {
        const leaderHosts = hostsResponse.map((h) =>
            h.userId === "u-creator" ? { ...h, userId: "u-leader", user: { ...h.user, id: "u-leader" } } : h,
        );
        mockFetch([
            { url: "/hosts", body: leaderHosts },
        ]);
        renderWithConfig(
            <HostsManagementSection attendees={[]} event={communityOwnedEvent} communityTag="c" canManage={true} />,
        );
        await waitFor(() => expect(screen.getByText("Alice Creator")).toBeInTheDocument());
        expect(screen.queryByText(/^owner$/i)).not.toBeInTheDocument();
    });

    it("the owner's panel offers no Remove", async () => {
        const user = userEvent.setup();
        mockFetch([
            { url: "/hosts", body: hostsResponse },
        ]);
        renderWithConfig(
            <HostsManagementSection attendees={attendeesResponse} event={userOwnedEvent} communityTag="c" canManage={true} />,
        );
        const panel = await openPanel(user, "Alice Creator");
        expect(within(panel).getByText("@alice · Owner of this event")).toBeInTheDocument();
        expect(within(panel).queryByRole("button", { name: REMOVE_ACTION })).not.toBeInTheDocument();
    });
});

describe("HostsManagementSection — demote vs remove label (in the panel)", () => {
    it('reads "Demote to attendee" for a host with an attendance row', async () => {
        const user = userEvent.setup();
        mockFetch([
            { url: "/hosts", body: hostsResponse },
        ]);
        renderWithConfig(
            <HostsManagementSection attendees={attendeesResponse} event={userOwnedEvent} communityTag="c" canManage={true} />,
        );
        const panel = await openPanel(user, "Carol Promoted");
        expect(within(panel).getByRole("button", { name: /demote to attendee/i })).toBeInTheDocument();
    });

    it('reads "Remove from hosts" for a host with no attendance row', async () => {
        const user = userEvent.setup();
        mockFetch([
            { url: "/hosts", body: hostsResponse },
        ]);
        renderWithConfig(
            <HostsManagementSection attendees={attendeesResponse} event={userOwnedEvent} communityTag="c" canManage={true} />,
        );
        const panel = await openPanel(user, "Bob");
        expect(within(panel).getByRole("button", { name: /^remove from hosts$/i })).toBeInTheDocument();
    });

    it('reads "Remove from hosts" (not "Demote") when the attendance is CANCELLED', async () => {
        // Regression for the PBN W35 Raj case: a host whose attendance was
        // CANCELLED should read "Remove" — demoting onto a cancelled row
        // wouldn't preserve any live registration anyway.
        const user = userEvent.setup();
        const cancelledAttendances = [
            { id: "att-carol", userId: "u-promoted", status: "CANCELLED", user: { id: "u-promoted", name: "Carol Promoted", usertag: "carol" } },
        ];
        mockFetch([
            { url: "/hosts", body: hostsResponse },
        ]);
        renderWithConfig(
            <HostsManagementSection attendees={cancelledAttendances} event={userOwnedEvent} communityTag="c" canManage={true} />,
        );
        const panel = await openPanel(user, "Carol Promoted");
        expect(within(panel).queryByRole("button", { name: /demote to attendee/i })).not.toBeInTheDocument();
        expect(within(panel).getByRole("button", { name: /^remove from hosts$/i })).toBeInTheDocument();
    });

    it('reads "Demote to attendee" for a host with PENDING attendance', async () => {
        const user = userEvent.setup();
        const pendingAttendances = [
            { id: "att-carol", userId: "u-promoted", status: "PENDING", user: { id: "u-promoted", name: "Carol Promoted", usertag: "carol" } },
        ];
        mockFetch([
            { url: "/hosts", body: hostsResponse },
        ]);
        renderWithConfig(
            <HostsManagementSection attendees={pendingAttendances} event={userOwnedEvent} communityTag="c" canManage={true} />,
        );
        const panel = await openPanel(user, "Carol Promoted");
        expect(within(panel).getByRole("button", { name: /demote to attendee/i })).toBeInTheDocument();
    });
});

describe("HostsManagementSection — canManage gating", () => {
    it("hides the add-host buttons when canManage=false", async () => {
        mockFetch([
            { url: "/hosts", body: hostsResponse },
        ]);
        renderWithConfig(
            <HostsManagementSection attendees={attendeesResponse} event={userOwnedEvent} communityTag="c" canManage={false} />,
        );
        await waitFor(() => expect(screen.getByText("Alice Creator")).toBeInTheDocument());
        expect(screen.queryByRole("button", { name: /add host/i })).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /promote attendee/i })).not.toBeInTheDocument();
    });

    it("offers no Remove in the panel when canManage=false", async () => {
        const user = userEvent.setup();
        mockFetch([
            { url: "/hosts", body: hostsResponse },
        ]);
        renderWithConfig(
            <HostsManagementSection attendees={attendeesResponse} event={userOwnedEvent} communityTag="c" canManage={false} />,
        );
        const panel = await openPanel(user, "Bob");
        expect(within(panel).queryByRole("button", { name: REMOVE_ACTION })).not.toBeInTheDocument();
    });

    it("hides Add host and Remove for a past event even when canManage=true", async () => {
        const user = userEvent.setup();
        const pastEvent = { ...userOwnedEvent, endDate: new Date(Date.now() - 24 * 3600 * 1000).toISOString() };
        mockFetch([
            { url: "/hosts", body: hostsResponse },
        ]);
        renderWithConfig(
            <HostsManagementSection attendees={attendeesResponse} event={pastEvent} communityTag="c" canManage={true} />,
        );
        await waitFor(() => expect(screen.getByText("Bob")).toBeInTheDocument());
        expect(screen.queryByRole("button", { name: /add host/i })).not.toBeInTheDocument();
        const panel = await openPanel(user, "Bob");
        expect(within(panel).queryByRole("button", { name: REMOVE_ACTION })).not.toBeInTheDocument();
    });
});

describe("HostsManagementSection — promote eligibility", () => {
    it("never asks GET .../attendees (it answers whether the CALLER attends, not the roster)", async () => {
        const fetchMock = mockFetch([{ url: "/hosts", body: hostsResponse }]);
        renderWithConfig(
            <HostsManagementSection attendees={attendeesResponse} event={userOwnedEvent} communityTag="c" canManage={true} />,
        );
        await waitFor(() => expect(screen.getByRole("button", { name: /promote attendee/i })).toBeInTheDocument());
        const urls = (fetchMock as any).mock.calls.map((c: any[]) => String(c[0]));
        expect(urls.some((u: string) => u.includes("/attendees"))).toBe(false);
    });

    it("offers nobody to promote when the page passes no roster", async () => {
        mockFetch([{ url: "/hosts", body: hostsResponse }]);
        renderWithConfig(
            <HostsManagementSection event={userOwnedEvent} communityTag="c" canManage={true} />,
        );
        await waitFor(() => expect(screen.getByText("Carol Promoted")).toBeInTheDocument());
        expect(screen.queryByRole("button", { name: /promote attendee/i })).not.toBeInTheDocument();
    });

    it("hides the Promote button when no eligible attendees", async () => {
        mockFetch([
            { url: "/hosts", body: hostsResponse },
        ]);
        renderWithConfig(
            <HostsManagementSection attendees={[]} event={userOwnedEvent} communityTag="c" canManage={true} />,
        );
        await waitFor(() => expect(screen.getByText("Alice Creator")).toBeInTheDocument());
        expect(screen.queryByRole("button", { name: /promote attendee/i })).not.toBeInTheDocument();
    });

    it("shows the Promote button when there's at least one APPROVED attendee who isn't already a host", async () => {
        mockFetch([
            { url: "/hosts", body: hostsResponse },
        ]);
        renderWithConfig(
            <HostsManagementSection attendees={attendeesResponse} event={userOwnedEvent} communityTag="c" canManage={true} />,
        );
        await waitFor(() =>
            expect(screen.getByRole("button", { name: /promote attendee/i })).toBeInTheDocument(),
        );
    });

    it("respects a consumer-provided eligibleAttendees override", async () => {
        mockFetch([
            { url: "/hosts", body: hostsResponse },
        ]);
        renderWithConfig(
            <HostsManagementSection attendees={[]}
                event={userOwnedEvent}
                communityTag="c"
                canManage={true}
                eligibleAttendees={[
                    { id: "x", userId: "u-x", name: "Override Eligible", usertag: "x", profileImage: null, email: null },
                ]}
            />,
        );
        await waitFor(() =>
            expect(screen.getByRole("button", { name: /promote attendee/i })).toBeInTheDocument(),
        );
    });
});

describe("HostsManagementSection — remove flow (in-panel confirm)", () => {
    it("asks once inside the panel, then calls DELETE, closes and refreshes", async () => {
        const user = userEvent.setup();
        let hostsCallCount = 0;
        const fetchMock = mockFetch([
            {
                method: "GET",
                url: "/hosts",
                bodyFn: () => {
                    hostsCallCount += 1;
                    return hostsCallCount === 1 ? hostsResponse : hostsResponse.filter((h) => h.userId !== "u-bob");
                },
            },
            { method: "DELETE", url: /\/hosts\/u-bob$/, body: { message: "ok", action: "REMOVED" } },
        ]);
        const deletes = () => (fetchMock as any).mock.calls.filter((c: any[]) => /\/hosts\/u-bob$/.test(c[0]));

        renderWithConfig(
            <HostsManagementSection attendees={attendeesResponse} event={userOwnedEvent} communityTag="c" canManage={true} />,
        );
        const panel = await openPanel(user, "Bob");

        // First press only asks.
        await user.click(within(panel).getByRole("button", { name: /^remove from hosts$/i }));
        expect(within(panel).getByText(/remove bob from hosts\?/i)).toBeInTheDocument();
        expect(deletes()).toHaveLength(0);

        // Confirm.
        await user.click(within(panel).getByRole("button", { name: /^remove from hosts$/i }));

        await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
        await waitFor(() => expect(screen.queryByText("Bob")).not.toBeInTheDocument());
        expect(deletes()).toHaveLength(1);
    });

    it("restores the row + shows the error in the panel if DELETE returns 403 EVENT_CREATOR_IMMUTABLE", async () => {
        const user = userEvent.setup();
        mockFetch([
            { method: "GET", url: "/hosts", body: hostsResponse },
            { method: "DELETE", url: /\/hosts\/u-bob$/, status: 403, body: { code: "EVENT_CREATOR_IMMUTABLE" } },
        ]);

        renderWithConfig(
            <HostsManagementSection attendees={attendeesResponse} event={userOwnedEvent} communityTag="c" canManage={true} />,
        );
        const panel = await openPanel(user, "Bob");
        await user.click(within(panel).getByRole("button", { name: /^remove from hosts$/i }));
        await user.click(within(panel).getByRole("button", { name: /^remove from hosts$/i }));

        await waitFor(() =>
            expect(within(panel).getByRole("alert")).toHaveTextContent(/event creator can't be removed/i),
        );
        expect(row("Bob")).toBeInTheDocument();
    });

    it("shows the dynamic 'aesthetic-only' warning when target has manage-events role", async () => {
        const user = userEvent.setup();
        const hostsWithRole = hostsResponse.map((h) =>
            h.userId === "u-bob" ? { ...h, hasManageEventsRole: true } : h,
        );
        mockFetch([
            { url: "/hosts", body: hostsWithRole },
        ]);

        renderWithConfig(
            <HostsManagementSection attendees={attendeesResponse}
                event={userOwnedEvent}
                communityTag="c"
                communityName="PBN"
                canManage={true}
            />,
        );
        const panel = await openPanel(user, "Bob");
        await user.click(within(panel).getByRole("button", { name: /^remove from hosts$/i }));

        expect(within(panel).getByText(/mostly aesthetic/i)).toBeInTheDocument();
        expect(within(panel).getByText(/manage-events role/i)).toBeInTheDocument();
    });

    it("rephrases warning in the second person when operator removes themselves", async () => {
        const user = userEvent.setup();
        const hostsWithRole = hostsResponse.map((h) =>
            h.userId === "u-bob" ? { ...h, hasManageEventsRole: true } : h,
        );
        mockFetch([
            { url: "/hosts", body: hostsWithRole },
        ]);

        renderWithConfig(
            <HostsManagementSection attendees={attendeesResponse}
                event={userOwnedEvent}
                communityTag="c"
                communityName="PBN"
                canManage={true}
                currentUserId="u-bob"
            />,
        );
        const panel = await openPanel(user, "Bob");
        await user.click(within(panel).getByRole("button", { name: /^remove from hosts$/i }));

        // Self-voice: "You'll still be able to manage…"
        expect(within(panel).getByText(/you'll still be able to manage/i)).toBeInTheDocument();
    });

    it("Cancel backs out of the confirm without issuing DELETE", async () => {
        const user = userEvent.setup();
        const fetchMock = mockFetch([
            { method: "GET", url: "/hosts", body: hostsResponse },
        ]);

        renderWithConfig(
            <HostsManagementSection attendees={attendeesResponse} event={userOwnedEvent} communityTag="c" canManage={true} />,
        );
        const panel = await openPanel(user, "Bob");
        await user.click(within(panel).getByRole("button", { name: /^remove from hosts$/i }));
        await user.click(within(panel).getByRole("button", { name: /cancel/i }));

        expect(within(panel).queryByText(/remove bob from hosts\?/i)).not.toBeInTheDocument();
        expect(within(panel).getByRole("button", { name: /^remove from hosts$/i })).toBeInTheDocument();
        const deleteCalls = (fetchMock as any).mock.calls.filter((c: any[]) => c[1]?.method === "DELETE");
        expect(deleteCalls).toHaveLength(0);
        expect(row("Bob")).toBeInTheDocument();
    });
});
