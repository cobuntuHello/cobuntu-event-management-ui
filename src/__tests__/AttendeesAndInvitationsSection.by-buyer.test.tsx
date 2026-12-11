/**
 * Attendees by buyer (T-514). Hosts run the door by who paid: Tomás bought two
 * dinners in one checkout (his own and one for a guest), Marta bought one.
 *
 * - The Registered list opens grouped by buyer: Tomás is ONE row, "2 tickets",
 *   with the total he paid, closed until the host opens it.
 * - A one-ticket buyer is just that ticket's row.
 * - The headline counts both: "3 tickets · 2 buyers".
 * - Each ticket's drawer lists the buyer's tickets, each with its own Refund,
 *   so refunding the guest's ticket opens the refund window for THAT sale only.
 * - Nobody holding two tickets: no buyer grouping, no "buyers" count.
 */

import { describe, it, expect } from "vitest";
import { screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AttendeesAndInvitationsSection } from "../components/AttendeesAndInvitationsSection";
import { renderWithConfig, mockFetch } from "./test-utils";

const emptyStatsRoute = { url: "/invitations/stats", body: { totalInvited: 0, accepted: 0, pending: 0, expired: 0, cancelled: 0, byInviter: [] } };
const emptyInvitationsRoute = { url: "/invitations", body: { invitations: [] } };

function sale(id: string, grossAmount: number, buyer: { id: string; name: string } | null, buyerEmail: string) {
    return {
        id,
        createdAt: "2026-12-07T18:42:00.000Z",
        eventId: "evt-1",
        buyer,
        buyerEmail,
        grossAmount,
        ownerNetPayout: grossAmount - 300,
        platformFee: 100,
        stripeFees: 200,
        stripeTaxFee: 0,
        refundStatus: "NONE",
        payoutStatus: "ESCROW",
        currency: "EUR",
        eligibleForPayoutAt: null,
        scheduledPayoutAt: null,
        paidOutAt: null,
        transaction: { id: `txn-${id}`, status: "COMPLETED", totalAmount: grossAmount, currency: "EUR" },
    };
}

const tomas = { id: "u-tomas", name: "Tomás Ribeiro", usertag: "tomas", email: "tomas@ribeiro.pt" };
const marta = { id: "u-marta", name: "Marta Lopes", usertag: "marta", email: "marta@lopes.pt" };
const wine = { id: "tier-wine", name: "Wine included" };
const noWine = { id: "tier-nowine", name: "Without wine" };

const tomasOwn = { id: "att-t1", status: "APPROVED", name: tomas.name, email: tomas.email, user: tomas, saleId: "s-t1", tier: wine };
const tomasGuest = {
    id: "att-t2", status: "APPROVED", name: "Rui", email: null, companion: true,
    purchaserUserId: tomas.id, purchaserEmail: tomas.email, saleId: "s-t2", tier: noWine,
};
const martaOwn = { id: "att-m1", status: "APPROVED", name: marta.name, email: marta.email, user: marta, saleId: "s-m1", tier: wine };

const sales = [
    sale("s-t1", 6500, { id: tomas.id, name: tomas.name }, tomas.email),
    sale("s-t2", 5000, { id: tomas.id, name: tomas.name }, tomas.email),
    sale("s-m1", 6500, { id: marta.id, name: marta.name }, marta.email),
];

function render(attendees: any[], salesList: any[] = sales) {
    mockFetch([emptyStatsRoute, emptyInvitationsRoute, { url: /\/sales/, body: { sales: salesList } }]);
    renderWithConfig(
        <AttendeesAndInvitationsSection
            event={{ id: "evt-1", slug: "evt-1", requiresApproval: false, price: 5000, currency: "EUR", refundPolicy: null, tiers: [wine, noWine], attendees }}
            communityTag="c" isPublished={true} isPast={false} />,
    );
}

describe("AttendeesAndInvitationsSection: by buyer", () => {
    it("shows a buyer with two tickets as one closed row with the count and total, and opens to each ticket", async () => {
        const user = userEvent.setup();
        render([tomasOwn, tomasGuest, martaOwn]);

        const group = await screen.findByTestId("buyer-group");
        const head = within(group).getAllByRole("button")[0]!;
        expect(head).toHaveTextContent("Tomás Ribeiro");
        expect(head).toHaveTextContent("2 tickets");
        expect(head).toHaveTextContent("1 Wine included · 1 Without wine");
        await waitFor(() => expect(head).toHaveTextContent("115.00"));
        expect(head).toHaveAttribute("aria-expanded", "false");
        // Closed: the guest's own row is not on screen yet.
        expect(screen.queryByText("Rui")).not.toBeInTheDocument();

        await user.click(head);
        expect(head).toHaveAttribute("aria-expanded", "true");
        const tickets = within(screen.getByTestId("buyer-tickets"));
        expect(tickets.getByText("Rui")).toBeInTheDocument();
        expect(tickets.getByText(/Bought by/)).toBeInTheDocument();

        await user.click(head);
        expect(screen.queryByTestId("buyer-tickets")).not.toBeInTheDocument();
    });

    it("keeps a one-ticket buyer as a plain row, and counts tickets and buyers in the headline", async () => {
        render([tomasOwn, tomasGuest, martaOwn]);
        await screen.findByTestId("buyer-group");
        // Only Tomás is a group; Marta is her ticket's own row.
        expect(screen.getAllByTestId("buyer-group")).toHaveLength(1);
        expect(screen.getByText("Marta Lopes")).toBeInTheDocument();
        expect(screen.getByTestId("tickets-buyers")).toHaveTextContent("3 tickets · 2 buyers");
    });

    it("lists the buyer's tickets in the drawer, each refunded on its own sale", async () => {
        const user = userEvent.setup();
        render([tomasOwn, tomasGuest, martaOwn]);
        const head = within(await screen.findByTestId("buyer-group")).getAllByRole("button")[0]!;
        await waitFor(() => expect(head).toHaveTextContent("115.00"));
        await user.click(head);
        await user.click(within(screen.getByTestId("buyer-tickets")).getByText("Rui"));

        const section = within(await screen.findByTestId("attendee-tickets"));
        const lines = section.getAllByTestId("order-ticket");
        expect(lines).toHaveLength(2);
        expect(lines[0]).toHaveTextContent("Wine included");
        expect(lines[0]).toHaveTextContent("For Tomás Ribeiro");
        expect(lines[1]).toHaveTextContent("Without wine");
        expect(lines[1]).toHaveTextContent("For Rui");
        expect(lines[1]).toHaveAttribute("data-current", "true");
        // Payment became Tickets: no second money section.
        expect(screen.queryByTestId("attendee-payment")).not.toBeInTheDocument();

        await user.click(within(lines[1]!).getByRole("button", { name: /Refund .*50\.00/ }));
        expect(await screen.findByTestId("refund-modal-amount")).toHaveTextContent("50.00");
    });

    it("offers Refund both when the buyer's tickets are one order, and opens one window for both", async () => {
        const user = userEvent.setup();
        // Both of Tomás's tickets in one checkout.
        const oneOrder = sales.map((s) => s.id.startsWith("s-t") ? { ...s, transaction: { ...s.transaction, id: "txn-tomas" } } : s);
        render([tomasOwn, tomasGuest, martaOwn], oneOrder);
        const head = within(await screen.findByTestId("buyer-group")).getAllByRole("button")[0]!;
        await waitFor(() => expect(head).toHaveTextContent("115.00"));
        await user.click(head);
        await user.click(within(screen.getByTestId("buyer-tickets")).getByText("Rui"));

        const row = within(await screen.findByTestId("order-refund"));
        expect(row.getByText("Both tickets")).toBeInTheDocument();
        await user.click(row.getByRole("button", { name: /Refund both .*115\.00/ }));
        const modal = within(await screen.findByTestId("refund-order-modal"));
        expect(modal.getByText("Refund both tickets?")).toBeInTheDocument();
        expect(modal.getAllByTestId("refund-order-line")).toHaveLength(2);
        expect(modal.getByTestId("refund-order-total")).toHaveTextContent("115.00");
    });

    it("no Refund both for tickets bought in two orders", async () => {
        const user = userEvent.setup();
        render([tomasOwn, tomasGuest, martaOwn]);
        const head = within(await screen.findByTestId("buyer-group")).getAllByRole("button")[0]!;
        await waitFor(() => expect(head).toHaveTextContent("115.00"));
        await user.click(head);
        await user.click(within(screen.getByTestId("buyer-tickets")).getByText("Rui"));
        await screen.findByTestId("attendee-tickets");
        expect(screen.queryByTestId("order-refund")).not.toBeInTheDocument();
    });

    it("does not group or count buyers when nobody holds more than one ticket", async () => {
        render([tomasOwn, martaOwn]);
        await screen.findByText("Tomás Ribeiro");
        expect(screen.queryByTestId("buyer-group")).not.toBeInTheDocument();
        expect(screen.queryByTestId("tickets-buyers")).not.toBeInTheDocument();
    });
});
