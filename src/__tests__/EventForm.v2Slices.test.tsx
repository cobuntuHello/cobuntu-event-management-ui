import { describe, it, expect, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { EventForm } from "../components/EventForm";
import { renderWithConfig } from "./test-utils";

/**
 * Creation wizard v2 (T-445) cuts the event form into three steps:
 *
 *   details  name, photos, date, location, description, category, tags
 *   tickets  the tickets plus who gets in (approval) and on what terms (refunds)
 *   access   who can see it, who can register, what that adds up to, and who
 *            sees the guest list and the location
 *
 * A section rendered on the wrong step, or on none, is a setting the host can
 * no longer reach while creating, so each slice is pinned here. The older
 * slices and "all" (manage drawer, admin) must be unaffected.
 */
const render = (page: "details" | "tickets" | "access" | "all") =>
  renderWithConfig(<EventForm communityTag="c-1" onChange={vi.fn()} page={page} communityName="Cobuntu" />);

describe("EventForm v2 slices", () => {
  it("tickets: approval is here, the access and privacy questions are not", async () => {
    render("tickets");
    await waitFor(() => expect(screen.getByText("Require Approval")).toBeTruthy());
    expect(screen.queryByText("Who can see the guest list")).toBeNull();
    expect(screen.queryByText("Who can see the location")).toBeNull();
    expect(screen.queryByText("What this adds up to")).toBeNull();
  });

  it("access: guest list, location and the summary are here, approval is not", async () => {
    render("access");
    await waitFor(() => expect(screen.getByText("Who can see the guest list")).toBeTruthy());
    expect(screen.getByText("Who can see the location")).toBeTruthy();
    expect(screen.getByText("What this adds up to")).toBeTruthy();
    expect(screen.queryByText("Require Approval")).toBeNull();
  });

  it("access: a listed public event adds up to open to everyone", async () => {
    render("access");
    await waitFor(() => expect(screen.getByText("Open to everyone")).toBeTruthy());
  });

  it("details: none of the ticket, approval or access sections", async () => {
    render("details");
    await waitFor(() => expect(screen.queryByText("Require Approval")).toBeNull());
    expect(screen.queryByText("Who can see the guest list")).toBeNull();
    expect(screen.queryByText("What this adds up to")).toBeNull();
  });

  it("all (manage drawer, admin): unchanged, everything and no v2 summary", async () => {
    render("all");
    await waitFor(() => expect(screen.getByText("Require Approval")).toBeTruthy());
    expect(screen.getByText("Who can see the guest list")).toBeTruthy();
    expect(screen.queryByText("What this adds up to")).toBeNull();
  });
});
