import { describe, it, expect, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AttendeeDetailDrawer, type AttendeePayment } from "../components/AttendeesAndInvitationsSection/AttendeeDetailDrawer";
import { refundStateOf } from "../components/AttendeesAndInvitationsSection/refundState";
import { renderWithConfig } from "./test-utils";

/**
 * The drawer's Payment section: the ticket (moved out of Contact), what they
 * paid, and the one thing the host can do about the money, or why not.
 */
const attendee = {
    id: "att-1",
    name: "Marta Lopes",
    email: "marta@lopes.pt",
    status: "APPROVED",
    tier: { id: "t-1", name: "General" },
};
const pay = (over: Partial<AttendeePayment> = {}): AttendeePayment => ({
    paid: "€ 25.00",
    paidOn: "2026-12-03T14:20:00.000Z",
    refund: "refund",
    refundAmount: "€ 25.00",
    onRefund: vi.fn(),
    ...over,
});
const draw = (payment?: AttendeePayment, a: any = attendee) =>
    renderWithConfig(<AttendeeDetailDrawer attendee={a} onClose={vi.fn()} payment={payment} />);
const section = () => within(screen.getByTestId("attendee-payment"));

describe("AttendeeDetailDrawer — Payment", () => {
    it("puts the ticket under Payment, not Contact", () => {
        draw(pay());
        expect(section().getByText("Ticket")).toBeInTheDocument();
        expect(section().getByText("General")).toBeInTheDocument();
        expect(screen.queryByText("Tier")).not.toBeInTheDocument();
    });

    it("says what they paid, with the date", () => {
        draw(pay());
        expect(section().getByText("€ 25.00")).toBeInTheDocument();
        expect(section().getByText(/· /)).toBeInTheDocument();
    });

    it("Refund closes the drawer and hands over to the consumer's refund window", async () => {
        const onRefund = vi.fn();
        const onClose = vi.fn();
        renderWithConfig(<AttendeeDetailDrawer attendee={attendee} onClose={onClose} payment={pay({ onRefund })} />);
        await userEvent.setup().click(section().getByRole("button", { name: "Refund € 25.00" }));
        expect(onRefund).toHaveBeenCalledTimes(1);
        await vi.waitFor(() => expect(onClose).toHaveBeenCalled(), { timeout: 1000 });
    });

    it("the Refund button is 44px tall (h-11), thumb-sized", () => {
        draw(pay());
        expect(section().getByRole("button", { name: /Refund/ }).className).toContain("h-11");
    });

    it("no Refund for a role that does not refund", () => {
        draw(pay({ onRefund: undefined }));
        expect(section().queryByRole("button", { name: /Refund/ })).toBeNull();
    });

    it("no Refund on a place that is not confirmed", () => {
        draw(pay(), { ...attendee, status: "CANCELLED" });
        expect(section().queryByRole("button", { name: /Refund/ })).toBeNull();
    });

    it("past the window: says so and why, nothing to press, no setting it cannot find", () => {
        draw(pay({ refund: "closed" }));
        expect(section().getByText("Refund window closed")).toBeInTheDocument();
        expect(section().getByText(/past the standard refund window/)).toBeInTheDocument();
        // Settings no longer offers Extended refunds (T-234): never send a host looking for it.
        expect(section().queryByText(/Extended refunds/)).toBeNull();
        expect(section().queryByRole("button")).toBeNull();
    });

    it("paid out: Open Stripe, in a new tab", () => {
        draw(pay({ refund: "paid-out" }));
        expect(section().getByText("Paid out")).toBeInTheDocument();
        const link = section().getByRole("link", { name: /Open Stripe/ });
        expect(link).toHaveAttribute("target", "_blank");
        expect(link).toHaveAttribute("rel", "noopener noreferrer");
    });

    it("complimentary: the word, nothing to refund", () => {
        draw(pay({ paid: "Complimentary", paidOn: null, refund: "none", refundAmount: undefined }));
        expect(section().getByText("Complimentary")).toBeInTheDocument();
        expect(section().queryByRole("button")).toBeNull();
        expect(section().queryByRole("link")).toBeNull();
    });

    it("without a payment, the ticket still shows", () => {
        draw(undefined);
        expect(section().getByText("General")).toBeInTheDocument();
    });
});

describe("refundStateOf", () => {
    const sale = (payoutStatus: string) => ({ payoutStatus });
    it.each([
        ["ESCROW", null, "refund"],
        ["HOLD", { mode: "default" }, "refund"],
        ["ELIGIBLE", null, "closed"],
        ["ELIGIBLE", { mode: "default" }, "closed"],
        ["ELIGIBLE", { mode: "extended" }, "refund-extended"],
        ["PAID", { mode: "extended" }, "paid-out"],
        ["BLOCKED", null, "none"],
    ])("%s with %j → %s", (status, policy, want) => {
        expect(refundStateOf(sale(status), policy as any)).toBe(want);
    });
    it("no sale → none", () => expect(refundStateOf(undefined, null)).toBe("none"));
});
