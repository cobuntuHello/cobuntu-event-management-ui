import { describe, it, expect, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";
import { AgendaView } from "../page/views/AgendaView";
import { EventActivityTab } from "../components/activity/EventActivityTab";
import { renderWithConfig, mockFetch } from "./test-utils";

/**
 * Agenda and Activity use the shared standard header and the shared option-B
 * empty card (EmptyState from management-ui-shared), with the approved copy.
 * The card carries no button: Agenda's "Add item" stays in the header, where
 * it also sits once the agenda has items.
 */

beforeEach(() => {
    (globalThis as any).IntersectionObserver = class {
        observe() {}
        disconnect() {}
        unobserve() {}
        takeRecords() { return []; }
    };
});

describe("Agenda tab, empty", () => {
    const event = { id: "evt-1", startDate: "2026-12-01T18:00:00.000Z", endDate: "2026-12-01T22:00:00.000Z" };

    it("shows the shared empty card with the approved copy, and Add item in the header", async () => {
        mockFetch([{ url: /\/agenda$/, body: [] }]);
        renderWithConfig(<AgendaView event={event} communityTag="c" eventId="evt-1" showToast={() => {}} />);

        const empty = await screen.findByTestId("manage-empty-state");
        expect(within(empty).getByText("No agenda yet")).toBeInTheDocument();
        expect(within(empty).getByText("Add the sessions, breaks and activities attendees will see on the event page.")).toBeInTheDocument();
        expect(within(empty).queryByRole("button")).not.toBeInTheDocument();

        const header = screen.getByTestId("manage-section-header");
        expect(within(header).getByText("Agenda")).toBeInTheDocument();
        expect(within(header).getByRole("button", { name: "Add item" })).toBeInTheDocument();
    });
});

describe("Activity tab, empty", () => {
    it("shows the shared empty card with the approved copy under the standard header", async () => {
        mockFetch([{ url: /\/activity/, body: { entries: [], nextCursor: null } }]);
        renderWithConfig(<EventActivityTab event={{ id: "evt-1" }} communityTag="c" />);

        const empty = await screen.findByTestId("manage-empty-state");
        expect(within(empty).getByText("Nothing has happened yet")).toBeInTheDocument();
        expect(within(empty).getByText("Registrations, edits and messages show up here, newest first.")).toBeInTheDocument();
        expect(within(screen.getByTestId("manage-section-header")).getByText("Activity")).toBeInTheDocument();
    });
});
