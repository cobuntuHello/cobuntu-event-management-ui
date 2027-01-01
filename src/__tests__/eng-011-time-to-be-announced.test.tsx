import * as React from "react";
import { afterEach, describe, it, expect, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DateTimeEditModal } from "../components/DateTimeEditModal";
import { EventTimestamps } from "../ui/event-timestamps";
import { EventCard } from "../page/sections/EventCard";
import { getEventStatus } from "../page/helpers";
import { eventWhenParts, formatEventWhen } from "../page/headerMeta";
import { CheckInCard } from "../checkIn/CheckInCard";
import { IntegrationsTab } from "../integrations/IntegrationsTab";
import { eventDraftToForm } from "../create-wizard/draftResume";
import { daysWithoutAnHour, eventDay, hasStarted } from "../shared/eventDay";
import { mockFetch, putCalls, renderWithConfig } from "./test-utils";

/**
 * [ENG-011] An event that has its day while its hour is still open.
 *
 * The server keeps it as the whole day in the event's own time zone, so its
 * start is a midnight. The rule: nothing here prints that as an hour or treats
 * it as the start. The dates below are a Lisbon summer day, which begins at
 * 23:00 UTC the day BEFORE; the tests run in UTC, so anything reading the
 * browser's clock lands on the wrong day.
 */
const noHour = {
  id: "evt-1", name: "Finance breakfast", slug: "finance-breakfast", timezone: "Europe/Lisbon",
  startDate: "2027-07-08T23:00:00.000Z", endDate: "2027-07-09T22:59:00.000Z", timeToBeAnnounced: true,
  physicalLocation: "Impact Hub", onlineUrl: null, bannerUrl: null, tags: [],
  communities: [{ status: "ACTIVE", isHidden: false }],
};
const withHour = { ...noHour, startDate: "2027-07-09T08:00:00.000Z", endDate: "2027-07-09T10:00:00.000Z", timeToBeAnnounced: false };

const pick = (name: string) => screen.getByRole("radio", { name });
const HOURS = /\d{1,2}:\d{2}/;

afterEach(() => vi.unstubAllGlobals());

describe("[ENG-011] the date box", () => {
  const moveEnd = vi.fn();
  function Box() {
    const [timeTba, setTimeTba] = React.useState(false);
    const [tba, setTba] = React.useState(false);
    return (
      <EventTimestamps
        startDate={new Date(2027, 6, 9)} endDate={new Date(2027, 6, 9)} startTime="23:45" endTime="23:50" timezone="Europe/Lisbon"
        onStartDateChange={vi.fn()} onEndDateChange={moveEnd} onStartTimeChange={vi.fn()} onEndTimeChange={vi.fn()} onTimezoneChange={vi.fn()}
        tba={tba} onTbaChange={setTba} timeTba={timeTba} onTimeTbaChange={setTimeTba}
      />
    );
  }

  it("keeps the days and hides the hours while the time comes later, and gives them back", async () => {
    const user = userEvent.setup();
    renderWithConfig(<Box />);
    expect(pick("Date and time")).toBeChecked();
    expect(screen.getByRole("button", { name: /23:45/ })).toBeInTheDocument();
    await user.click(pick("Add time later"));
    expect(screen.queryByRole("button", { name: HOURS })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /9 Jul/ })).toHaveLength(2);
    expect(screen.getByText(/People see the day and "Time to be announced"/)).toBeInTheDocument();
    await user.click(pick("Date and time"));
    expect(screen.getByRole("button", { name: /23:45/ })).toBeInTheDocument();
    expect(screen.queryByText(/People see the day/)).not.toBeInTheDocument();
  });

  it("is one choice: picking one answer takes back the other", async () => {
    const user = userEvent.setup();
    renderWithConfig(<Box />);
    await user.click(pick("Add time later"));
    await user.click(pick("Add date later"));
    expect(screen.getAllByRole("radio", { checked: true })).toEqual([pick("Add date later")]);
    expect(screen.queryByRole("button", { name: /9 Jul/ })).not.toBeInTheDocument();
    await user.click(pick("Add time later"));
    expect(screen.getAllByRole("radio", { checked: true })).toEqual([pick("Add time later")]);
    expect(screen.getAllByRole("button", { name: /9 Jul/ })).toHaveLength(2);
  });

  it("moves with the arrow keys", async () => {
    const user = userEvent.setup();
    renderWithConfig(<Box />);
    pick("Date and time").focus();
    await user.keyboard("{ArrowRight}");
    expect(pick("Add time later")).toBeChecked();
    expect(pick("Add time later")).toHaveFocus();
    await user.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(pick("Add date later")).toBeChecked();
  });

  it("is not there for a screen that does not ask for it", () => {
    renderWithConfig(
      <EventTimestamps
        startDate={new Date(2027, 6, 9)} endDate={new Date(2027, 6, 9)} startTime="09:00" endTime="10:00" timezone="UTC"
        onStartDateChange={vi.fn()} onEndDateChange={vi.fn()} onStartTimeChange={vi.fn()} onEndTimeChange={vi.fn()} onTimezoneChange={vi.fn()}
      />,
    );
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });
});

describe("[ENG-011] the edit window", () => {
  const save = async (event: Record<string, unknown>, flip: boolean) => {
    const fetch = mockFetch([{ method: "PUT", url: "/events/evt-1", body: { ok: true } }]);
    const user = userEvent.setup();
    renderWithConfig(<DateTimeEditModal event={event} communityTag="c-1" onClose={vi.fn()} onSaved={vi.fn()} showToast={vi.fn()} />);
    if (flip) await user.click(pick(event.timeToBeAnnounced ? "Date and time" : "Add time later"));
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(putCalls(fetch)).toHaveLength(1));
    return JSON.parse((putCalls(fetch)[0]![1] as RequestInit).body as string);
  };
  const lisbonDay = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(new Date(iso));

  it("taking the hour off sends the same day and the flag", async () => {
    const body = await save(withHour, true);
    expect(body).toMatchObject({ timeToBeAnnounced: true, timezone: "Europe/Lisbon" });
    expect([lisbonDay(body.startDate), lisbonDay(body.endDate)]).toEqual(["2027-07-09", "2027-07-09"]);
  });

  it("opens on the event's own day with the time still to come, and saving it keeps both", async () => {
    const body = await save(noHour, false);
    expect(body.timeToBeAnnounced).toBe(true);
    expect([lisbonDay(body.startDate), lisbonDay(body.endDate)]).toEqual(["2027-07-09", "2027-07-09"]);
  });

  it("adding the hour offers a normal time, not midnight, and says the hour is set", async () => {
    const body = await save(noHour, true);
    expect(body).toMatchObject({ startDate: "2027-07-09T14:00:00.000Z", endDate: "2027-07-09T15:00:00.000Z", timeToBeAnnounced: false });
  });

  it("an event with an hour is saved as before, with no flag", async () => {
    const body = await save(withHour, false);
    expect(body).toMatchObject({ startDate: withHour.startDate, endDate: withHour.endDate });
    expect(body).not.toHaveProperty("timeToBeAnnounced");
  });
});

describe("[ENG-011] the manage page", () => {
  const card = (event: any, over: Record<string, unknown> = {}) => renderWithConfig(
    <EventCard
      event={event} communityTag="c-1" isPublished isPast={false} isLive={false} isPaid={false} attendeeCount={0} missingRequirements={[]}
      onEditName={vi.fn()} onEditDateTime={vi.fn()} onEditLocation={vi.fn()} onEditPrice={vi.fn()} onEditSlug={vi.fn()} onEditBanner={vi.fn()} onEditTags={vi.fn()}
      {...over}
    />,
  );

  it("Details: the event's own day, and Time to be announced in place of the hours", () => {
    card(noHour);
    expect(screen.getByText("Friday, July 9")).toBeInTheDocument();
    expect(screen.getByText("Time to be announced")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(HOURS);
  });

  it("Details with an hour is unchanged", () => {
    card(withHour);
    expect(screen.getByText(/8:00 AM - 10:00 AM/)).toBeInTheDocument();
    expect(screen.queryByText("Time to be announced")).not.toBeInTheDocument();
  });

  it("is not live at midnight: only once its first day is over", () => {
    expect(hasStarted(noHour, new Date("2027-07-09T00:30:00Z"))).toBe(false);
    expect(hasStarted(noHour, new Date("2027-07-09T22:30:00Z"))).toBe(false);
    expect(hasStarted(noHour, new Date("2027-07-09T23:30:00Z"))).toBe(true);
    expect(hasStarted(withHour, new Date("2027-07-09T08:00:00Z"))).toBe(true);
    vi.useFakeTimers({ now: new Date("2027-07-09T12:00:00Z") });
    try {
      expect(getEventStatus(noHour).isLive).toBe(false);
      expect(getEventStatus({ ...withHour, startDate: "2027-07-09T11:00:00Z", endDate: "2027-07-09T13:00:00Z" }).isLive).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("the header's facts carry the days alone", () => {
    const { startDate, endDate, timezone } = noHour;
    expect(formatEventWhen(startDate, endDate, timezone, true)).toBe("Fri Jul 9");
    expect(formatEventWhen(startDate, "2027-07-10T22:59:00.000Z", timezone, true)).toBe("Fri Jul 9 – Sat Jul 10");
    expect(eventWhenParts(startDate, endDate, timezone, true)).toEqual({ month: "JUL", day: "9", primary: "Friday, July 9", secondary: null });
  });
});

describe("[ENG-011] the door", () => {
  const at = (now: string) => {
    renderWithConfig(<CheckInCard event={{ ...noHour, attendees: [{ id: "a", status: "APPROVED" }] }} now={new Date(now)} onStart={vi.fn()} onScan={vi.fn()} onSeeWhoCame={vi.fn()} />);
    return document.body.textContent ?? "";
  };
  it("before the day: the day and the tickets, no doors time", () => {
    const text = at("2027-07-05T12:00:00Z");
    expect(text).toContain("Fri 9 Jul · 1 ticket");
    expect(text).not.toMatch(HOURS);
  });
  it("opens for the whole day, with no doors time", () => {
    const text = at("2027-07-09T07:00:00Z");
    expect(text).toContain("Today · Fri 9 Jul");
    expect(text).not.toMatch(HOURS);
    expect(screen.getByTestId("checkin-card-in")).toBeInTheDocument();
  });
});

describe("[ENG-011] Luma", () => {
  it("says it is waiting for the time, and offers nothing that would be refused", async () => {
    const off = { connected: false, accountName: null, calendarName: null, status: null, entry: "none" };
    vi.stubGlobal("fetch", mockFetch([{ method: "GET", url: "/events/e1/integrations", body: {
      owner: { kind: "community", name: "House" }, viewer: { canManage: true }, event: { name: "Breakfast", started: false, published: true }, currency: "EUR",
      capacity: { limit: null, limitFrom: null, taken: 0, left: null }, cobuntu: { sold: 0, salesMinor: 0 },
      luma: { account: { accountName: "House", status: "OK", lastError: null, lastCheckedAt: null, scope: "all" }, state: "no_hour", link: null, sales: null },
      shotgun: { account: null, link: null }, calendars: { house: off, mine: off },
    } }]));
    renderWithConfig(<IntegrationsTab event={{ id: "e1" }} communityTag="house" showToast={vi.fn()} onOpenAttendees={vi.fn()} />);
    expect(await screen.findByText("Waiting for its time")).toBeInTheDocument();
    expect(screen.getByText("Luma needs a start time. Add one first.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create it on Luma" })).not.toBeInTheDocument();
  });
});

describe("[ENG-011] days and drafts", () => {
  it("sends the days picked, in the event's zone, on a day whose midnight is skipped too", () => {
    // The Azores go from 00:00 straight to 01:00 on 28 March 2027.
    const day = new Date(2027, 2, 28);
    const sent = daysWithoutAnHour(day, day, "Atlantic/Azores");
    const inAzores = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Atlantic/Azores" }).format(new Date(iso));
    expect([inAzores(sent.startDate), inAzores(sent.endDate)]).toEqual(["2027-03-28", "2027-03-28"]);
    expect(new Date(sent.endDate) > new Date(sent.startDate)).toBe(true);
  });

  it("a draft saved without an hour comes back on its day with the switch on, and no midnight as its time", () => {
    const form = eventDraftToForm({ ...noHour } as any);
    expect(form.timeTba).toBe(true);
    expect(form.startDate).toEqual(new Date(2027, 6, 9));
    expect(form).not.toHaveProperty("startTime");
    expect(eventDraftToForm({ ...withHour } as any)).toMatchObject({ startTime: "08:00", endTime: "10:00" });
  });

  it("an event with an hour keeps the exact moment it had", () => {
    expect(eventDay(withHour.startDate, withHour)).toEqual(new Date(withHour.startDate));
  });
});
