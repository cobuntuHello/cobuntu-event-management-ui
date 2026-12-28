/**
 * The redesigned Attendees tab (manage-tabs redesign).
 *
 *   - The standard tab header: "Attendees" + count, one line, the actions.
 *   - Sub-lists as a segmented control, with a search over the list on screen.
 *   - Rows: avatar, name (" · Guest" for guests), @handle, ticket, paid, and a
 *     status that is a dot and a plain word. The EMAIL is no longer on the row
 *     (it stays in the drawer, and search still finds it).
 *   - The whole row opens the attendee drawer.
 */

import { describe, it, expect, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AttendeesAndInvitationsSection } from "../components/AttendeesAndInvitationsSection";
import { renderWithConfig, mockFetch } from "./test-utils";

const ana = {
    id: "att-ana", userId: "u-ana", status: "APPROVED", name: "Ana Neto", email: "ana@example.com",
    user: { id: "u-ana", name: "Ana Neto", usertag: "ananeto", email: "ana@example.com" },
    tier: { id: "t1", name: "Standard" },
};
const bea = {
    id: "att-bea", userId: null, type: "guest", status: "APPROVED", name: "Bea Guest", email: "bea@guest.test",
    tier: { id: "t1", name: "Standard" },
};

function freeEvent(over: Partial<any> = {}) {
    return { id: "evt-1", slug: "evt-1", requiresApproval: false, price: 0, currency: "EUR", attendees: [ana, bea], ...over };
}

function renderSection(over: Partial<any> = {}, props: Partial<any> = {}, routes: any[] = []) {
    mockFetch([...routes, { url: "/invitations", body: { invitations: [] } }]);
    return renderWithConfig(
        <AttendeesAndInvitationsSection event={freeEvent(over)} communityTag="c" isPublished={true} isPast={false} {...props} />,
    );
}

describe("Attendees: the standard header", () => {
    it("shows Attendees with the registered count, the subtitle and the actions", async () => {
        renderSection({}, { onGiftClick: vi.fn() });
        const header = await screen.findByTestId("manage-section-header");
        expect(within(header).getByText("Attendees")).toBeInTheDocument();
        expect(within(header).getByText("2")).toBeInTheDocument();
        expect(within(header).getByText("People registered or invited to this event.")).toBeInTheDocument();
        for (const name of ["Export", "Add people", "Send a gift", "Invite"]) {
            expect(within(header).getByRole("button", { name })).toBeInTheDocument();
        }
    });

    it("has no Send a gift without a gift handler", async () => {
        renderSection();
        const header = await screen.findByTestId("manage-section-header");
        expect(within(header).queryByRole("button", { name: "Send a gift" })).not.toBeInTheDocument();
    });

    it("says how many requests wait for approval as a dot and a word", async () => {
        renderSection(
            { requiresApproval: true },
            {},
            [{ url: "/pending-attendees", body: [{ id: "p1", status: "PENDING", name: "Pia", user: { id: "u-p", name: "Pia", usertag: "pia" } }] }],
        );
        const header = await screen.findByTestId("manage-section-header");
        await waitFor(() => expect(within(header).getByText("1 pending")).toBeInTheDocument());
    });

    it("puts Export and Send a gift in the phone's more menu", async () => {
        const user = userEvent.setup();
        const onGiftClick = vi.fn();
        renderSection({}, { onGiftClick });
        await user.click(await screen.findByRole("button", { name: "More actions" }));
        const menu = screen.getByRole("menu");
        expect(within(menu).getByRole("menuitem", { name: "Export as Excel (.xlsx)" })).toBeInTheDocument();
        expect(within(menu).getByRole("menuitem", { name: "Export as CSV (.csv)" })).toBeInTheDocument();
        await user.click(within(menu).getByRole("menuitem", { name: "Send a gift" }));
        expect(onGiftClick).toHaveBeenCalledTimes(1);
    });
});

describe("Attendees: rows", () => {
    it("labels the columns and shows name, handle, ticket, paid and a status word", async () => {
        renderSection();
        const list = await screen.findByTestId("attendee-list");
        for (const label of ["Attendee", "Ticket", "Paid", "Status"]) {
            expect(within(list).getByText(label)).toBeInTheDocument();
        }
        const row = within(list).getByRole("button", { name: /Ana Neto/ });
        expect(within(row).getByText("@ananeto")).toBeInTheDocument();
        expect(within(row).getByText("Standard")).toBeInTheDocument();
        expect(within(row).getByText("€ 0.00")).toBeInTheDocument();
        expect(within(row).getByText("Confirmed")).toBeInTheDocument();
    });

    it("no longer puts the email on the row", async () => {
        renderSection();
        await screen.findByTestId("attendee-list");
        expect(screen.queryByText(/ana@example\.com/)).not.toBeInTheDocument();
        expect(screen.queryByText(/bea@guest\.test/)).not.toBeInTheDocument();
    });

    it('marks a guest with muted " · Guest" text after the name', async () => {
        renderSection();
        const row = await screen.findByRole("button", { name: /Bea Guest/ });
        expect(within(row).getByText("· Guest")).toBeInTheDocument();
    });

    it("opens the attendee drawer (where the email lives) when the row is clicked", async () => {
        const user = userEvent.setup();
        renderSection();
        await user.click(await screen.findByRole("button", { name: /Ana Neto/ }));
        expect(await screen.findByText("ana@example.com")).toBeInTheDocument();
    });
});

describe("Attendees: search", () => {
    async function search(user: ReturnType<typeof userEvent.setup>, text: string) {
        const box = await screen.findByRole("searchbox", { name: "Search attendees" });
        await user.clear(box);
        if (text) await user.type(box, text);
    }

    it("filters by name", async () => {
        const user = userEvent.setup();
        renderSection();
        await search(user, "bea");
        expect(screen.getByRole("button", { name: /Bea Guest/ })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /Ana Neto/ })).not.toBeInTheDocument();
    });

    it("filters by @handle and by email, even though the email is not on the row", async () => {
        const user = userEvent.setup();
        renderSection();
        await search(user, "@ananeto");
        expect(screen.getByRole("button", { name: /Ana Neto/ })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /Bea Guest/ })).not.toBeInTheDocument();

        await search(user, "bea@guest");
        expect(screen.getByRole("button", { name: /Bea Guest/ })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /Ana Neto/ })).not.toBeInTheDocument();
    });

    it("says so when nobody matches", async () => {
        const user = userEvent.setup();
        renderSection();
        await search(user, "zzz");
        expect(screen.getByText("Nobody here matches that search.")).toBeInTheDocument();
    });
});

describe("Attendees: sub-lists and empty", () => {
    it("switches lists with the segmented control", async () => {
        const user = userEvent.setup();
        renderSection();
        const registered = await screen.findByRole("button", { name: /^Registered/ });
        expect(registered).toHaveAttribute("aria-pressed", "true");
        await user.click(screen.getByRole("button", { name: /^Invitations/ }));
        expect(screen.getByRole("button", { name: /^Invitations/ })).toHaveAttribute("aria-pressed", "true");
        // Nobody invited: the shared empty card, not an empty table.
        expect(within(screen.getByTestId("manage-empty-state")).getByText("No pending invitations")).toBeInTheDocument();
    });

    it("uses the shared empty card when nobody has registered", async () => {
        renderSection({ attendees: [] });
        const empty = await screen.findByTestId("manage-empty-state");
        expect(within(empty).getByText("No one has registered yet")).toBeInTheDocument();
        expect(within(empty).getByText("Registrations and invitations show up here as they come in.")).toBeInTheDocument();
        expect(screen.queryByTestId("attendee-list")).not.toBeInTheDocument();
    });
});
