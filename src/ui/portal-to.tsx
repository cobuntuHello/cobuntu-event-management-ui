"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { usePortalTarget } from "@cobuntu/management-ui-shared";

/*
 * Mounts a window, drawer or full-screen layer where the host app wants its
 * layers: the PortalContainerProvider's element, else document.body.
 *
 * The apps set no provider, so every layer lands on document.body exactly as
 * it did when these call sites hard-coded it. A site that embeds the manage
 * page in its own design (tejahouse.com) scopes the package's styles to a
 * wrapper and points the provider at a node inside it; a layer appended to
 * body would escape that wrapper and render unstyled.
 *
 * A component rather than a hook so a call site that returns
 * `createPortal(ui, document.body)` from a branch, after early returns, can
 * swap in `portalTo(ui)` without moving a hook call to the top.
 */
function PortalTo({ children }: { children: React.ReactNode }) {
  const target = usePortalTarget();
  return target ? createPortal(children, target) : null;
}

export function portalTo(node: React.ReactNode): React.ReactElement {
  return <PortalTo>{node}</PortalTo>;
}
