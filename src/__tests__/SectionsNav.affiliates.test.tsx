import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SectionsNav } from "../page/sections/SectionsNav";
import { visibleViews } from "../page/EventManagePage";

/**
 * What a person actually SEES in the strip: the redesign order, and the
 * referrals tab labelled "Affiliates" while its view id stays "referrals" (so
 * saved ?view=referrals links keep working).
 */
describe("the manage tab strip", () => {
    const allowed = visibleViews({
        event: { hosts: [{ userId: "u1" }] },
        viewerUserId: "u1",
        hasLedger: true,
        hasReferrals: true,
        hasReviews: true,
    });

    it("renders the tabs in the redesign order", () => {
        render(<SectionsNav communityTag="c" activeView="overview" onViewChange={vi.fn()} visibleViews={allowed} />);
        const labels = screen.getAllByRole("button").map((b) => b.textContent);
        expect(labels).toEqual([
            "Overview", "Communities", "Details", "Pricing", "Hosts", "Attendees", "Affiliates", "Reviews", "Agenda", "Ledger", "Activity",
        ]);
    });

    it('labels the referrals tab "Affiliates" and still selects the "referrals" view', async () => {
        const onViewChange = vi.fn();
        render(<SectionsNav communityTag="c" activeView="overview" onViewChange={onViewChange} visibleViews={allowed} />);
        expect(screen.queryByRole("button", { name: "Referrals" })).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", { name: "Affiliates" }));
        expect(onViewChange).toHaveBeenCalledWith("referrals");
    });

    it("keeps the disabled WhatsApp entry last when shown", () => {
        render(<SectionsNav communityTag="c" activeView="overview" onViewChange={vi.fn()} />);
        const buttons = screen.getAllByRole("button");
        expect(buttons[buttons.length - 1]).toBeDisabled();
        expect(buttons[buttons.length - 1].textContent).toMatch(/WhatsApp/);
    });
});
