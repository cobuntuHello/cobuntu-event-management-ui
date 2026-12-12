/**
 * The door scanner (T-516, board 09). jsdom has no camera, so these go
 * through the typed code under the camera, which takes the same path as a
 * scanned QR.
 */
import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Scanner } from "../checkIn/Scanner";
import type { CheckInApi, ScanResult } from "../checkIn/api";
import { renderWithConfig } from "./test-utils";

const summary = { tickets: 3, checkedIn: 1, toCome: 2, startDate: null, endDate: null, ended: false };
const tomas = { attendanceId: "t1", name: "Tomás Ribeiro", tierName: "Standard", companion: false };
const rui = { attendanceId: "t2", name: "Rui", tierName: "Standard", companion: true };

function setup(scan: CheckInApi["scan"]) {
    const api = { summary: vi.fn(), checkIn: vi.fn(), undo: vi.fn(), scan: vi.fn(scan) } as unknown as CheckInApi;
    const onResult = vi.fn();
    const onTickMore = vi.fn();
    renderWithConfig(<Scanner api={api} onClose={vi.fn()} onResult={onResult} onTickMore={onTickMore} />);
    return { api, onResult, onTickMore };
}

async function typeCode(code: string) {
    const user = userEvent.setup();
    await user.type(screen.getByRole("textbox", { name: "Type the code" }), code);
    await user.click(screen.getByRole("button", { name: "Check" }));
    return user;
}

describe("Scanner", () => {
    it("says there is no camera, and a typed code checks the ticket in and offers the buyer's guest", async () => {
        const { api, onResult, onTickMore } = setup(async () => ({ result: "CHECKED_IN", ticket: tomas, checkedInAt: "2026-12-22T21:06:00Z", buyerToCome: [rui], summary }) as ScanResult);
        expect(await screen.findByTestId("door-camera-off")).toHaveTextContent("No camera here");
        const user = await typeCode("k7m2-9qxd");
        expect(api.scan).toHaveBeenCalledWith("k7m2-9qxd");
        const sheet = await screen.findByTestId("door-scan-result");
        expect(sheet).toHaveAttribute("data-result", "CHECKED_IN");
        expect(sheet).toHaveTextContent("Tomás Ribeiro is in");
        expect(onResult).toHaveBeenCalled();
        await user.click(screen.getByRole("button", { name: "Check in their guest too" }));
        expect(onTickMore).toHaveBeenCalledWith(["t2"], "Tomás Ribeiro");
    });

    it("tells a refunded ticket apart from one that is not a ticket at all", async () => {
        setup(async () => ({ result: "CANCELLED", ticket: tomas, refunded: true, summary }) as ScanResult);
        await typeCode("K7M2-9QXD");
        expect(await screen.findByTestId("door-scan-result")).toHaveTextContent("Refunded: Tomás Ribeiro");
    });

    it("never says 'not a ticket' when the request itself failed", async () => {
        setup(async () => { throw new Error("offline"); });
        await typeCode("K7M2-9QXD");
        const sheet = await screen.findByTestId("door-scan-result");
        expect(sheet).toHaveAttribute("data-result", "FAILED");
        expect(sheet).not.toHaveTextContent("Not a Cobuntu ticket");
        expect(sheet).toHaveTextContent("Could not save");
    });

    it("names the other night for a ticket of another event", async () => {
        setup(async () => ({ result: "OTHER_EVENT", event: { id: "e2", title: "Jam night, next Tuesday", startDate: "2026-12-29T21:00:00Z" }, summary }) as ScanResult);
        await typeCode("AAAA-BBBB");
        expect(await screen.findByTestId("door-scan-result")).toHaveTextContent("This ticket is for Jam night, next Tuesday");
    });
});
