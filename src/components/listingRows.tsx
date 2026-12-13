"use client";

import * as React from "react";

export interface ListingRow {
  id: string;
  name: string;
  isOwner: boolean;
}

/**
 * The communities that carry the event right now (an ACTIVE listing), the
 * owning community first. Cancel event, Pause listings and Delete act on every one of them,
 * so their dialogs list them by name rather than saying "all listings".
 */
export function activeListings(event: any): ListingRow[] {
  const rows: any[] = Array.isArray(event?.communities) ? event.communities : [];
  const seen = new Set<string>();
  const out: ListingRow[] = [];
  for (const c of rows) {
    if (c?.status !== "ACTIVE") continue;
    const name = typeof c?.community?.name === "string" ? c.community.name.trim() : "";
    const id = String(c?.communityId ?? c?.community?.id ?? name);
    if (!name || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name, isOwner: !!event?.communityId && c?.communityId === event.communityId });
  }
  return out.sort((a, b) => Number(b.isOwner) - Number(a.isOwner));
}

function initials(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? "") + (words[1]?.[0] ?? "")).toUpperCase() || "?";
}

/** One row per listing: the community's initials, its name, a role line and a pill. */
export function ListingRows({
  listings,
  ownerLabel,
  pill,
}: {
  listings: ListingRow[];
  ownerLabel: string;
  pill?: { text: string; bg: string; fg: string };
}) {
  return (
    <div className="emui-rows">
      {listings.map((l) => (
        <div key={l.id} className="emui-row">
          <span className="emui-av" aria-hidden="true">{initials(l.name)}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14.5px] font-semibold">{l.name}</span>
            {l.isOwner ? <span className="block text-[12.5px] text-zinc-600">{ownerLabel}</span> : null}
          </span>
          {pill ? (
            <span className="emui-pill" style={{ background: pill.bg, color: pill.fg }}>{pill.text}</span>
          ) : null}
        </div>
      ))}
    </div>
  );
}
