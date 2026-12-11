/**
 * Refund matrix for AttendeesAndInvitationsSection, now in the attendee's
 * drawer.
 *
 * Refund moved off the row into the drawer's Payment section: the row keeps the
 * amount and nothing to press; clicking the person opens the drawer, whose last
 * Payment line is one of:
 *
 *   refund / refund-extended → a "Refund € 25.00" button (opens RefundSaleModal)
 *   closed                   → "Refund window closed", and why
 *   paid-out                 → "Paid out" and "Open Stripe" (new tab)
 *   none                     → nothing (free / comped / blocked)
 *
 * NULL refundPolicy is treated as 'default' so events that haven't opted in
 * keep the standard window.
 */

import { describe, it, expect } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AttendeesAndInvitationsSection } from "../components/AttendeesAndInvitationsSection";
import { renderWithConfig, mockFetch } from "./test-utils";

const emptyStatsRoute = { url: "/invitations/stats", body: { totalInvited: 0, accepted: 0, pending: 0, expired: 0, cancelled: 0, byInviter: [] } };
const emptyInvitationsRoute = { url: "/invitations", body: { invitations: [] } };

function baseEvent(over: Partial<any> = {}) {
    return {
        id: "evt-1",
        slug: "evt-1",
        requiresApproval: false,
        price: 2500,
        currency: "EUR",
        attendees: [
            {
                id: "att-1",
                userId: "u-buyer",
                status: "APPROVED",
                name: "Ana Buyer",
                email: "ana@example.com",
                user: { id: "u-buyer", name: "Ana Buyer", usertag: "ana", email: "ana@example.com" },
                tier: { id: "tier-1", name: "Standard" },
            },
        ],
        refundPolicy: null,
        ...over,
    };
}

function saleFor(payoutStatus: "ESCROW" | "ELIGIBLE" | "PAID" | "HOLD") {
    return {
        id: "sale-1",
        createdAt: "2026-06-17T10:00:00.000Z",
        eventId: "evt-1",
        buyer: { id: "u-buyer", name: "Ana Buyer", usertag: "ana" },
        buyerEmail: "ana@example.com",
        grossAmount: 2500,
        ownerNetPayout: 2200,
        platformFee: 100,
        stripeFees: 200,
        stripeTaxFee: 0,
        refundStatus: "NONE",
        payoutStatus,
        currency: "EUR",
        eligibleForPayoutAt: null,
        scheduledPayoutAt: null,
        paidOutAt: null,
        transaction: { id: "txn-1", status: "COMPLETED", totalAmount: 2500, currency: "EUR" },
    };
}

/** Renders the section with one sale, waits for its amount, and opens Ana's drawer. */
async function openDrawer(payoutStatus: "ESCROW" | "ELIGIBLE" | "PAID" | "HOLD", event = baseEvent()) {
    mockFetch([
        emptyStatsRoute,
        emptyInvitationsRoute,
        { url: /\/sales/, body: { sales: [saleFor(payoutStatus)] } },
    ]);
    renderWithConfig(
        <AttendeesAndInvitationsSection event={event} communityTag="c" isPublished={true} isPast={false} />,
    );
    await screen.findByText(/25\.00/);
    // The row has no Refund, whatever the sale's state.
    expect(screen.queryByRole("button", { name: /refund/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Refund window closed/)).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByText("Ana Buyer"));
    return within(await screen.findByTestId("attendee-payment"));
}

describe("AttendeesAndInvitationsSection — refund matrix, in the drawer", () => {
    it("ESCROW (any mode) → Refund button, with the amount", async () => {
        const pay = await openDrawer("ESCROW");
        expect(pay.getByRole("button", { name: /Refund .*25\.00/ })).toBeEnabled();
        expect(pay.getByText("Inside the refund window")).toBeInTheDocument();
    });

    it("HOLD (any mode) → Refund button (parked below threshold, still refundable)", async () => {
        const pay = await openDrawer("HOLD");
        expect(pay.getByRole("button", { name: /Refund .*25\.00/ })).toBeEnabled();
    });

    it("default + ELIGIBLE → Refund window closed, no button", async () => {
        const pay = await openDrawer("ELIGIBLE");
        expect(pay.getByText("Refund window closed")).toBeInTheDocument();
        expect(pay.queryByRole("button", { name: /refund/i })).not.toBeInTheDocument();
        expect(pay.queryByText("Paid out")).not.toBeInTheDocument();
    });

    it("extended + ELIGIBLE → Refund button, saying it is past the standard window", async () => {
        const pay = await openDrawer("ELIGIBLE", baseEvent({ refundPolicy: { mode: "extended", updatedAt: "", updatedByUserId: null } }));
        expect(pay.getByRole("button", { name: /Refund .*25\.00/ })).toBeEnabled();
        expect(pay.getByText("Past the standard window, still refundable")).toBeInTheDocument();
        expect(pay.queryByText("Refund window closed")).not.toBeInTheDocument();
    });

    it("PAID (any mode) → Paid out, Open Stripe in a new tab", async () => {
        const pay = await openDrawer("PAID", baseEvent({ refundPolicy: { mode: "extended", updatedAt: "", updatedByUserId: null } }));
        const link = pay.getByRole("link", { name: /Open Stripe/ });
        expect(link).toHaveAttribute("href", "https://dashboard.stripe.com/payments");
        expect(link).toHaveAttribute("target", "_blank");
        expect(pay.queryByRole("button", { name: /refund/i })).not.toBeInTheDocument();
    });

    it("NULL refundPolicy is treated as 'default' (ELIGIBLE blocked)", async () => {
        const pay = await openDrawer("ELIGIBLE", baseEvent({ refundPolicy: null }));
        expect(pay.getByText("Refund window closed")).toBeInTheDocument();
    });

    it("Refund closes the drawer and opens the refund window", async () => {
        const pay = await openDrawer("ESCROW");
        await userEvent.setup().click(pay.getByRole("button", { name: /Refund .*25\.00/ }));
        await waitFor(() => expect(screen.getByTestId("refund-modal-content")).toBeInTheDocument());
    });
});
