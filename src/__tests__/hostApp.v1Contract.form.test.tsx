/**
 * THE v1 FLOW IS A SUPPORTED FLOW: the host-app contract, form side.
 *
 * TEJÁ House's host form (AvishagGaya/teja-website, components/
 * HostEventWizard.tsx `mark()`, and components/host-event.css) finds rows of
 * this form by the words and the structure pinned below, then rewords, hides
 * or decorates them. A renamed label or a row that loses its `span.flex-1`
 * silently changes a live host form, with no error anywhere. If one of these
 * fails, update the host app in the same change, then this file.
 */
import { beforeEach, describe, it, expect } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import { EventForm } from "../components/EventForm";
import { __resetStripeStatusCache } from "../components/stripe-status";
import { renderWithConfig, mockFetch } from "./test-utils";

const TIER = {
  localId: "t1", name: "General admission", description: "", price: "0", currency: "EUR",
  capacity: "", isRecurring: false, recurringInterval: "monthly" as const,
  publishedAt: new Date().toISOString(),
};

const CATEGORIES = [{ id: "cat-1", name: "Talks & Workshops", subCategories: [] }] as any;

/** The first word block of a row button, as mark() reads it: span.flex-1 > first child. */
function rowTitles(root: HTMLElement): string[] {
  return Array.from(root.querySelectorAll("button"))
    .map((b) => (b.querySelector("span.flex-1")?.firstElementChild as HTMLElement | null)?.textContent?.trim() ?? "")
    .filter(Boolean);
}

function render(page: "listing" | "commerce" | "settings", extra: Record<string, unknown> = {}) {
  return renderWithConfig(
    <EventForm communityTag="tejahouse" page={page} onChange={() => {}} categories={CATEGORIES}
      initialData={{ tiers: [TIER] } as any} {...extra} />,
  );
}

beforeEach(() => {
  __resetStripeStatusCache();
  mockFetch([{ url: /\/stripe\/connected/, body: { connected: true, chargesEnabled: true } }]);
});

describe("host-app contract: the details (listing) page", () => {
  it("draws its rows with the titles the host app matches", async () => {
    const { container } = render("listing");
    await waitFor(() => expect(rowTitles(container)).toContain("Add description"));
    const titles = rowTitles(container);
    expect(titles).toContain("Choose a category");
    expect(titles).toContain("Add tags");
  });

  it("keeps the photo box the cover slot is added to", async () => {
    const { container } = render("listing");
    await waitFor(() => expect(container.querySelector("[data-media-manager]")).not.toBeNull());
  });
});

describe("host-app contract: the pricing (commerce) page", () => {
  it("has the 'what buyers get' row under one of the titles the host app rewords", async () => {
    const { container } = render("commerce");
    await waitFor(() => expect(rowTitles(container).some((t) => t === "What buyers get" || t === "Add what buyers get")).toBe(true));
  });

  it("with eventWideRows, has the two event-wide rows the host app styles", async () => {
    render("commerce", { eventWideRows: true });
    await waitFor(() => expect(screen.getByTestId("event-form-row")).toBeTruthy());
    expect(screen.getByTestId("event-capacity-row")).toBeTruthy();
    expect(screen.getByTestId("whole-event-label").textContent).toBe("For the whole event");
  });

  it("the ticket editor labels its billing block 'Billing mode' (the host app hides it)", async () => {
    render("commerce");
    const card = await screen.findByRole("button", { name: /General admission/ });
    fireEvent.click(card);
    await waitFor(() => expect(Array.from(document.querySelectorAll("label")).some((l) => l.textContent?.trim() === "Billing mode")).toBe(true));
  });
});

describe("host-app contract: the policies (settings) page", () => {
  it("heads its blocks with the uppercase words the host app finds", async () => {
    // Refunds shows once a ticket charges, as on TEJÁ's public events.
    const { container } = renderWithConfig(
      <EventForm communityTag="tejahouse" page="settings" onChange={() => {}} categories={CATEGORIES}
        initialData={{ tiers: [{ ...TIER, price: "11" }] } as any} />,
    );
    await waitFor(() => {
      const heads = Array.from(container.querySelectorAll("p.uppercase")).map((p) => p.textContent?.trim());
      expect(heads).toContain("Attendees");
      expect(heads).toContain("Refunds");
    });
  });

  it("has the guest-list row the host app hides on a private event", async () => {
    const { container } = render("settings");
    await waitFor(() => expect(rowTitles(container)).toContain("Who can see the guest list"));
  });
});
