import { describe, it, expect } from "vitest";
import * as React from "react";
import { useSharedRoutes, useRichTextServices } from "@cobuntu/management-ui-shared";
import { PartnerSharedRoutes } from "../client/PartnerSharedRoutes";
import { renderWithConfig } from "./test-utils";

/**
 * T-518: inside the manage page on a partner site, the shared pickers, roster
 * and editor call the partner contract; on the app nothing changes.
 */
function Probe() {
  const routes = useSharedRoutes();
  const editor = useRichTextServices();
  return (
    <div>
      <span data-testid="search">{routes?.memberSearch ?? "none"}</span>
      <span data-testid="tag">{routes ? routes.userByTag("zoe") : "none"}</span>
      <span data-testid="roster">{routes?.roster ?? "none"}</span>
      <span data-testid="images">{routes?.descriptionImages ?? "none"}</span>
      <span data-testid="editor">{editor?.uploadImage ? "upload" : "no-upload"}</span>
    </div>
  );
}

describe("PartnerSharedRoutes", () => {
  it("passes the contract's URLs on a partner site", () => {
    const { getByTestId } = renderWithConfig(
      <PartnerSharedRoutes communityTag="tejahouse" eventId="ev-1"><Probe /></PartnerSharedRoutes>,
      { config: { api: { kind: "partner", base: (tag: string) => `/api/cobuntu/${tag}` } } as any },
    );
    const m = "/api/cobuntu/tejahouse/me/events/ev-1/manage";
    expect(getByTestId("search").textContent).toBe(`${m}/people/search`);
    expect(getByTestId("tag").textContent).toBe(`${m}/people/by-tag/zoe`);
    expect(getByTestId("roster").textContent).toBe(`${m}/roster`);
    expect(getByTestId("images").textContent).toBe(`${m}/description-images`);
    expect(getByTestId("editor").textContent).toBe("upload");
  });

  it("changes nothing on the app", () => {
    const { getByTestId } = renderWithConfig(
      <PartnerSharedRoutes communityTag="tejahouse" eventId="ev-1"><Probe /></PartnerSharedRoutes>,
    );
    expect(getByTestId("search").textContent).toBe("none");
    expect(getByTestId("roster").textContent).toBe("none");
  });
});
