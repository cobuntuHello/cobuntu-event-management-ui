/**
 * A place Luma sold says so, with what was paid there. Cobuntu holds none of
 * that money, so it offers no refund and never calls the place Complimentary.
 */
import { describe, it, expect } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { AttendeesAndInvitationsSection } from "../components/AttendeesAndInvitationsSection";
import { renderWithConfig, mockFetch } from "./test-utils";

const event = {
    id: "evt-1",
    slug: "evt-1",
    requiresApproval: false,
    price: 4500,
    currency: "EUR",
    refundPolicy: null,
    attendees: [
        { id: "att-luma", userId: null, status: "APPROVED", name: "Rita", email: "rita@example.com", tier: { id: "tier-1", name: "Dinner" } },
    ],
};

describe("AttendeesAndInvitationsSection: bought on Luma", () => {
    it("names Luma and the amount, with no refund button", async () => {
        mockFetch([
            { url: "/integrations/attendee-sources", body: { sources: [{ attendanceId: "att-luma", source: "luma", amountMinor: 4500, currency: "EUR" }] } },
            { url: "/invitations/stats", body: { totalInvited: 0, accepted: 0, pending: 0, expired: 0, cancelled: 0, byInviter: [] } },
            { url: "/invitations", body: { invitations: [] } },
            { url: /\/sales/, body: { sales: [] } },
        ]);
        renderWithConfig(
            <AttendeesAndInvitationsSection event={event} communityTag="c" isPublished={true} isPast={false} />,
        );
        await waitFor(() => expect(screen.getByText(/Bought on Luma/)).toBeInTheDocument());
        expect(screen.getByText(/45\.00/)).toBeInTheDocument();
        expect(screen.queryByText(/Complimentary/)).toBeNull();
        // Open the person: their Payment section says the amount and offers no refund.
        fireEvent.click(screen.getByText("Rita"));
        await waitFor(() => expect(screen.getAllByText(/45\.00/).length).toBeGreaterThan(1));
        expect(screen.queryByRole("button", { name: /refund/i })).toBeNull();
    });

    it("says when Luma let somebody in at 0 on a ticket that costs money here", async () => {
        mockFetch([
            { url: "/integrations/attendee-sources", body: { sources: [{ attendanceId: "att-luma", source: "luma", amountMinor: 0, currency: "EUR", listPriceMinor: 6500 }] } },
            { url: "/invitations/stats", body: { totalInvited: 0, accepted: 0, pending: 0, expired: 0, cancelled: 0, byInviter: [] } },
            { url: "/invitations", body: { invitations: [] } },
            { url: /\/sales/, body: { sales: [] } },
        ]);
        renderWithConfig(
            <AttendeesAndInvitationsSection event={event} communityTag="c" isPublished={true} isPast={false} />,
        );
        await waitFor(() => expect(screen.getByTestId("luma-unpaid")).toHaveTextContent("Paid nothing on Luma. The ticket is € 65.00 here."));
    });

    it("says nothing extra for a place paid on Luma", async () => {
        mockFetch([
            { url: "/integrations/attendee-sources", body: { sources: [{ attendanceId: "att-luma", source: "luma", amountMinor: 4500, currency: "EUR", listPriceMinor: null }] } },
            { url: "/invitations/stats", body: { totalInvited: 0, accepted: 0, pending: 0, expired: 0, cancelled: 0, byInviter: [] } },
            { url: "/invitations", body: { invitations: [] } },
            { url: /\/sales/, body: { sales: [] } },
        ]);
        renderWithConfig(
            <AttendeesAndInvitationsSection event={event} communityTag="c" isPublished={true} isPast={false} />,
        );
        await waitFor(() => expect(screen.getByText(/Bought on Luma/)).toBeInTheDocument());
        expect(screen.queryByTestId("luma-unpaid")).toBeNull();
    });
});
