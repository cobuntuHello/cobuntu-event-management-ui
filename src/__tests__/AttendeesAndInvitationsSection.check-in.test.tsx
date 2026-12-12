/**
 * The Attendees tab's check-in (T-516, board 13), and the drawer's (board 10).
 *
 * - On the event day: Check in is the first button, "N checked in" joins the
 *   headline, and a Check-in column shows who is in, a buyer's "1 of 2 in",
 *   or a Check in button that ticks them from the table.
 * - Before the day the tab is exactly as it was.
 * - After it: the drawer says Came or Missed per ticket, with Mark came.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AttendeesAndInvitationsSection } from "../components/AttendeesAndInvitationsSection";
import { renderWithConfig, mockFetch } from "./test-utils";

const NOW = new Date("2026-12-22T21:30:00.000Z");
const day = { startDate: "2026-12-22T21:00:00.000Z", endDate: "2026-12-23T01:00:00.000Z", timezone: "Europe/Lisbon" };
const before = { startDate: "2026-12-29T21:00:00.000Z", endDate: "2026-12-30T01:00:00.000Z", timezone: "Europe/Lisbon" };
const after = { startDate: "2026-12-20T21:00:00.000Z", endDate: "2026-12-21T01:00:00.000Z", timezone: "Europe/Lisbon" };

const inAt = { at: "2026-12-22T21:06:00.000Z", by: "u-host", source: "LIST", late: false };
const tomas = { id: "u-tomas", name: "Tomás Ribeiro", usertag: "tomas", email: "tomas@ribeiro.pt" };
const attendees = [
    { id: "t1", status: "APPROVED", name: tomas.name, email: tomas.email, user: tomas, checkIn: inAt },
    { id: "t2", status: "APPROVED", name: "Rui", email: null, companion: true, purchaserUserId: tomas.id, purchaserEmail: tomas.email, checkIn: null },
    { id: "m1", status: "APPROVED", name: "Marta Lopes", email: "marta@lopes.pt", user: { id: "u-marta", name: "Marta Lopes", usertag: "marta" }, checkIn: null },
];

let posted: Array<{ url: string; body: any }> = [];
function render(dates: object, onOpenDoor = vi.fn()) {
    posted = [];
    mockFetch([
        { url: "/invitations/stats", body: { totalInvited: 0, accepted: 0, pending: 0, expired: 0, cancelled: 0, byInviter: [] } },
        { url: "/invitations", body: { invitations: [] } },
        { url: /\/sales/, body: { sales: [] } },
        { method: "POST", url: /\/check-in(\/undo)?$/, bodyFn: (init) => { const body = JSON.parse(String(init?.body)); posted.push({ url: "", body }); return { checkedIn: body.attendanceIds, alreadyIn: [], undone: body.attendanceIds, at: NOW.toISOString(), summary: {} }; } },
    ]);
    renderWithConfig(
        <AttendeesAndInvitationsSection
            event={{ id: "evt-1", slug: "evt-1", requiresApproval: false, price: 0, currency: "EUR", tiers: [], attendees, ...dates }}
            communityTag="c" isPublished={true} isPast={false}
            onCheckInClick={onOpenDoor} onCheckInChanged={vi.fn()} />,
    );
    return onOpenDoor;
}

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOW); });
afterEach(() => { vi.useRealTimers(); });

describe("Attendees tab check-in", () => {
    it("on the event day: Check in first, the count, and the column", async () => {
        const onOpenDoor = render(day);
        const button = await screen.findByTestId("attendees-check-in");
        expect(button.className).toMatch(/order-first/);
        expect(screen.getByTestId("checked-in-count")).toHaveTextContent("1 checked in");
        expect(screen.getByText("Check-in")).toBeInTheDocument();

        const cells = screen.getAllByTestId("door-cell");
        expect(cells.map((c) => c.getAttribute("data-state"))).toEqual(expect.arrayContaining(["part", "none"]));
        expect(cells.find((c) => c.getAttribute("data-state") === "part")).toHaveTextContent("1 of 2 in");

        await userEvent.setup().click(button);
        expect(onOpenDoor).toHaveBeenCalled();
    });

    it("ticks someone in from the table", async () => {
        render(day);
        const marta = (await screen.findAllByTestId("door-cell")).find((c) => c.tagName === "BUTTON")!;
        await userEvent.setup().click(marta);
        await waitFor(() => expect(posted).toEqual([{ url: "", body: { attendanceIds: ["m1"] } }]));
        await waitFor(() => expect(screen.getByTestId("checked-in-count")).toHaveTextContent("2 checked in"));
    });

    it("before the day: no column, no count, and Check in waits after Export", async () => {
        render(before);
        const button = await screen.findByTestId("attendees-check-in");
        expect(button.className).not.toMatch(/order-first/);
        expect(screen.queryByTestId("checked-in-count")).not.toBeInTheDocument();
        expect(screen.queryAllByTestId("door-cell")).toHaveLength(0);
    });

    it("after the event: the drawer says Came or Missed per ticket, and Mark came ticks the missed one", async () => {
        render(after);
        const user = userEvent.setup();
        await user.click(await screen.findByText("Marta Lopes"));
        const section = within(await screen.findByTestId("attendee-check-in"));
        const row = section.getByTestId("check-in-row");
        expect(row).toHaveTextContent("Missed");
        await user.click(section.getByRole("button", { name: "Mark came" }));
        await waitFor(() => expect(posted).toEqual([{ url: "", body: { attendanceIds: ["m1"] } }]));
        await waitFor(() => expect(section.getByTestId("check-in-row")).toHaveTextContent("Came"));
    });
});
