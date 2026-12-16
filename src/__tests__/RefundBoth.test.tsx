import { describe, it, expect, vi, afterEach } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SalesUiConfigProvider } from "@cobuntu/sales-ui";
import { AttendeeDetailDrawer } from "../components/AttendeesAndInvitationsSection/AttendeeDetailDrawer";
import { RefundOrderModal } from "../components/AttendeesAndInvitationsSection/RefundOrderModal";
import { orderRefundOf } from "../components/AttendeesAndInvitationsSection/refundState";
import { renderWithConfig } from "./test-utils";

/**
 * Refund both (T-514, board 05 D/E): a buyer's tickets of one order are
 * refunded in one window, and finances sends the buyer ONE email.
 */

const sale = (id: string, over: Record<string, unknown> = {}) => ({
    id, grossAmount: 5750, currency: "EUR", payoutStatus: "ESCROW", transaction: { id: "tx-1" }, ...over,
});

describe("orderRefundOf: when Refund both is offered", () => {
    it("every ticket of one order, each refundable here: one refund, the total, no bypass inside escrow", () => {
        expect(orderRefundOf([
            { sale: sale("s1", { grossAmount: 6500 }), state: "refund" },
            { sale: sale("s2", { grossAmount: 5000 }), state: "refund" },
        ])).toEqual({ kind: "refund", saleIds: ["s1", "s2"], totalCents: 11500, currency: "EUR", bypass: false });
    });

    it("asks why when any ticket is past escrow, as the single refund does", () => {
        expect(orderRefundOf([
            { sale: sale("s1"), state: "refund" },
            { sale: sale("s2", { payoutStatus: "ELIGIBLE" }), state: "refund-extended" },
        ])).toMatchObject({ kind: "refund", bypass: true });
    });

    it("one ticket paid out: no Refund both, and the drawer says why (board E)", () => {
        expect(orderRefundOf([
            { sale: sale("s1", { payoutStatus: "PAID" }), state: "paid-out" },
            { sale: sale("s2"), state: "refund" },
        ])).toEqual({ kind: "blocked" });
    });

    it("nothing for one ticket, two orders, a ticket with no sale (Luma), or none refundable", () => {
        expect(orderRefundOf([{ sale: sale("s1"), state: "refund" }])).toBeNull();
        expect(orderRefundOf([
            { sale: sale("s1"), state: "refund" },
            { sale: sale("s2", { transaction: { id: "tx-2" } }), state: "refund" },
        ])).toBeNull();
        expect(orderRefundOf([{ sale: undefined, state: "none" }, { sale: undefined, state: "none" }])).toBeNull();
        expect(orderRefundOf([
            { sale: sale("s1", { payoutStatus: "PAID" }), state: "paid-out" },
            { sale: sale("s2", { payoutStatus: "PAID" }), state: "paid-out" },
        ])).toBeNull();
    });
});

const attendee = { id: "att-1", name: "Tomás Ribeiro", email: "tomas@ribeiro.pt", status: "APPROVED" };
const ticket = (id: string, name: string, who: string, current = false) => ({
    id, ticket: name, who, current,
    payment: { paid: "€ 57.50", refund: "refund" as const, refundAmount: "€ 57.50", onRefund: vi.fn() },
});
const tickets = [ticket("att-1", "Dinner, wine included", "For Tomás", true), ticket("att-2", "Dinner, without wine", "Guest of Tomás")];

describe("the drawer's Refund both row", () => {
    it("closes the drawer and opens the order's refund window", async () => {
        const onRefund = vi.fn();
        const onClose = vi.fn();
        renderWithConfig(<AttendeeDetailDrawer attendee={attendee} onClose={onClose} orderTickets={tickets}
            orderRefund={{ title: "Both tickets", note: "Inside the refund window", action: "Refund both € 115.00", onRefund }} />);
        const row = within(screen.getByTestId("order-refund"));
        expect(row.getByText("Both tickets")).toBeInTheDocument();
        const button = row.getByRole("button", { name: "Refund both € 115.00" });
        expect(button.className).toContain("h-11");
        await userEvent.setup().click(button);
        expect(onRefund).toHaveBeenCalledTimes(1);
        await vi.waitFor(() => expect(onClose).toHaveBeenCalled(), { timeout: 1000 });
    });

    it("without a refund, only the reason under the list", () => {
        renderWithConfig(<AttendeeDetailDrawer attendee={attendee} onClose={vi.fn()} orderTickets={tickets}
            orderRefund={{ title: "", action: "", note: "No Refund both here: one of the two can't be refunded from Cobuntu." }} />);
        expect(screen.queryByTestId("order-refund")).not.toBeInTheDocument();
        expect(screen.getByTestId("order-refund-none")).toHaveTextContent("No Refund both here");
    });
});

function renderModal(over: Partial<React.ComponentProps<typeof RefundOrderModal>> = {}, config: NonNullable<Parameters<typeof renderWithConfig>[1]>["config"] = {}) {
    const props = {
        open: true, onClose: vi.fn(), onRefunded: vi.fn(), communityTag: "pbn", eventId: "evt-1", buyerName: "Tomás",
        lines: [{ label: "Dinner, wine included", amount: "€ 65.00" }, { label: "Dinner, without wine", amount: "€ 50.00" }],
        total: "€ 115.00", saleIds: ["s1", "s2"], bypass: false, ...over,
    };
    renderWithConfig(
        <SalesUiConfigProvider config={{ apiBaseUrl: "https://api.test/api", getAuthHeaders: () => ({ Authorization: "Bearer t" }) }}>
            <RefundOrderModal {...props} />
        </SalesUiConfigProvider>,
        { config },
    );
    return props;
}

afterEach(() => { vi.unstubAllGlobals(); });

describe("the Refund both window", () => {
    it("lists each ticket and the total, as board 05 D", () => {
        renderModal();
        const modal = within(screen.getByTestId("refund-order-modal"));
        expect(modal.getByText("Refund both tickets?")).toBeInTheDocument();
        expect(modal.getByText("Tomás gets € 115.00 back and one email.")).toBeInTheDocument();
        expect(modal.getAllByTestId("refund-order-line")).toHaveLength(2);
        expect(modal.getByTestId("refund-order-total")).toHaveTextContent("€ 115.00");
        expect(modal.getByTestId("refund-order-confirm")).toHaveTextContent("Issue refund € 115.00");
    });

    it("on a partner site it refunds through the site's own event sales route", async () => {
        const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ refunds: [{}, {}] }) });
        vi.stubGlobal("fetch", fetchMock);
        renderModal({}, { api: { kind: "partner", base: () => "/api/cobuntu" } });
        const user = userEvent.setup();
        await user.type(screen.getByTestId("refund-order-reason"), "Event moved");
        await user.click(screen.getByTestId("refund-order-confirm"));
        expect(fetchMock.mock.calls[0][0]).toBe("/api/cobuntu/me/events/evt-1/manage/sales/refund-order");
    });

    it("needs a reason, then refunds the whole order in one call", async () => {
        const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ refunds: [{}, {}] }) });
        vi.stubGlobal("fetch", fetchMock);
        const props = renderModal();
        const user = userEvent.setup();
        expect(screen.getByTestId("refund-order-confirm")).toBeDisabled();
        await user.type(screen.getByTestId("refund-order-reason"), "Event moved");
        await user.click(screen.getByTestId("refund-order-confirm"));

        expect(fetchMock).toHaveBeenCalledTimes(1);
        const [url, init] = fetchMock.mock.calls[0];
        // The event package's own client: the app's community route and its auth.
        expect(url).toBe("http://api.test/api/communities/pbn/sales/refund-order");
        expect(init.method).toBe("POST");
        expect(init.headers.Authorization).toBe("Bearer test-token");
        expect(JSON.parse(init.body)).toEqual({ saleIds: ["s1", "s2"], reason: "Event moved" });
        await vi.waitFor(() => expect(props.onRefunded).toHaveBeenCalledWith(2));
        expect(props.onClose).toHaveBeenCalled();
    });

    it("past escrow it asks why, and sends it", async () => {
        const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) });
        vi.stubGlobal("fetch", fetchMock);
        renderModal({ bypass: true });
        const user = userEvent.setup();
        await user.type(screen.getByTestId("refund-order-reason"), "Event moved");
        expect(screen.getByTestId("refund-order-confirm")).toBeDisabled();
        await user.type(screen.getByTestId("refund-order-bypass-reason"), "Venue closed");
        await user.click(screen.getByTestId("refund-order-confirm"));
        expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ bypassReason: "Venue closed" });
    });

    it("a refusal refunds nothing: its message, the window stays open", async () => {
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
            ok: false, status: 409, json: async () => ({ error: "Already paid out", code: "PAID_OUT" }),
        }));
        const props = renderModal();
        const user = userEvent.setup();
        await user.type(screen.getByTestId("refund-order-reason"), "x");
        await user.click(screen.getByTestId("refund-order-confirm"));
        expect(await screen.findByTestId("refund-order-error")).toHaveTextContent("Already paid out");
        expect(props.onRefunded).not.toHaveBeenCalled();
        expect(props.onClose).not.toHaveBeenCalled();
    });

    it("Stripe failing midway: the list refreshes for the ones refunded, and says so", async () => {
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
            ok: false, status: 502,
            json: async () => ({ error: "Refunded 1 of 2 tickets. The rest failed: card_declined", code: "ORDER_PARTLY_REFUNDED", refunds: [{ saleId: "s1" }] }),
        }));
        const props = renderModal();
        const user = userEvent.setup();
        await user.type(screen.getByTestId("refund-order-reason"), "x");
        await user.click(screen.getByTestId("refund-order-confirm"));
        expect(await screen.findByTestId("refund-order-error")).toHaveTextContent("Refunded 1 of 2 tickets");
        expect(props.onRefunded).toHaveBeenCalledWith(1);
    });
});
