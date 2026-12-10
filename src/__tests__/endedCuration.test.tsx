import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, fireEvent, waitFor, renderHook } from "@testing-library/react";
import * as React from "react";
import { renderWithConfig, mockFetch, putCalls } from "./test-utils";
import { EventCard } from "../page/sections/EventCard";
import { CategoryEditModal } from "../components/CategoryEditModal";
import { ManageAccessProvider, useCanCurate } from "../lib/manageAccess";

/**
 * Dec 2026: once an event ends, what it is CALLED and how it is FILED stays
 * editable (name, description, pictures, tags, category), so a host can tidy
 * a past series. The when, where and price stay frozen. The Details card also
 * gained a Category row and lost its "Event has ended" row.
 */

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllGlobals());

const event = {
  id: "e1", name: "Tewt", slug: "tewt", physicalLocation: "Porto", onlineUrl: null, bannerUrl: null,
  startDate: "2026-11-10T18:00:00Z", endDate: "2026-11-13T12:00:00Z", tags: [],
};
const props = () => ({
  event, communityTag: "community", isPublished: true, isPast: true, isLive: false, isPaid: false, attendeeCount: 7,
  missingRequirements: [],
  onEditName: vi.fn(), onEditDateTime: vi.fn(), onEditLocation: vi.fn(), onEditPrice: vi.fn(),
  onEditSlug: vi.fn(), onEditBanner: vi.fn(), onEditTags: vi.fn(), onEditCategory: vi.fn(),
});

describe("an ended event's Details card", () => {
  it("still renames, re-tags and re-files, but never moves the date or the place", () => {
    const p = props();
    renderWithConfig(<EventCard {...p} readOnly curateReadOnly={false} category={{ label: "Workshops · Finance" }} />);
    fireEvent.click(screen.getByText("Tewt"));
    fireEvent.click(screen.getByText(/add tags/i));
    fireEvent.click(screen.getByText("Workshops · Finance"));
    fireEvent.click(screen.getByText("Porto"));
    expect(p.onEditName).toHaveBeenCalled();
    expect(p.onEditTags).toHaveBeenCalled();
    expect(p.onEditCategory).toHaveBeenCalled();
    expect(p.onEditLocation).not.toHaveBeenCalled();
  });

  it("no longer says the event has ended in a row of its own", () => {
    renderWithConfig(<EventCard {...props()} readOnly curateReadOnly={false} />);
    expect(screen.queryByText(/event has ended/i)).toBeNull();
  });

  it("shows the Category row only when the community has categories", () => {
    const { rerender } = renderWithConfig(<EventCard {...props()} category={null} />);
    expect(screen.queryByTestId("details-category")).toBeNull();
    rerender(<EventCard {...props()} category={{ label: null }} />);
    expect(screen.getByTestId("details-category").textContent).toContain("Choose a category");
  });

  it("stays fully read-only for a viewer who could never edit it", () => {
    const p = props();
    renderWithConfig(<EventCard {...p} readOnly category={{ label: "Workshops" }} />);
    fireEvent.click(screen.getByText("Tewt"));
    fireEvent.click(screen.getByText("Workshops"));
    expect(p.onEditName).not.toHaveBeenCalled();
    expect(p.onEditCategory).not.toHaveBeenCalled();
  });
});

describe("useCanCurate", () => {
  const wrap = (p: { canEdit: boolean; endedOnly?: boolean; capabilities?: string[] | null }) =>
    ({ children }: { children: React.ReactNode }) => (
      <ManageAccessProvider canEdit={p.canEdit} endedOnly={p.endedOnly} capabilities={p.capabilities ?? null}>{children}</ManageAccessProvider>
    );

  it("is open when the page is read-only only because the event ended", () => {
    expect(renderHook(useCanCurate, { wrapper: wrap({ canEdit: false, endedOnly: true }) }).result.current).toBe(true);
  });
  it("is shut for any other read-only reason", () => {
    expect(renderHook(useCanCurate, { wrapper: wrap({ canEdit: false }) }).result.current).toBe(false);
  });
  it("follows the role: no details capability, no curation", () => {
    expect(renderHook(useCanCurate, { wrapper: wrap({ canEdit: false, endedOnly: true, capabilities: ["guests"] }) }).result.current).toBe(false);
    expect(renderHook(useCanCurate, { wrapper: wrap({ canEdit: true, capabilities: ["details"] }) }).result.current).toBe(true);
  });
});

describe("CategoryEditModal", () => {
  const categories = [
    { id: "c1", name: "Workshops", subcategories: [{ id: "s1", name: "Finance" }, { id: "s2", name: "Careers" }] },
    { id: "c2", name: "Socials" },
  ];

  function open(categoryId: string | null, subCategoryId: string | null) {
    const fetchMock = mockFetch([{ method: "PUT", url: /\/api\/communities\/community\/events\/e1$/, body: { updatedEvents: [] } }]);
    vi.stubGlobal("fetch", fetchMock);
    const onSaved = vi.fn();
    renderWithConfig(
      <CategoryEditModal event={event} communityTag="community" categories={categories}
        categoryId={categoryId} subCategoryId={subCategoryId} onClose={vi.fn()} onSaved={onSaved} showToast={vi.fn()} />,
    );
    return { fetchMock, onSaved };
  }
  const body = (fetchMock: any) => JSON.parse(String(putCalls(fetchMock)[0][1]!.body));

  it("files the event under a category and sub-category", async () => {
    const { fetchMock, onSaved } = open(null, null);
    fireEvent.click(screen.getByRole("button", { name: "Workshops" }));
    fireEvent.click(screen.getByRole("button", { name: "Careers" }));
    fireEvent.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(body(fetchMock)).toEqual({ categoryId: "c1", subCategoryId: "s2" });
  });

  it("drops the sub-category when the category changes", async () => {
    const { fetchMock, onSaved } = open("c1", "s1");
    expect(screen.getByRole("button", { name: "Finance" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Socials" }));
    expect(screen.queryByRole("button", { name: "Finance" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(body(fetchMock)).toEqual({ categoryId: "c2", subCategoryId: null });
  });

  it("clears both when the picked category is tapped again", async () => {
    const { fetchMock, onSaved } = open("c1", "s1");
    fireEvent.click(screen.getByRole("button", { name: "Workshops" }));
    fireEvent.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(body(fetchMock)).toEqual({ categoryId: null, subCategoryId: null });
  });
});
