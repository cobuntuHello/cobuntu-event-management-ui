/**
 * Door mode (T-516, board 08): one row per buyer, one tap checks in all their
 * tickets, a ticket can be ticked or undone on its own, and a failed save puts
 * the row back as it was.
 */
import { describe, it, expect, vi } from "vitest";
import { screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DoorMode } from "../checkIn/DoorMode";
import type { CheckInApi } from "../checkIn/api";
import { renderWithConfig } from "./test-utils";

const summary = { tickets: 3, checkedIn: 0, toCome: 3, startDate: null, endDate: null, ended: false };
const event = {
    id: "evt-1", name: "unrehearsed | Jam night", timezone: "Europe/Lisbon",
    attendees: [
        { id: "t1", status: "APPROVED", name: "Tomás Ribeiro", type: "user", user: { id: "u-t" }, checkIn: null },
        { id: "t2", status: "APPROVED", name: "Rui", companion: true, purchaserUserId: "u-t", purchaserEmail: "tomas@ribeiro.pt", checkIn: null },
        { id: "m1", status: "APPROVED", name: "Marta Lopes", type: "user", user: { id: "u-m" }, checkIn: null },
        { id: "x1", status: "CANCELLED", name: "Hugo Sousa", type: "user", user: { id: "u-h" }, checkIn: null },
    ],
};

function api(over: Partial<CheckInApi> = {}): CheckInApi {
    return {
        summary: vi.fn(async () => summary),
        checkIn: vi.fn(async (ids: string[]) => ({ checkedIn: ids, alreadyIn: [], at: new Date().toISOString(), summary })),
        undo: vi.fn(async (ids: string[]) => ({ undone: ids, summary })),
        scan: vi.fn(),
        ...over,
    } as CheckInApi;
}

describe("DoorMode", () => {
    it("lists buyers to come (never a cancelled ticket) and checks a buyer's two tickets in one tap", async () => {
        const a = api();
        const onClose = vi.fn();
        renderWithConfig(<DoorMode event={event} communityTag="c" onClose={onClose} api={a} />);
        expect(screen.getByTestId("door-count")).toHaveTextContent("0 of 3 checked in");
        expect(screen.getAllByTestId("door-row")).toHaveLength(2);
        expect(screen.queryByText("Hugo Sousa")).not.toBeInTheDocument();

        const user = userEvent.setup();
        const tomas = screen.getAllByTestId("door-row").find((r) => r.textContent?.includes("Tomás"))!;
        await user.click(within(tomas).getByTestId("door-tick"));
        expect(a.checkIn).toHaveBeenCalledWith(["t1", "t2"]);
        expect(screen.getByTestId("door-count")).toHaveTextContent("2 of 3 checked in");
        expect(screen.getByTestId("door-toast")).toHaveTextContent("Tomás Ribeiro is in, 2 tickets");
        // To come: Tomás left the list.
        expect(screen.getAllByTestId("door-row")).toHaveLength(1);

        await user.click(screen.getByRole("button", { name: "Close check-in" }));
        expect(onClose).toHaveBeenCalledWith(true);
    });

    it("ticks one ticket of a buyer, and Undo from the toast takes it back", async () => {
        const a = api();
        renderWithConfig(<DoorMode event={event} communityTag="c" onClose={vi.fn()} api={a} />);
        const user = userEvent.setup();
        const tomas = screen.getAllByTestId("door-row").find((r) => r.textContent?.includes("Tomás"))!;
        await user.click(within(tomas).getAllByRole("button")[0]!); // open the buyer
        const ticks = within(tomas).getAllByTestId("door-ticket-tick");
        await user.click(ticks[1]!);
        expect(a.checkIn).toHaveBeenCalledWith(["t2"]);
        expect(screen.getByTestId("door-count")).toHaveTextContent("1 of 3 checked in");

        await user.click(within(screen.getByTestId("door-toast")).getByRole("button", { name: "Undo" }));
        expect(a.undo).toHaveBeenCalledWith(["t2"]);
        expect(screen.getByTestId("door-count")).toHaveTextContent("0 of 3 checked in");
    });

    it("puts the row back and says so when the save fails", async () => {
        const a = api({ checkIn: vi.fn(async () => { throw new Error("offline"); }) });
        renderWithConfig(<DoorMode event={event} communityTag="c" onClose={vi.fn()} api={a} />);
        const user = userEvent.setup();
        const marta = screen.getAllByTestId("door-row").find((r) => r.textContent?.includes("Marta"))!;
        await user.click(within(marta).getByTestId("door-tick"));
        await waitFor(() => expect(screen.getByTestId("door-toast")).toHaveTextContent("Could not save"));
        expect(screen.getByTestId("door-count")).toHaveTextContent("0 of 3 checked in");
    });

    it("finds people by name, accents or not", async () => {
        renderWithConfig(<DoorMode event={event} communityTag="c" onClose={vi.fn()} api={api()} />);
        await userEvent.setup().type(screen.getByRole("textbox", { name: "Search by name or email" }), "tomas");
        expect(screen.getAllByTestId("door-row")).toHaveLength(1);
        expect(screen.getByTestId("door-row")).toHaveTextContent("Tomás Ribeiro");
    });
});
