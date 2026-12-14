/**
 * The Overview's Check-in card (T-516, board 12): quiet before the day, the
 * live count with Scan / Start on the day, came and missed after.
 */
import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CheckInCard } from "../checkIn/CheckInCard";
import { renderWithConfig } from "./test-utils";

const inAt = (iso: string) => ({ at: iso, by: "u-host", source: "LIST", late: false });
const event = {
    id: "evt-1", name: "unrehearsed | Jam night", timezone: "Europe/Lisbon",
    startDate: "2026-12-22T21:00:00.000Z", endDate: "2026-12-23T01:00:00.000Z",
    attendees: [
        { id: "a1", status: "APPROVED", checkIn: inAt("2026-12-22T21:04:00.000Z") },
        { id: "a2", status: "APPROVED", checkIn: inAt("2026-12-22T21:40:00.000Z") },
        { id: "a3", status: "APPROVED", checkIn: null },
        { id: "a4", status: "CANCELLED", checkIn: null },
    ],
};

function render(now: string) {
    const cb = { onStart: vi.fn(), onScan: vi.fn(), onSeeWhoCame: vi.fn() };
    renderWithConfig(<CheckInCard event={event} now={new Date(now)} {...cb} />);
    return cb;
}

describe("CheckInCard", () => {
    it("before the day: one quiet Open check-in, no numbers", async () => {
        const cb = render("2026-12-20T12:00:00.000Z");
        expect(screen.queryByTestId("checkin-card-in")).not.toBeInTheDocument();
        await userEvent.setup().click(screen.getByRole("button", { name: /Open check-in/ }));
        expect(cb.onStart).toHaveBeenCalled();
    });

    it("on the day: who is in of the confirmed tickets, and both ways to start", async () => {
        const cb = render("2026-12-22T21:50:00.000Z");
        expect(screen.getByTestId("checkin-card-in")).toHaveTextContent("2");
        expect(screen.getByTestId("checkin-card-in")).toHaveTextContent("of 3");
        expect(screen.getByTestId("checkin-card-tocome")).toHaveTextContent("1");
        const user = userEvent.setup();
        await user.click(screen.getByRole("button", { name: /Scan tickets/ }));
        await user.click(screen.getByRole("button", { name: /Start check-in/ }));
        expect(cb.onScan).toHaveBeenCalled();
        expect(cb.onStart).toHaveBeenCalled();
    });

    it("after: came and missed, and a way to see who came", async () => {
        const cb = render("2026-12-23T09:00:00.000Z");
        expect(screen.getByTestId("checkin-card-came")).toHaveTextContent("2");
        expect(screen.getByTestId("checkin-card-missed")).toHaveTextContent("1");
        await userEvent.setup().click(screen.getByRole("button", { name: /See who came/ }));
        expect(cb.onSeeWhoCame).toHaveBeenCalled();
    });

    // Board 14, option B: the card wears the access grid's soft fill instead of
    // a white bordered box (which read as a loading skeleton), and the date
    // line carries a status dot only once there is something live or over.
    it("is a soft panel like the access grid, not a bordered box", () => {
        render("2026-12-22T21:50:00.000Z");
        const card = screen.getByTestId("checkin-card");
        expect(card.style.borderRadius).toBe("14px");
        expect(card.style.border).toBe("");
    });

    it("has no dot on the date line before the day", () => {
        render("2026-12-20T12:00:00.000Z");
        expect(screen.queryByTestId("checkin-card-dot")).not.toBeInTheDocument();
    });

    it("shows the green dot on the day", () => {
        render("2026-12-22T21:50:00.000Z");
        expect(screen.getByTestId("checkin-card-dot")).toHaveAttribute("data-dot", "live");
    });

    it("shows a grey dot after the event", () => {
        render("2026-12-23T09:00:00.000Z");
        expect(screen.getByTestId("checkin-card-dot")).toHaveAttribute("data-dot", "ended");
    });
});
