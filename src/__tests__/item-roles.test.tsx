import React from "react";
import { describe, it, expect, vi } from "vitest";
import { screen, waitFor, within, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HostsManagementSection } from "../components/hosts/HostsManagementSection";
import { ManageAccessProvider, useCan } from "../lib/manageAccess";
import { OverviewActionCards } from "../page/sections/OverviewActionCards";
import { renderWithConfig, mockFetch } from "./test-utils";

/**
 * Item roles (backend docs/features/item-roles.md): every event has its own
 * team. The creator is the Owner; the others are a Co-host, an Editor, Door
 * and guests or a Viewer. Everyone on the team opens every tab; the role,
 * sent as `viewerCapabilities`, decides what they can change.
 */

const event = { id: "evt-1", communityId: "c-1" as string | null, createdByUserId: "u-owner", endDate: null };

const team = [
    { id: "h-owner", userId: "u-owner", role: "CREATOR", itemRole: "OWNER", user: { id: "u-owner", name: "Olga Owner", usertag: "olga" } },
    { id: "h-luisa", userId: "u-luisa", role: "CO_HOST", itemRole: "CO_HOST", user: { id: "u-luisa", name: "Luisa Filgueiras", usertag: "luisa" } },
    { id: "h-jorge", userId: "u-jorge", role: "DOOR", itemRole: "PEOPLE", user: { id: "u-jorge", name: "Jorge Bastos", usertag: "jorge" } },
];

const CO_HOST_CAPS = ["details", "publish", "pricing", "agenda", "guests", "checkin", "gifts", "affiliates", "reviews", "team", "listings"];

function withCaps(caps: string[] | null, ui: React.ReactElement) {
    return <ManageAccessProvider canEdit capabilities={caps}>{ui}</ManageAccessProvider>;
}

const row = (name: string) => screen.getByRole("button", { name: new RegExp(name) });

describe("what the viewer may change follows their role", () => {
    function Probe({ cap }: { cap: any }) {
        return <span>{useCan(cap) ? "yes" : "no"}</span>;
    }

    it("asks the role's capabilities, and read-only still wins", () => {
        const { rerender } = render(withCaps(["guests"], <Probe cap="guests" />));
        expect(screen.getByText("yes")).toBeInTheDocument();
        rerender(withCaps(["guests"], <Probe cap="pricing" />));
        expect(screen.getByText("no")).toBeInTheDocument();
        rerender(<ManageAccessProvider canEdit={false} capabilities={["guests"]}><Probe cap="guests" /></ManageAccessProvider>);
        expect(screen.getByText("no")).toBeInTheDocument();
    });

    it("an older API that sends no capabilities keeps today's behaviour", () => {
        render(withCaps(null, <Probe cap="team" />));
        expect(screen.getByText("yes")).toBeInTheDocument();
    });

    it("Delete is the Owner's alone; Cancel event is not the Editor's", () => {
        const noop = () => {};
        render(
            <OverviewActionCards
                isPublished={false} isEventPast={false} isEventLive={false} hasPaidAttendees={false}
                roleCan={{ publish: false, delete: false }}
                onShare={noop} onEdit={noop} onDuplicate={noop} onCancel={noop} onReopen={noop} onDelete={noop}
                groupChatExists={false} onGroupChat={noop} onPrivateHire={noop} onEventAddons={noop}
            />,
        );
        expect(screen.getByRole("button", { name: /delete/i })).toBeDisabled();
        expect(screen.getByRole("button", { name: /^cancel event/i })).toBeDisabled();
    });
});

describe("the Hosts tab with roles", () => {
    it("lists each person with their role", async () => {
        mockFetch([{ url: "/hosts", body: team }, { url: "/attendees", body: [] }]);
        renderWithConfig(withCaps(CO_HOST_CAPS, <HostsManagementSection event={event} communityTag="fsc" canManage />));
        await waitFor(() => expect(row("Jorge Bastos")).toBeInTheDocument());
        expect(within(row("Olga Owner")).getByText("Owner")).toBeInTheDocument();
        expect(within(row("Luisa Filgueiras")).getByText("Co-host")).toBeInTheDocument();
        expect(within(row("Jorge Bastos")).getByText("Door and guests")).toBeInTheDocument();
    });

    it("a Co-host changes someone's role, sees what it can change, and can undo it", async () => {
        const calls: Array<{ url: string; body: any }> = [];
        mockFetch([
            { url: "/hosts", body: team },
            { url: "/attendees", body: [] },
            { method: "PATCH", url: /\/hosts\/u-jorge$/, bodyFn: (init) => { calls.push({ url: "u-jorge", body: JSON.parse(String(init?.body)) }); return {}; } },
        ]);
        const user = userEvent.setup();
        renderWithConfig(withCaps(CO_HOST_CAPS, <HostsManagementSection event={event} communityTag="fsc" canManage />));
        await waitFor(() => expect(row("Jorge Bastos")).toBeInTheDocument());
        await user.click(row("Jorge Bastos"));
        const panel = await screen.findByRole("dialog");

        expect(within(panel).getByRole("radio", { name: /Door and guests/ })).toBeChecked();
        await user.click(within(panel).getByRole("radio", { name: /Editor/ }));
        await waitFor(() => expect(calls[0]?.body).toEqual({ role: "EDITOR" }));

        // The panel now says what an Editor changes, and what it does not.
        expect(within(panel).getByText("Agenda")).toBeInTheDocument();
        expect(within(panel).getByText("What each role can do")).toHaveAttribute("href", expect.stringContaining("/help/roles"));

        const toastText = await screen.findByText("Jorge is now an Editor");
        const status = toastText.closest('[role="status"]') as HTMLElement;
        expect(status).not.toBeNull();
        await user.click(within(status).getByRole("button", { name: "Undo" }));
        await waitFor(() => expect(calls[1]?.body).toEqual({ role: "PEOPLE" }));
    });

    it("someone without 'team' sees the roles but cannot change them, and cannot add anyone", async () => {
        mockFetch([{ url: "/hosts", body: team }, { url: "/attendees", body: [] }]);
        const user = userEvent.setup();
        renderWithConfig(withCaps(["guests", "checkin", "gifts"], <HostsManagementSection event={event} communityTag="fsc" canManage currentUserId="u-jorge" />));
        await waitFor(() => expect(row("Luisa Filgueiras")).toBeInTheDocument());
        expect(screen.queryByRole("button", { name: "Add host" })).not.toBeInTheDocument();

        await user.click(row("Luisa Filgueiras"));
        const panel = await screen.findByRole("dialog");
        for (const r of within(panel).getAllByRole("radio")) expect(r).toBeDisabled();
        expect(within(panel).queryByRole("button", { name: /remove from hosts/i })).not.toBeInTheDocument();
    });

    it("anyone may leave the team themselves", async () => {
        mockFetch([{ url: "/hosts", body: team }, { url: "/attendees", body: [] }]);
        const user = userEvent.setup();
        renderWithConfig(withCaps(["guests", "checkin", "gifts"], <HostsManagementSection event={event} communityTag="fsc" canManage currentUserId="u-jorge" />));
        await waitFor(() => expect(row("Jorge Bastos")).toBeInTheDocument());
        await user.click(row("Jorge Bastos"));
        const panel = await screen.findByRole("dialog");
        expect(within(panel).getByRole("button", { name: /remove from hosts/i })).toBeInTheDocument();
    });

    it("the Owner's role is shown, not offered", async () => {
        mockFetch([{ url: "/hosts", body: team }, { url: "/attendees", body: [] }]);
        const user = userEvent.setup();
        renderWithConfig(withCaps(CO_HOST_CAPS, <HostsManagementSection event={event} communityTag="fsc" canManage />));
        await waitFor(() => expect(row("Olga Owner")).toBeInTheDocument());
        await user.click(row("Olga Owner"));
        const panel = await screen.findByRole("dialog");
        expect(within(panel).queryByRole("radio")).not.toBeInTheDocument();
        expect(within(panel).getByText(/owner's role can't be changed/i)).toBeInTheDocument();
        expect(within(panel).queryByRole("button", { name: /remove from hosts/i })).not.toBeInTheDocument();
    });
});
