/**
 * Paid requests whose card is charged only when the host approves (backend
 * docs/features/charge-on-approval.md): what the row says, and that one order's
 * places are decided together.
 */
import { describe, it, expect } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AttendeesAndInvitationsSection } from "../components/AttendeesAndInvitationsSection";
import { renderWithConfig, mockFetch } from "./test-utils";

const place = (id: string, name: string) => ({ id, status: "PENDING", name, user: { id: `u-${id}`, name, usertag: id } });
const card = (attendanceId: string, over = {}) => ({
    attendanceId, requestId: "r1", status: "WAITING", amount: 5000, currency: "EUR", paymentDueAt: null, ...over,
});

async function openPending(requests: any, decide: any = { success: true, status: "APPROVED" }) {
    mockFetch([
        { url: /\/attendees\/[^/]+\/(approve|reject)$/, body: decide },
        { url: "/card-requests", body: requests },
        { url: "/pending-attendees", body: [place("pia", "Pia"), place("rui", "Rui"), place("eva", "Eva")] },
        { url: "/invitations", body: { invitations: [] } },
        { url: /\/sales/, body: { sales: [] } },
    ]);
    renderWithConfig(
        <AttendeesAndInvitationsSection
            event={{ id: "evt-1", slug: "evt-1", requiresApproval: true, price: 5000, currency: "EUR", attendees: [] } as any}
            communityTag="c" isPublished={true} isPast={false} />,
    );
    await userEvent.setup().click(await screen.findByRole("button", { name: /^Pending/ }));
    await screen.findByText("Pia");
}

/** The list has its own order, so the button is found from the person's row. */
function approveOf(name: string): HTMLElement {
    let row = screen.getByText(name).parentElement;
    while (row && !within(row).queryByRole("button", { name: "Approve" })) row = row.parentElement;
    return within(row!).getByRole("button", { name: "Approve" });
}

describe("requests charged on approval", () => {
    it("says what is charged if approved, and approves the whole order at once", async () => {
        await openPending([card("pia"), card("rui")]);
        expect((await screen.findAllByText("€ 50.00 if approved")).length).toBeGreaterThan(0);
        await userEvent.setup().click(approveOf("Pia"));
        await waitFor(() => expect(screen.queryByText("Pia")).not.toBeInTheDocument());
        expect(screen.queryByText("Rui")).not.toBeInTheDocument();
        expect(screen.getByText("Eva")).toBeInTheDocument();
    });

    it("keeps the place and says it waits for payment when the card fails", async () => {
        await openPending([card("pia")], { success: true, status: "PAYMENT_DUE", paymentDueAt: "2027-02-01T10:00:00.000Z" });
        await screen.findAllByText("€ 50.00 if approved");
        await userEvent.setup().click(approveOf("Pia"));
        expect((await screen.findAllByText("Approved, waiting for payment")).length).toBeGreaterThan(0);
        expect(screen.getByText("Pia")).toBeInTheDocument();
        expect(screen.getByTestId("card-payment-due")).toHaveTextContent(/place is kept until 1 Feb/);
        // Nothing left to approve on that row; the two others still can be.
        expect(screen.getAllByRole("button", { name: "Approve" })).toHaveLength(2);
        expect(screen.getAllByRole("button", { name: "Reject" })).toHaveLength(3);
    });

    it("reads as before on a server without the route", async () => {
        await openPending({ error: "nope" });
        expect(screen.queryByText(/if approved/)).not.toBeInTheDocument();
        expect(screen.getAllByRole("button", { name: "Approve" })).toHaveLength(3);
    });
});
