/**
 * Door check-in rules (T-516): when the door is open, how tickets group by
 * buyer, and how the name search matches.
 */
import { describe, it, expect } from "vitest";
import { doorPhase, groupByBuyer, buyerKeyOfRows, matchesSearch, liveTickets, timeOf } from "../checkIn/checkInRules";

const jam = { startDate: "2026-12-22T21:00:00.000Z", endDate: "2026-12-23T01:00:00.000Z", timezone: "Europe/Lisbon" };

describe("doorPhase", () => {
    it("is 'before' until the event's own day, in its time zone", () => {
        expect(doorPhase(jam, new Date("2026-12-21T23:30:00.000Z"))).toBe("before");
    });
    it("is 'day' from midnight of the start day until the end, even past midnight", () => {
        expect(doorPhase(jam, new Date("2026-12-22T09:00:00.000Z"))).toBe("day");
        expect(doorPhase(jam, new Date("2026-12-22T22:00:00.000Z"))).toBe("day");
        expect(doorPhase(jam, new Date("2026-12-23T00:30:00.000Z"))).toBe("day");
    });
    it("is 'after' once it ended", () => {
        expect(doorPhase(jam, new Date("2026-12-23T08:00:00.000Z"))).toBe("after");
    });
    it("without an end date, the start's day is the event", () => {
        const noEnd = { startDate: jam.startDate, timezone: jam.timezone };
        expect(doorPhase(noEnd, new Date("2026-12-22T22:00:00.000Z"))).toBe("day");
        expect(doorPhase(noEnd, new Date("2026-12-23T10:00:00.000Z"))).toBe("after");
    });
    it("with no dates at all, the door never opens on its own", () => {
        expect(doorPhase({}, new Date())).toBe("before");
    });
});

describe("groupByBuyer", () => {
    it("puts a companion ticket with its buyer and counts who is in", () => {
        const rows = [
            { id: "t1", name: "Tomás Ribeiro", type: "user", user: { id: "u-t" }, email: "tomas@ribeiro.pt", checkIn: { at: "2026-12-22T21:06:00Z", by: "h", source: "LIST" as const, late: false } },
            { id: "t2", name: "Rui", companion: true, purchaserUserId: "u-t", checkIn: null },
            { id: "m1", name: "Marta Lopes", type: "user", user: { id: "u-m" }, checkIn: null },
        ];
        const groups = groupByBuyer(rows, buyerKeyOfRows(rows));
        expect(groups).toHaveLength(2);
        const tomas = groups.find((g) => g.tickets.length === 2)!;
        expect(tomas.lead.id).toBe("t1");
        expect(tomas.inCount).toBe(1);
    });

    it("finds the buyer by email when the companion carries only that, and never through a guest's stand-in id", () => {
        const rows = [
            { id: "g1", name: "Ana", type: "guest", user: { id: "g1" }, email: "ana@teja.pt", checkIn: null },
            { id: "g2", name: "Guest of Ana", companion: true, purchaserEmail: "ANA@teja.pt", checkIn: null },
            { id: "x1", name: "Someone", companion: true, purchaserUserId: "g1", checkIn: null },
        ];
        const groups = groupByBuyer(rows, buyerKeyOfRows(rows));
        expect(groups.find((g) => g.lead.id === "g1")!.tickets.map((t) => t.id)).toEqual(["g1", "g2"]);
        expect(groups).toHaveLength(2);
    });
});

describe("matchesSearch", () => {
    it("ignores accents and case, and matches the email too", () => {
        expect(matchesSearch({ name: "Gonçalo Simões" }, "goncalo")).toBe(true);
        expect(matchesSearch({ name: "Ana", email: "ana@teja.pt" }, "TEJA")).toBe(true);
        expect(matchesSearch({ name: "Ana" }, "rui")).toBe(false);
        expect(matchesSearch({ name: "Ana" }, "")).toBe(true);
    });
});

describe("liveTickets / timeOf", () => {
    it("keeps only confirmed tickets", () => {
        expect(liveTickets([{ status: "APPROVED" }, { status: "CANCELLED" }, {}, { status: "PENDING" }])).toHaveLength(2);
    });
    it("shows the time in the event's zone", () => {
        expect(timeOf("2026-12-22T21:06:00.000Z", "Europe/Lisbon")).toBe("21:06");
        expect(timeOf("2026-07-22T20:06:00.000Z", "Europe/Lisbon")).toBe("21:06");
    });
});
