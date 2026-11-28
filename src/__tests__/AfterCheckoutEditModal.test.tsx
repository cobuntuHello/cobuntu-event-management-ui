/**
 * After checkout: the membership upsell is a community's offer (T-444). A
 * member's own event gets Normal confirmation and Send to a page only; the
 * drawer passes `allowUpsell` from the event read's `viewerCanUseUpsell`.
 */
import { describe, it, expect, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AfterCheckoutEditModal } from "../components/AfterCheckoutEditModal";
import { renderWithConfig, mockFetch } from "./test-utils";

const baseEvent = (overrides: Record<string, unknown> = {}) => ({
    id: "evt-1",
    afterCheckoutMode: "NATIVE",
    upsellSegmentId: null,
    upsellHeadline: null,
    upsellCtaLabel: null,
    postCheckoutUrl: null,
    ...overrides,
});

const baseProps = (overrides: Record<string, unknown> = {}) => ({
    event: baseEvent(),
    communityTag: "pbn",
    onClose: vi.fn(),
    onSaved: vi.fn(),
    showToast: vi.fn(),
    ...overrides,
});

describe("with the upsell allowed (the default)", () => {
    it("offers all three choices and loads the tiers to promote", async () => {
        const fetchMock = mockFetch([
            { method: "GET", url: "/api/communities/pbn/segments", body: [{ id: "s1", name: "Founding" }] },
        ]);
        renderWithConfig(<AfterCheckoutEditModal {...baseProps()} />);
        expect(screen.getByRole("radio", { name: /normal confirmation/i })).toBeInTheDocument();
        expect(screen.getByRole("radio", { name: /membership upsell/i })).toBeInTheDocument();
        expect(screen.getByRole("radio", { name: /send to a page/i })).toBeInTheDocument();
        await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    });
});

describe("without the upsell (a member's own event)", () => {
    it("offers Normal confirmation and Send to a page only, and loads no tiers", () => {
        const fetchMock = mockFetch([]);
        renderWithConfig(<AfterCheckoutEditModal {...baseProps({ allowUpsell: false })} />);
        expect(screen.getByRole("radio", { name: /normal confirmation/i })).toBeChecked();
        expect(screen.getByRole("radio", { name: /send to a page/i })).toBeInTheDocument();
        expect(screen.queryByRole("radio", { name: /membership upsell/i })).toBeNull();
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("never starts on an upsell it cannot offer", () => {
        mockFetch([]);
        renderWithConfig(
            <AfterCheckoutEditModal {...baseProps({ allowUpsell: false, event: baseEvent({ afterCheckoutMode: "MEMBERSHIP_UPSELL" }) })} />,
        );
        expect(screen.getByRole("radio", { name: /normal confirmation/i })).toBeChecked();
    });

    it("saves Send to a page through the after-checkout route", async () => {
        const fetchMock = mockFetch([
            { method: "PUT", url: "/api/communities/pbn/events/evt-1/after-checkout", body: {} },
        ]);
        const p = baseProps({ allowUpsell: false });
        renderWithConfig(<AfterCheckoutEditModal {...p} />);
        await userEvent.click(screen.getByRole("radio", { name: /send to a page/i }));
        await userEvent.type(screen.getByPlaceholderText("https://your-site.com/thank-you"), "https://acme.test/thanks");
        await userEvent.click(screen.getByRole("button", { name: /save/i }));
        await waitFor(() => expect(p.onSaved).toHaveBeenCalled());
        expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
            afterCheckoutMode: "EXTERNAL",
            upsellSegmentId: null,
            upsellHeadline: null,
            upsellCtaLabel: null,
            postCheckoutUrl: "https://acme.test/thanks",
        });
    });
});
