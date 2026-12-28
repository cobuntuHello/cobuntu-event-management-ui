/**
 * Taking payments before the event has a date (docs/features/dateless-signup.md
 * in the backend, Release 3): the host agrees to the terms on Manage > Pricing
 * or while taking the date off, and sees the two limits once money came in.
 */
import { describe, it, expect, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithConfig, mockFetch } from "./test-utils";
import { ManageAccessProvider } from "../lib/manageAccess";
import { UndatedSalesNote } from "../signup/UndatedSalesNote";
import { DateTimeEditModal } from "../components/DateTimeEditModal";

const signup = (o: object = {}) => ({
  opensLater: false, opensAt: null, interestList: true, notifyList: true, openedAt: null,
  needsDate: true, undatedTerms: false, ...o,
});

function note(event: object, opts: { takesDonations?: boolean; capabilities?: string[] } = {}) {
  const onUpdate = vi.fn();
  const showToast = vi.fn();
  renderWithConfig(
    <ManageAccessProvider canEdit capabilities={opts.capabilities}>
      <UndatedSalesNote event={{ id: "evt-1", startDate: null, timezone: "Europe/Lisbon", ...event } as any} communityTag="fsc"
        takesDonations={opts.takesDonations ?? false} onUpdate={onUpdate} showToast={showToast} />
    </ManageAccessProvider>,
  );
  return { onUpdate, showToast };
}

describe("the note on Manage > Pricing", () => {
  it("shows every term, and sends the agreement only when the host agrees", async () => {
    const fetchMock = mockFetch([{ method: "PUT", url: "/events/evt-1", body: { ok: true } }]);
    const { onUpdate } = note({ signup: signup() });
    fireEvent.click(screen.getByTestId("undated-offer"));
    const terms = screen.getByTestId("undated-terms-window");
    for (const text of ["until the event is over", "60 days", "85 days", "7 days after", "at least 14 days from paying", "You pay the Stripe fees on these refunds", "you pay the Stripe fees"]) {
      expect(terms).toHaveTextContent(text);
    }
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("undated-agree"));
    await waitFor(() => expect(onUpdate).toHaveBeenCalled());
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ acceptUndatedTerms: true });
  });

  it("keeps the window open and says why when the server refuses", async () => {
    mockFetch([{ method: "PUT", url: "/events/evt-1", status: 403, body: { error: "Only the owner can agree" } }]);
    const { onUpdate } = note({ signup: signup() });
    fireEvent.click(screen.getByTestId("undated-offer"));
    fireEvent.click(screen.getByTestId("undated-agree"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Only the owner can agree");
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("is offered on a free event that takes donations", () => {
    note({ signup: signup({ needsDate: false }) }, { takesDonations: true });
    expect(screen.getByTestId("undated-offer")).toBeInTheDocument();
  });

  it("names both limits once money came in", () => {
    note({ signup: signup({ needsDate: false, undatedTerms: true, setDateBy: "2027-03-12T10:00:00.000Z", endBy: "2027-04-06T10:00:00.000Z" }) });
    const el = screen.getByTestId("undated-sales-note");
    expect(el).toHaveTextContent("Set the date by March 12, 2027");
    expect(el).toHaveTextContent("over by April 6, 2027");
    expect(screen.queryByTestId("undated-offer")).toBeNull();
  });

  it("before the first sale it says when the 60 days start", () => {
    note({ signup: signup({ needsDate: false, undatedTerms: true }) });
    expect(screen.getByTestId("undated-sales-note")).toHaveTextContent("Once someone pays, you have 60 days");
  });

  it("with a date set after a sale, it keeps the latest end in view", () => {
    note({ startDate: "2027-03-20T18:00:00.000Z", signup: signup({ needsDate: false, undatedTerms: true, endBy: "2027-04-06T10:00:00.000Z" }) });
    expect(screen.getByTestId("undated-sales-note")).toHaveTextContent("must be over by April 6, 2027");
  });

  it.each([
    ["a free event with no donations", { signup: signup({ needsDate: false }) }, {}],
    ["an event that always had a date", { startDate: "2027-03-20T18:00:00.000Z", signup: signup({ needsDate: false }) }, {}],
    ["a backend older than the feature", { signup: signup({ undatedTerms: undefined }) }, {}],
    ["someone who cannot agree for the seller", { signup: signup() }, { capabilities: ["pricing"] }],
  ])("says nothing on %s", (_name, event, opts) => {
    note(event, opts);
    expect(screen.queryByTestId("undated-sales-note")).toBeNull();
  });
});

describe("taking the date off an event that sells tickets", () => {
  const props = () => ({
    event: { id: "evt-1", startDate: "2027-06-01T15:00:00Z", endDate: "2027-06-01T17:00:00Z", timezone: "UTC" },
    communityTag: "fsc", onClose: vi.fn(), onSaved: vi.fn(), showToast: vi.fn(),
  });
  const puts = (m: ReturnType<typeof vi.fn>) => m.mock.calls.filter(([, i]) => i?.method === "PUT").map(([, i]) => JSON.parse(String(i.body)));

  function server(preview: unknown) {
    const m = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method !== "PUT") return new Response(JSON.stringify(preview), { status: preview ? 200 : 404 });
      return JSON.parse(String(init.body)).acceptUndatedTerms
        ? new Response("{}", { status: 200 })
        : new Response(JSON.stringify({ error: "terms", code: "UNDATED_TERMS_REQUIRED" }), { status: 400 });
    });
    vi.stubGlobal("fetch", m);
    return m;
  }

  it("asks for the terms, then saves the same change with the agreement", async () => {
    const m = server(null);
    const p = props();
    renderWithConfig(<DateTimeEditModal {...p} />);
    fireEvent.click(screen.getByRole("switch", { name: "Date to be announced" }));
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));
    fireEvent.click(await screen.findByTestId("undated-agree"));
    await waitFor(() => expect(p.onSaved).toHaveBeenCalled());
    expect(p.showToast).not.toHaveBeenCalledWith("terms");
    expect(puts(m)).toEqual([
      { startDate: null, endDate: null, timezone: "UTC" },
      { startDate: null, endDate: null, timezone: "UTC", acceptUndatedTerms: true },
    ]);
  });

  it("keeps the host's answer about emailing people", async () => {
    const m = server({ changedFields: [{ key: "dates", label: "Date" }], recipients: { total: 3, withAccount: 3, emailOnly: 0 }, email: null });
    const p = props();
    renderWithConfig(<DateTimeEditModal {...p} />);
    fireEvent.click(screen.getByRole("switch", { name: "Date to be announced" }));
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));
    fireEvent.click(await screen.findByRole("button", { name: /save and email/i }));
    fireEvent.click(await screen.findByTestId("undated-agree"));
    await waitFor(() => expect(p.onSaved).toHaveBeenCalled());
    expect(puts(m).at(-1)).toMatchObject({ startDate: null, notifyAttendees: true, acceptUndatedTerms: true });
  });

  it("a save the server refused is not reported as saved", async () => {
    server(null);
    const p = props();
    renderWithConfig(<DateTimeEditModal {...p} />);
    fireEvent.click(screen.getByRole("switch", { name: "Date to be announced" }));
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));
    await screen.findByTestId("undated-agree");
    expect(p.onSaved).not.toHaveBeenCalled();
  });
});
