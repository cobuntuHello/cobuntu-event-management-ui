/**
 * Tickets soon (docs/features/tickets-soon.md in the backend): the "Sign-up
 * opens" window (wizard row + Pricing tile), the Overview card, the Open
 * sign-up window and the interest list.
 */
import { describe, it, expect, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithConfig } from "./test-utils";
import { SignupOpensWindow, fromLocalInput, toLocalInput } from "../signup/SignupOpensWindow";
import { SignupCard } from "../signup/SignupCard";
import { OpenSignupWindow } from "../signup/OpenSignupWindow";
import { InterestListWindow } from "../signup/InterestListWindow";
import { SignupApiError, choiceOf, type EventSignup, type SignupApi } from "../signup/api";

const NOW_DRAFT = { opensLater: false, opensAt: null, interestList: true };

function fakeApi(over: Partial<SignupApi> = {}): SignupApi {
  return {
    update: vi.fn(async () => ({})),
    open: vi.fn(async () => ({ opened: true, scheduledFor: null, notified: 2 })),
    preview: vi.fn(async () => ({ from: "x", subject: "Tickets for FUN #14 are on sale", html: "<p>Get tickets</p>" })),
    list: vi.fn(async () => ({ entries: [], count: 0, thisWeek: 0 })),
    ...over,
  };
}

const closed: EventSignup = { opensLater: true, opensAt: null, interestList: true, notifyList: true, openedAt: null, interest: { total: 47, thisWeek: 12 } };

describe("the Sign-up opens window", () => {
  it("reads a draft as one of three answers", () => {
    expect(choiceOf({ opensLater: false, opensAt: null })).toBe("now");
    expect(choiceOf({ opensLater: true, opensAt: null })).toBe("manual");
    expect(choiceOf({ opensLater: true, opensAt: "2027-01-01T10:00:00.000Z" })).toBe("date");
  });

  it("starts on Now; When I open it saves a closed event with the list on", async () => {
    const onSave = vi.fn();
    renderWithConfig(<SignupOpensWindow value={NOW_DRAFT} onSave={onSave} onClose={vi.fn()} />);
    expect(screen.getByTestId("signup-choice-now")).toHaveAttribute("aria-checked", "true");
    // The list switch only matters while closed.
    expect(screen.queryByTestId("signup-interest-switch")).not.toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByTestId("signup-choice-manual"));
    expect(screen.getByTestId("signup-choice-manual")).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByTestId("signup-opens-save"));
    expect(onSave).toHaveBeenCalledWith({ opensLater: true, opensAt: null, interestList: true });
  });

  it("the list can be switched off", async () => {
    const onSave = vi.fn();
    renderWithConfig(<SignupOpensWindow value={{ opensLater: true, opensAt: null, interestList: true }} onSave={onSave} onClose={vi.fn()} />);
    const user = userEvent.setup();
    await user.click(screen.getByTestId("signup-interest-switch"));
    await user.click(screen.getByTestId("signup-opens-save"));
    expect(onSave).toHaveBeenCalledWith({ opensLater: true, opensAt: null, interestList: false });
  });

  it("On a date needs a time that has not passed", async () => {
    const onSave = vi.fn();
    renderWithConfig(<SignupOpensWindow value={NOW_DRAFT} onSave={onSave} onClose={vi.fn()} />);
    const user = userEvent.setup();
    await user.click(screen.getByTestId("signup-choice-date"));
    expect(screen.getByTestId("signup-opens-save")).toBeDisabled();
    const input = screen.getByTestId("signup-opens-at") as HTMLInputElement;
    await user.type(input, toLocalInput(new Date(Date.now() - 3600_000).toISOString()));
    expect(screen.getByTestId("signup-opens-past")).toBeInTheDocument();
    expect(screen.getByTestId("signup-opens-save")).toBeDisabled();

    await user.clear(input);
    const later = toLocalInput(new Date(Date.now() + 7 * 86400_000).toISOString());
    await user.type(input, later);
    await user.click(screen.getByTestId("signup-opens-save"));
    expect(onSave).toHaveBeenCalledWith({ opensLater: true, opensAt: fromLocalInput(later), interestList: true });
  });

  it("on Manage, Now on a closed event says it opens and emails the list", () => {
    renderWithConfig(<SignupOpensWindow value={NOW_DRAFT} opening={{ listCount: 47 }} onSave={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByTestId("signup-opens-save")).toHaveTextContent("Open sign-up");
    expect(screen.getByText("Tickets go on sale now and 47 people get an email.")).toBeInTheDocument();
  });
});

describe("the Overview card", () => {
  it("is not there once sign-up is open", () => {
    renderWithConfig(<SignupCard event={{ signup: { ...closed, opensLater: false } }} canOpen canSeeList onOpen={vi.fn()} onSeeList={vi.fn()} />);
    expect(screen.queryByTestId("signup-card")).not.toBeInTheDocument();
  });

  it("shows who asked and this week's share, with both actions", async () => {
    const onOpen = vi.fn();
    const onSeeList = vi.fn();
    renderWithConfig(<SignupCard event={{ signup: closed }} canOpen canSeeList onOpen={onOpen} onSeeList={onSeeList} />);
    expect(screen.getByText("Sign-up opens later")).toBeInTheDocument();
    expect(screen.getByTestId("signup-card-count")).toHaveTextContent("47");
    expect(screen.getByTestId("signup-card-count")).toHaveTextContent("12 this week");
    const user = userEvent.setup();
    await user.click(screen.getByTestId("signup-card-list"));
    await user.click(screen.getByTestId("signup-card-open"));
    expect(onSeeList).toHaveBeenCalled();
    expect(onOpen).toHaveBeenCalled();
  });

  it("without the list: no count, and says so", () => {
    renderWithConfig(<SignupCard event={{ signup: { ...closed, interestList: false } }} canOpen canSeeList onOpen={vi.fn()} onSeeList={vi.fn()} />);
    expect(screen.queryByTestId("signup-card-count")).not.toBeInTheDocument();
    expect(screen.queryByTestId("signup-card-list")).not.toBeInTheDocument();
    expect(screen.getByText(/The interest list is off/)).toBeInTheDocument();
  });

  it("someone without pricing sees the list but cannot open sign-up", () => {
    renderWithConfig(<SignupCard event={{ signup: closed }} canOpen={false} canSeeList onOpen={vi.fn()} onSeeList={vi.fn()} />);
    expect(screen.queryByTestId("signup-card-open")).not.toBeInTheDocument();
    expect(screen.getByTestId("signup-card-list")).toBeInTheDocument();
  });
});

describe("the Open sign-up window", () => {
  it("opens now, emails the list, and shows the email first", async () => {
    const api = fakeApi();
    const onDone = vi.fn();
    renderWithConfig(<OpenSignupWindow api={api} signup={closed} onDone={onDone} onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByText("Tickets for FUN #14 are on sale")).toBeInTheDocument());
    await userEvent.setup().click(screen.getByTestId("open-signup-go"));
    expect(api.open).toHaveBeenCalledWith({ at: null, notifyList: true });
    await waitFor(() => expect(onDone).toHaveBeenCalledWith("Sign-up is open. 2 people were emailed."));
  });

  it("the email can be skipped", async () => {
    const api = fakeApi({ open: vi.fn(async () => ({ opened: true, scheduledFor: null, notified: 0 })) });
    const onDone = vi.fn();
    renderWithConfig(<OpenSignupWindow api={api} signup={closed} onDone={onDone} onClose={vi.fn()} />);
    const user = userEvent.setup();
    await user.click(screen.getByTestId("open-signup-notify"));
    expect(screen.queryByTestId("open-signup-preview")).not.toBeInTheDocument();
    await user.click(screen.getByTestId("open-signup-go"));
    expect(api.open).toHaveBeenCalledWith({ at: null, notifyList: false });
    await waitFor(() => expect(onDone).toHaveBeenCalledWith("Sign-up is open"));
  });

  it("asks for a ticket when the event has none", async () => {
    const api = fakeApi({ open: vi.fn(async () => { throw new SignupApiError(409, "NO_TICKETS", "x"); }) });
    renderWithConfig(<OpenSignupWindow api={api} signup={closed} onDone={vi.fn()} onClose={vi.fn()} />);
    await userEvent.setup().click(screen.getByTestId("open-signup-go"));
    await waitFor(() => expect(screen.getByTestId("open-signup-error")).toHaveTextContent("Add a ticket first."));
  });
});

describe("the interest list", () => {
  it("lists people newest first, a name over its email", async () => {
    const api = fakeApi({
      list: vi.fn(async () => ({
        count: 2, thisWeek: 1,
        entries: [
          { email: "ana@example.pt", name: "Ana Silva", joinedAt: "2026-12-20T10:00:00.000Z", notifiedAt: null },
          { email: "bob@example.com", name: null, joinedAt: "2026-12-10T10:00:00.000Z", notifiedAt: null },
        ],
      })),
    });
    renderWithConfig(<InterestListWindow api={api} onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getAllByTestId("interest-row")).toHaveLength(2));
    expect(screen.getByText("Ana Silva")).toBeInTheDocument();
    expect(screen.getByText("ana@example.pt")).toBeInTheDocument();
    expect(screen.getByText("bob@example.com")).toBeInTheDocument();
    expect(screen.getByTestId("interest-export")).toBeInTheDocument();
  });

  it("an empty list says where the button is", async () => {
    renderWithConfig(<InterestListWindow api={fakeApi()} onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByTestId("interest-empty")).toBeInTheDocument());
    expect(screen.queryByTestId("interest-export")).not.toBeInTheDocument();
  });
});
