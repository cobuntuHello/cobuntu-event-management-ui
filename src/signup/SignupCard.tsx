"use client";

import type { CSSProperties } from "react";
import { CalendarClock, ChevronRight, Users } from "lucide-react";
import { useEventT } from "../create-wizard/i18n";
import { PAGE_BG, pill, tone, TEXT } from "../components/manageTable";
import type { EventSignup } from "./api";
import { formatOpensAt } from "./format";

const panelStyle: CSSProperties = { background: tone(2.5), borderRadius: 14 };

/**
 * The Overview's "Sign-up opens later" card (tickets soon, board
 * TsManageOverview): shown while the event is published with nothing on sale.
 * The same panel as the Check-in card, so the Overview reads as one page:
 * what is waiting, how many people asked, and the two things to do about it.
 */
export function SignupCard({
  event,
  canOpen,
  canSeeList,
  onOpen,
  onSeeList,
}: {
  event: { timezone?: string | null; signup?: EventSignup | null };
  canOpen: boolean;
  canSeeList: boolean;
  onOpen: () => void;
  onSeeList: () => void;
}) {
  const t = useEventT("eventsUi.manageUi.signupOpens");
  const s = event.signup;
  if (!s?.opensLater) return null;
  const total = s.interest?.total ?? 0;
  const thisWeek = s.interest?.thisWeek ?? 0;
  const title = s.opensAt ? t("cardTitleDate", { date: formatOpensAt(s.opensAt, event.timezone) }) : t("cardTitle");
  const outline = pill("outline");
  const primary = pill("primary");

  return (
    <section
      data-testid="signup-card"
      className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:gap-0 sm:px-6 sm:py-[18px]"
      style={panelStyle}
      aria-label={title}
    >
      <div className="flex min-w-0 flex-1 items-center gap-4">
        <span
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
          style={{ background: PAGE_BG, boxShadow: `inset 0 0 0 1px ${tone(8)}`, color: TEXT }}
          aria-hidden="true"
        >
          <CalendarClock size={20} strokeWidth={1.75} />
        </span>
        <div className="min-w-0">
          <div className="text-[16px] font-semibold" style={{ color: TEXT }}>{title}</div>
          {!s.interestList && (
            <div className="mt-1 text-[13.5px]" style={{ color: tone(62) }}>{t("cardListOff")}</div>
          )}
        </div>
      </div>

      {s.interestList && (
        <div className="flex" data-testid="signup-card-count">
          <div className="min-w-[96px] pr-6 sm:border-l sm:px-7" style={{ borderColor: tone(8) }}>
            <div className="text-[12.5px] font-medium" style={{ color: tone(44) }}>{t("cardInterested")}</div>
            <div className="mt-1 text-[22px] font-semibold leading-tight tabular-nums" style={{ color: TEXT }}>
              {total}
              {thisWeek > 0 && <span className="ml-1.5 text-[14px] font-medium" style={{ color: tone(55) }}>{t("cardThisWeek", { count: thisWeek })}</span>}
            </div>
          </div>
        </div>
      )}

      <div className="flex shrink-0 flex-wrap gap-2.5 sm:pl-6">
        {s.interestList && canSeeList && (
          <button type="button" onClick={onSeeList} className={outline.className} style={outline.style} data-testid="signup-card-list">
            <Users size={17} strokeWidth={1.75} aria-hidden="true" />{t("seeList")}
          </button>
        )}
        {canOpen && (
          <button type="button" onClick={onOpen} className={primary.className} style={primary.style} data-testid="signup-card-open">
            {t("openSignup")}<ChevronRight size={16} aria-hidden="true" />
          </button>
        )}
      </div>
    </section>
  );
}
