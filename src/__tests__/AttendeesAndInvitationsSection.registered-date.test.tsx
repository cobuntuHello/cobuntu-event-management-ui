/**
 * The host sees WHEN each person got their place: "Registered 12 Nov 2026"
 * on the row's subline, after the @handle or alone for a guest. The server
 * sends registeredAt to hosts only, so a row without it reads as before.
 * The date follows the host's language (pt-PT: "12 nov 2026").
 */

import * as React from "react";
import { describe, it, expect } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { AttendeesAndInvitationsSection } from "../components/AttendeesAndInvitationsSection";
import { WizardCopyProvider } from "../create-wizard/i18n";
import { formatShortDate } from "../page/helpers";
import { renderWithConfig, mockFetch } from "./test-utils";

// Midday UTC, so the calendar day is the same in any test-runner timezone.
const ISO = "2026-11-12T12:00:00.000Z";

const routes = [
    { url: "/invitations/stats", body: { totalInvited: 0, accepted: 0, pending: 0, expired: 0, cancelled: 0, byInviter: [] } },
    { url: "/invitations", body: { invitations: [] } },
    { url: /\/sales/, body: { sales: [] } },
];

const event = {
    id: "evt-1",
    slug: "evt-1",
    requiresApproval: false,
    price: 0,
    currency: "EUR",
    refundPolicy: null,
    attendees: [
        {
            id: "att-member",
            userId: "u-1",
            status: "APPROVED",
            user: { id: "u-1", name: "Ana Lopes", usertag: "ana" },
            registeredAt: ISO,
            tier: { id: "tier-1", name: "Standard" },
        },
        {
            id: "att-guest",
            userId: null,
            type: "guest",
            status: "APPROVED",
            name: "Rui Guest",
            email: "rui@example.com",
            registeredAt: ISO,
            tier: { id: "tier-1", name: "Standard" },
        },
        {
            // An older backend, or a public viewer: no registeredAt at all.
            id: "att-old",
            userId: "u-3",
            status: "APPROVED",
            user: { id: "u-3", name: "Joana Old", usertag: "joana" },
            tier: { id: "tier-1", name: "Standard" },
        },
    ],
};

function ptPT(key: string, values?: Record<string, unknown>) {
    if (key === "eventsUi.manageUi.dateLocale.locale" || key.endsWith(".dateLocale")) return "pt-PT";
    if (key === "eventsUi.manageUi.attendeesSection.registeredOn") return `Inscrito a ${values?.date}`;
    return key;
}

describe("AttendeesAndInvitationsSection: registration date", () => {
    it("shows the date after the handle, alone for a guest, and nothing without registeredAt", async () => {
        mockFetch(routes);
        renderWithConfig(
            <AttendeesAndInvitationsSection event={event} communityTag="c" isPublished={true} isPast={false} />,
        );
        await waitFor(() => expect(screen.getByText("Ana Lopes")).toBeInTheDocument());
        expect(screen.getByText("@ana · Registered 12 Nov 2026")).toBeInTheDocument();
        expect(screen.getByText("Registered 12 Nov 2026")).toBeInTheDocument();
        // Joana's row keeps just her handle.
        expect(screen.getByText("@joana")).toBeInTheDocument();
        expect(screen.queryAllByText(/Registered \d/)).toHaveLength(2);
    });

    it("writes the date in the host's language (pt-PT)", async () => {
        mockFetch(routes);
        renderWithConfig(
            <WizardCopyProvider copy={{ t: ptPT as any }}>
                <AttendeesAndInvitationsSection event={event} communityTag="c" isPublished={true} isPast={false} />
            </WizardCopyProvider>,
        );
        await waitFor(() => expect(screen.getByText("@ana · Inscrito a 12 nov 2026")).toBeInTheDocument());
        expect(screen.getByText("Inscrito a 12 nov 2026")).toBeInTheDocument();
        expect(screen.queryAllByText(/Inscrito a/)).toHaveLength(2);
    });
});

describe("formatShortDate", () => {
    function Probe({ iso }: { iso: string | null }) {
        return <p data-testid="out">{formatShortDate(iso)}</p>;
    }

    it("reads day month year in English", () => {
        render(<WizardCopyProvider><Probe iso={ISO} /></WizardCopyProvider>);
        expect(screen.getByTestId("out").textContent).toBe("12 Nov 2026");
    });

    it("reads 12 nov 2026 in pt-PT, not the all-digit 12/11/2026", () => {
        render(<WizardCopyProvider copy={{ t: ptPT as any }}><Probe iso={ISO} /></WizardCopyProvider>);
        expect(screen.getByTestId("out").textContent).toBe("12 nov 2026");
    });

    it("is empty for a missing or unreadable date", () => {
        render(<WizardCopyProvider><Probe iso={null} /><Probe iso="not a date" /></WizardCopyProvider>);
        for (const el of screen.getAllByTestId("out")) expect(el.textContent).toBe("");
    });
});
