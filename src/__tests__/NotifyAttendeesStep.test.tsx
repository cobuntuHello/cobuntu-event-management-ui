/**
 * "Tell your attendees?" — after Save on a change people need to hear about,
 * the editor shows the real email (from the backend's preview) and saves with
 * or without sending it. Driven through the location editor: adding a
 * meeting link to an online event is the case that started it (FSC, 29 Nov
 * 2026: no way to tell 61 people the Zoom link had been added).
 */
import { NotifyAttendeesStep } from "../components/NotifyAttendeesStep";
import { describe, it, expect, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LocationEditModal } from "../components/LocationEditModal";
import { NameEditModal } from "../components/NameEditModal";
import { renderWithConfig, mockFetch, putCalls } from "./test-utils";

const LINK = "https://zoom.example/j/123";
const event = { id: "evt-1", name: "Sessão de Boas-Vindas", locations: [{ kind: "ONLINE", url: "", isPrimary: true }] };
const props = (overrides: any = {}) => ({
  event,
  communityTag: "fsc",
  onClose: vi.fn(),
  onSaved: vi.fn(),
  showToast: vi.fn(),
  ...overrides,
});

const PREVIEW = {
  changedFields: [{ key: "onlineUrl", label: "Online link" }],
  recipients: { total: 61, withAccount: 38, emailOnly: 23 },
  email: { from: "Finance Social Club <financesocialclub@cobuntu.com>", subject: "Sessão de Boas-Vindas foi atualizado", html: "<p>O que mudou</p>" },
};

async function addLinkAndSave(previewRoute: any) {
  const user = userEvent.setup();
  const fetchMock = mockFetch([
    previewRoute,
    { method: "PUT", url: "/events/evt-1", body: { ok: true } },
  ]);
  const p = props();
  renderWithConfig(<LocationEditModal {...p} />);
  await user.type(screen.getByPlaceholderText(/zoom\.us/i), LINK);
  await user.click(screen.getByRole("button", { name: /^save$/i }));
  return { user, fetchMock, p };
}

const previewOk = (body: any = PREVIEW) => ({ method: "POST", url: "/events/evt-1/update-email-preview", body });

describe("Tell your attendees?", () => {
  it("shows the real email and who gets it, and saves nothing yet", async () => {
    const { fetchMock } = await addLinkAndSave(previewOk());

    expect(await screen.findByRole("heading", { name: "Tell your attendees about the new link?" })).toBeInTheDocument();
    expect(screen.getByText("61 registered")).toBeInTheDocument();
    expect(screen.getByText(/38 with an account, 23 by email/)).toBeInTheDocument();
    expect(screen.getByText("Sessão de Boas-Vindas foi atualizado")).toBeInTheDocument();
    const frame = screen.getByTitle("The email your attendees will get") as HTMLIFrameElement;
    expect(frame.getAttribute("sandbox")).toBe("");
    expect(frame.getAttribute("srcdoc")).toContain("<p>O que mudou</p>");

    // The preview was asked with the very body the save will send.
    const previewCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/update-email-preview"))!;
    expect(JSON.parse((previewCall[1] as RequestInit).body as string).locations[0]).toMatchObject({ kind: "ONLINE", url: LINK });
    expect(putCalls(fetchMock)).toHaveLength(0);
  });

  it("Save and email: saves with notifyAttendees and says who is being emailed", async () => {
    const { user, fetchMock, p } = await addLinkAndSave(previewOk());
    await user.click(await screen.findByRole("button", { name: "Save and email 61" }));

    await waitFor(() => expect(p.onSaved).toHaveBeenCalled());
    const body = JSON.parse(putCalls(fetchMock)[0][1]!.body as string);
    expect(body.notifyAttendees).toBe(true);
    expect(body.locations[0]).toMatchObject({ kind: "ONLINE", url: LINK });
    expect(p.showToast).toHaveBeenCalledWith("Saved. Emailing 61 attendees.");
  });

  it("Save only: saves the same change without emailing", async () => {
    const { user, fetchMock, p } = await addLinkAndSave(previewOk());
    await user.click(await screen.findByRole("button", { name: "Save only" }));

    await waitFor(() => expect(p.onSaved).toHaveBeenCalled());
    const body = JSON.parse(putCalls(fetchMock)[0][1]!.body as string);
    expect(body.notifyAttendees).toBe(false);
    expect(p.showToast).toHaveBeenCalledWith("Location updated");
  });

  it("Back to editing returns to the editor with the edit kept, nothing saved", async () => {
    const { user, fetchMock } = await addLinkAndSave(previewOk());
    await user.click(await screen.findByRole("button", { name: /back to editing/i }));

    expect(screen.getByDisplayValue(LINK)).toBeInTheDocument();
    expect(putCalls(fetchMock)).toHaveLength(0);
  });

  it("nobody registered: saves straight away, as before", async () => {
    const { fetchMock, p } = await addLinkAndSave(previewOk({ ...PREVIEW, recipients: { total: 0, withAccount: 0, emailOnly: 0 }, email: null }));

    await waitFor(() => expect(p.onSaved).toHaveBeenCalled());
    expect(screen.queryByText(/Tell your attendees/)).not.toBeInTheDocument();
    const body = JSON.parse(putCalls(fetchMock)[0][1]!.body as string);
    expect(body.notifyAttendees).toBeUndefined();
  });

  it("no preview available (older backend): saves straight away, as before", async () => {
    const { fetchMock, p } = await addLinkAndSave({ method: "POST", url: "/events/evt-1/update-email-preview", status: 404, body: { error: "Route not found" } });

    await waitFor(() => expect(p.onSaved).toHaveBeenCalled());
    expect(putCalls(fetchMock)).toHaveLength(1);
    expect(p.showToast).toHaveBeenCalledWith("Location updated");
  });

  it("an email that could not be rendered still lets the host choose", async () => {
    const { user, fetchMock, p } = await addLinkAndSave(previewOk({ ...PREVIEW, email: null }));

    expect(await screen.findByText(/preview could not load/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save and email 61" }));
    await waitFor(() => expect(p.onSaved).toHaveBeenCalled());
    expect(JSON.parse(putCalls(fetchMock)[0][1]!.body as string).notifyAttendees).toBe(true);
  });

  it("asks for a change that is not the link with the general title", async () => {
    const user = userEvent.setup();
    mockFetch([
      previewOk({ ...PREVIEW, changedFields: [{ key: "name", label: "Event name" }] }),
      { method: "PUT", url: "/events/evt-1", body: { ok: true } },
    ]);
    renderWithConfig(<NameEditModal {...props()} />);
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    expect(await screen.findByRole("heading", { name: "Tell your attendees about this change?" })).toBeInTheDocument();
  });
});

describe("the first date of an event that was to be announced", () => {
  const preview = {
    changedFields: [{ key: "dateTime", label: "Date & time" }],
    recipients: { total: 3, withAccount: 2, emailOnly: 1 },
    email: null,
  };

  it("offers only Save and email: the server emails people either way", async () => {
    const onConfirm = vi.fn();
    renderWithConfig(<NotifyAttendeesStep preview={preview} saving={false} onBack={vi.fn()} onConfirm={onConfirm} alwaysEmails />);
    expect(screen.queryByRole("button", { name: "Save only" })).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Save and email 3" }));
    expect(onConfirm).toHaveBeenCalledWith(true);
  });

  it("any other change still lets the host save without emailing", () => {
    renderWithConfig(<NotifyAttendeesStep preview={preview} saving={false} onBack={vi.fn()} onConfirm={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Save only" })).toBeInTheDocument();
  });
});
