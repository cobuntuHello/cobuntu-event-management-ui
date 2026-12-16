"use client";
import * as React from "react";
import {
  SharedRoutesProvider,
  RichTextServicesProvider,
  createRichTextServices,
  type SharedRoutes,
} from "@cobuntu/management-ui-shared";
import { useEventManageClient, useEventManagementConfig } from "../config";

/**
 * ON A PARTNER SITE, THE SHARED PICKERS AND EDITOR CALL THE CONTRACT (T-518).
 *
 * The shared package's people pickers, roster, discount codes and description
 * editor build Cobuntu app URLs unless the host routes them. Inside the manage
 * page on a partner site (config `api: { kind: "partner" }`) this passes the
 * contract's URLs from the client's table, so nothing on the page calls a
 * route the site cannot reach. On the app it renders its children untouched:
 * the app's own providers (its editor services included) stay in charge.
 */
export function usePartnerSharedRoutes(communityTag: string, eventId: string | null | undefined): SharedRoutes | null {
  const client = useEventManageClient();
  return React.useMemo(() => {
    if (client.kind !== "partner" || !eventId) return null;
    const p = { communityTag, eventId };
    return {
      memberSearch: client.url("people.search", p),
      userByTag: (usertag: string) => client.url("people.byTag", { ...p, usertag }),
      roster: client.url("community.roster", p),
      descriptionImages: client.url("editor.descriptionImage", p),
    };
  }, [client, communityTag, eventId]);
}

export function PartnerSharedRoutes({ communityTag, eventId, children }: {
  communityTag: string;
  eventId: string | null | undefined;
  children: React.ReactNode;
}) {
  const routes = usePartnerSharedRoutes(communityTag, eventId);
  const config = useEventManagementConfig();
  const authHeaders = React.useRef(config.authHeaders);
  authHeaders.current = config.authHeaders;
  const editor = React.useMemo(
    () => (routes ? createRichTextServices({ apiBaseUrl: "", headers: () => authHeaders.current(), routes }) : null),
    [routes],
  );
  if (!routes || !editor) return <>{children}</>;
  return (
    <SharedRoutesProvider routes={routes}>
      <RichTextServicesProvider value={editor}>{children}</RichTextServicesProvider>
    </SharedRoutesProvider>
  );
}
