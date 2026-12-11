import * as React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mockFetch, renderWithConfig } from "./test-utils";
import { IntegrationsTab } from "../integrations/IntegrationsTab";
import { renderActivitySentence } from "../components/activity/activitySentences";
import type { TabView } from "../integrations/api";

const account = { accountName: "House calendar", status: "OK", lastError: null, lastCheckedAt: null, scope: "chosen" as const };
const noCalendar = { connected: false, accountName: null, calendarName: null, status: null, entry: "none" as const };

const link = {
  externalId: "evt-1", url: "https://lu.ma/x", bornOn: "cobuntu" as const, coHosted: false,
  detailsPaused: false, pausedAt: null, lastSyncedAt: null, seatsLeft: null,
};

function tab(over: Partial<TabView> = {}): TabView {
  return {
    owner: { kind: "community", name: "House" },
    viewer: { canManage: true },
    event: { name: "Long Table Dinner", started: false, published: true },
    currency: "EUR",
    capacity: { limit: 30, limitFrom: "cobuntu", taken: 8, left: 22 },
    cobuntu: { sold: 8, salesMinor: 31000 },
    luma: { account: null, state: null, link: null, sales: null },
    shotgun: { account: null, link: null },
    calendars: { house: noCalendar, mine: noCalendar },
    ...over,
  };
}

const linked = tab({
  capacity: { limit: 30, limitFrom: "cobuntu", taken: 22, left: 8 },
  luma: {
    account,
    state: "linked",
    link,
    sales: {
      tickets: 14, refundedTickets: 1, salesMinor: 54000, refundedMinor: 4500, currency: "EUR",
      lines: [{ typeId: "t1", name: "Dinner", priceMinor: 4500, sold: 14, salesMinor: 54000 }],
    },
  },
});

function show(view: TabView, extra: Parameters<typeof mockFetch>[0] = []) {
  const fetch = mockFetch([...extra, { method: "GET", url: "/events/e1/integrations", body: view }]);
  vi.stubGlobal("fetch", fetch);
  renderWithConfig(<IntegrationsTab event={{ id: "e1" }} communityTag="house" showToast={vi.fn()} onOpenAttendees={vi.fn()} />);
  return fetch;
}

afterEach(() => vi.unstubAllGlobals());

describe("the Integrations tab", () => {
  it("offers the connections to somebody who manages them", async () => {
    show(tab());
    expect(await screen.findByText("Sell this event elsewhere")).toBeInTheDocument();
    // Luma, Shotgun, the house calendar and their own.
    expect(screen.getAllByRole("button", { name: "Connect" })).toHaveLength(4);
  });

  it("shows a free event with no limit as one headline, with no table repeating it", async () => {
    show(tab({ capacity: { limit: null, limitFrom: null, taken: 66, left: null }, cobuntu: { sold: 66, salesMinor: 0 } }));
    expect(await screen.findByText("66")).toBeInTheDocument();
    expect(screen.getByText("people signed up")).toBeInTheDocument();
    expect(screen.getByText("All on Cobuntu. This event has no limit on places.")).toBeInTheDocument();
    // The seat ring is what the table's colours key to; without it neither is drawn.
    expect(screen.queryByText("Sold here")).not.toBeInTheDocument();
    expect(screen.queryByText(/paid out to/i)).not.toBeInTheDocument();
  });

  it("adds Luma to the headline and splits the number by where it came from", async () => {
    show(tab({
      capacity: { limit: null, limitFrom: null, taken: 88, left: null },
      cobuntu: { sold: 66, salesMinor: 0 },
      luma: { account, state: "linked", link, sales: { tickets: 22, refundedTickets: 0, salesMinor: 0, refundedMinor: 0, currency: "EUR", lines: [] } },
    }));
    expect(await screen.findByText("88")).toBeInTheDocument();
    expect(screen.getByText("66 on Cobuntu, 22 on Luma. No limit on places.")).toBeInTheDocument();
    expect(screen.getByText("Paid to House's Luma, before fees")).toBeInTheDocument();
  });

  it("calls paid tickets sold, not sign-ups, when there is no limit", async () => {
    show(tab({ capacity: { limit: null, limitFrom: null, taken: 34, left: null }, cobuntu: { sold: 34, salesMinor: 102000 } }));
    expect(await screen.findByText("tickets sold")).toBeInTheDocument();
  });

  it("lets a co-host connect only their own calendar, and shows them no money", async () => {
    show(tab({ viewer: { canManage: false }, cobuntu: { sold: 8, salesMinor: null } }));
    expect(await screen.findByText("Not connected for this event.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Connect" })).toHaveLength(1);
    expect(screen.queryByText(/€/)).not.toBeInTheDocument();
  });

  it("opens Luma's own page with its sales, and Back returns", async () => {
    show(linked);
    await userEvent.click(await screen.findByRole("button", { name: "Open Luma on this event" }));
    expect(screen.getByText("Sales on Luma")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Update details on Luma" })).toHaveAttribute("aria-checked", "true");
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByText("On Luma")).toBeInTheDocument();
  });

  it("asks before it stops updating details", async () => {
    const fetch = show(linked, [{ method: "POST", url: "/integrations/luma/details", body: {} }]);
    await userEvent.click(await screen.findByRole("button", { name: "Open Luma on this event" }));
    await userEvent.click(screen.getByRole("switch", { name: "Update details on Luma" }));
    expect(fetch.mock.calls.some(([url]) => String(url).endsWith("/luma/details"))).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: "Stop updating" }));
    await waitFor(() => {
      const call = fetch.mock.calls.find(([url]) => String(url).endsWith("/luma/details"));
      expect(JSON.parse(String(call?.[1]?.body))).toEqual({ paused: true });
    });
  });

  it("keeps a refused key in the window and says why", async () => {
    show(tab(), [{ method: "POST", url: "/integrations/luma/connect", status: 400, body: { code: "LUMA_AUTH", error: "no" } }]);
    await userEvent.click((await screen.findAllByRole("button", { name: "Connect" }))[0]);
    const dialog = screen.getByRole("dialog");
    await userEvent.type(screen.getByLabelText("API key"), "secret-key-value");
    const buttons = screen.getAllByRole("button", { name: "Connect" });
    await userEvent.click(buttons[buttons.length - 1]);
    expect(await screen.findByRole("alert")).toHaveTextContent("Luma did not accept the API key.");
    expect(dialog).toBeInTheDocument();
  });
});

describe("Activity", () => {
  const entry = (action: string, payload: Record<string, unknown>) => ({
    id: "1", source: "EVENT_AUDIT" as const, action, createdAt: new Date().toISOString(), actor: null, payload,
  });

  it("says who signed up through Luma, with the amount when it is sent", () => {
    expect(renderActivitySentence(entry("REGISTERED", { attendeeName: "Marta", via: "luma", ticketCount: 2, amount: 9000, currency: "EUR" })).text)
      .toBe("Marta signed up through Luma · 2 tickets · €90.00");
    expect(renderActivitySentence(entry("REGISTRATION_CANCELLED", { attendeeName: "Marta", via: "luma" })).text)
      .toBe("Marta cancelled their Luma place");
  });
});
