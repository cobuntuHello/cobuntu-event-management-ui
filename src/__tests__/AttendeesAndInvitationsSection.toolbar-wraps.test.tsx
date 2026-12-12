/**
 * The Attendees tab's list row (tabs, search, Filter, Sort) wraps.
 *
 * FSC's host, in Portuguese, beside the app's sidebar: the row went one line
 * at lg (the SCREEN's width), the search, "Filtrar" and "Ordenar: Mais
 * recentes primeiro" did not fit next to the lists, nothing could give, and
 * the whole tab grew wider than the page, cutting off the header buttons and
 * the table on the right. jsdom has no layout, so this pins the classes that
 * let the row break instead.
 */
import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";
import { AttendeesAndInvitationsSection } from "../components/AttendeesAndInvitationsSection";
import { renderWithConfig, mockFetch } from "./test-utils";

describe("Attendees list row", () => {
    it("lets the search and buttons drop to their own line instead of widening the tab", async () => {
        mockFetch([
            { url: "/invitations/stats", body: { totalInvited: 0, accepted: 0, pending: 0, expired: 0, cancelled: 0, byInviter: [] } },
            { url: "/invitations", body: { invitations: [] } },
            { url: /\/sales/, body: { sales: [] } },
        ]);
        renderWithConfig(
            <AttendeesAndInvitationsSection
                event={{ id: "evt-1", slug: "evt-1", requiresApproval: false, price: 0, currency: "EUR", tiers: [],
                    attendees: [{ id: "a1", status: "APPROVED", name: "Hugo", email: "h@x.pt" }] }}
                communityTag="c" isPublished={true} isPast={false} />,
        );
        const search = await screen.findByRole("searchbox");
        const right = search.closest("label")!.parentElement!;
        const row = right.parentElement!;
        expect(right.className).toMatch(/\bsm:flex-wrap\b/);
        expect(right.className).toMatch(/\bmin-w-0\b/);
        expect(right.className).toMatch(/\bmax-w-full\b/);
        expect(row.className).toMatch(/\blg:flex-wrap\b/);
    });
});
