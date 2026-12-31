import * as React from "react";
import { ExternalLink, Lock, Ticket } from "lucide-react";
import { formatRelativeTime } from "../components/activity/activitySentences";
import type { CalendarView, TabPlatform, TabView } from "./api";
import { COBUNTU_LOGO, GOOGLE_CALENDAR_LOGO, LUMA_LOGO, SHOTGUN_LOGO } from "./brand";
import { money } from "./format";
import { LowerQuantity, ShotgunFigures } from "./PlatformPages";
import {
  AMBER, Btn, COBUNTU_SEATS, FREE, GREEN, GREY, INK, LINE, ListBox, Logo, MUTED, PlatformRow, RED, SOFT, SeatRing, SectionTitle, SourceRow, Status,
} from "./ui";
import { useT } from "./windowBits";

export interface OverviewActions {
  openPlatform: (p: TabPlatform) => void;
  connectLuma: () => void;
  replaceKey: () => void;
  createOnLuma: () => void;
  linkLuma: () => void;
  keepOff: () => void;
  connectShotgun: () => void;
  connectGoogle: (which: "house" | "mine") => void;
  manageUrl: string | null;
}

const failing = (status: string | null | undefined) => (status ?? "").toUpperCase() === "ERROR";

/** How full the room is, and who sold what. */
function Seats({ view }: { view: TabView }) {
  const t = useT();
  const manage = view.viewer.canManage;
  const { limit, limitFrom, left } = view.capacity;
  const lumaOn = !!view.luma.link && !view.luma.link.coHosted;
  const lumaSold = lumaOn ? view.luma.sales?.tickets ?? 0 : 0;
  const community = view.owner.kind === "community";
  const currency = view.luma.sales?.currency ?? view.currency;

  const rows: React.ReactElement[] = [
    <SourceRow
      key="cobuntu"
      color={limit != null ? COBUNTU_SEATS : undefined}
      logo={COBUNTU_LOGO}
      name={t("cobuntu")}
      hint={!manage ? t("soldHere") : community ? t("paidOutTo", { owner: view.owner.name }) : t("paidOutToYou")}
      count={view.cobuntu.sold}
      money={manage ? money(view.cobuntu.salesMinor, view.currency) : null}
    />,
  ];
  if (lumaOn) {
    rows.push(
      <SourceRow
        key="luma"
        color={limit != null ? INK : undefined}
        logo={LUMA_LOGO}
        name="Luma"
        hint={!manage ? t("soldThere") : community ? t("paidToLuma", { owner: view.owner.name }) : t("paidToYourLuma")}
        count={lumaSold}
        money={manage ? money(view.luma.sales?.salesMinor ?? 0, currency) : null}
      />,
    );
  }
  if (limit != null) {
    rows.push(
      <SourceRow
        key="free"
        color={FREE}
        icon={<Ticket />}
        name={t("stillFree")}
        hint={limitFrom === "platform" ? t("limitFromLuma") : lumaOn ? t("eitherSide") : manage ? t("sellBelow") : undefined}
        count={left ?? 0}
      />,
    );
  }

  // Nobody paid anything: people signed up, tickets were not sold.
  const free = manage && (view.cobuntu.salesMinor ?? 0) === 0 && (view.luma.sales?.salesMinor ?? 0) === 0;

  const table = (
    <div className="w-full min-w-0 [&>*+*]:border-t">
      {rows.map((r) => React.cloneElement(r as React.ReactElement<{ style?: React.CSSProperties }>, { style: { borderColor: LINE } }))}
    </div>
  );

  // A limit gives the ring something to draw; the table's swatches are its key.
  if (limit != null) {
    return (
      <div className="flex flex-col items-center gap-6 sm:flex-row sm:gap-14">
        <SeatRing
          parts={[{ n: view.cobuntu.sold, color: COBUNTU_SEATS }, { n: lumaSold, color: INK }, { n: left ?? 0, color: FREE }]}
          total={Math.max(limit, view.cobuntu.sold + lumaSold)}
          big={String(left ?? 0)}
          small={t("leftOf", { limit })}
          label={t("ringLabel", { cobuntu: view.cobuntu.sold, luma: lumaSold, left: left ?? 0, limit })}
        />
        {table}
      </div>
    );
  }

  // No limit: one headline says what the number is and where it came from.
  // Each source that sold something shows its logo, so the number is never alone.
  const total = view.cobuntu.sold + lumaSold;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-[18px]">
        <div className="flex shrink-0 items-center" aria-hidden>
          <span className="rounded-[16px] bg-white" style={{ border: "3px solid var(--mg-paper,#fff)" }}><Logo src={COBUNTU_LOGO} name="" size={58} /></span>
          {lumaOn ? (
            <span className="-ml-8 rounded-[16px] bg-white" style={{ border: "3px solid var(--mg-paper,#fff)" }}><Logo src={LUMA_LOGO} name="" size={58} /></span>
          ) : null}
        </div>
        <div className="min-w-0" style={{ color: INK }}>
          <p className="text-[40px] font-semibold leading-none tracking-tight tabular-nums">
            {total} <span className="text-[18px] font-medium tracking-normal">{t(free ? "peopleSignedUp" : "headlineSold")}</span>
          </p>
          <p className="mt-1.5 text-[14px]" style={{ color: SOFT }}>
            {lumaOn ? t("splitNoLimit", { cobuntu: view.cobuntu.sold, luma: lumaSold }) : t("allOnCobuntuNoLimit")}
          </p>
        </div>
      </div>
      {lumaOn ? table : null}
    </div>
  );
}

function Locked({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 text-[13px]" style={{ color: MUTED }}>
      <Lock aria-hidden className="h-[15px] w-[15px] shrink-0" />
      {children}
    </span>
  );
}

function LumaSection({ view, actions }: { view: TabView; actions: OverviewActions }) {
  const t = useT();
  const { account, state, link } = view.luma;
  const manage = view.viewer.canManage;
  const community = view.owner.kind === "community";
  const whose = community ? t(manage ? "accountsBelongTo" : "managedBy", { owner: view.owner.name }) : t("yourAccount");
  const locked = <Locked>{t(community ? "leadersConnect" : "ownerConnects", { owner: view.owner.name })}</Locked>;

  // An event imported from another platform is never copied across.
  if (state === "elsewhere" && !link) return null;

  if (link) {
    const checked = account?.lastCheckedAt ?? link.lastSyncedAt;
    const line = [view.event.name, checked ? t("checked", { when: formatRelativeTime(checked, new Date()) }) : null].filter(Boolean).join(" · ");
    const sales = view.luma.sales;
    const value = link.coHosted
      ? link.seatsLeft != null ? t("leftCount", { count: link.seatsLeft }) : undefined
      : [t("soldCount", { count: sales?.tickets ?? 0 }), manage ? money(sales?.salesMinor ?? 0, sales?.currency ?? view.currency) : null]
          .filter(Boolean).join(" · ");
    return (
      <div>
        <SectionTitle title={t("onLuma")} extra={whose} />
        <ListBox>
          <PlatformRow
            logo={LUMA_LOGO}
            name="Luma"
            status={
              failing(account?.status) ? <Status color={RED}>{t("statusNotSyncing")}</Status>
              : link.coHosted ? <Status color={GREY}>{t("statusViewOnly")}</Status>
              : <Status color={GREEN}>{t("statusInSync")}</Status>
            }
            line={line}
            value={value}
            onOpen={() => actions.openPlatform("luma")}
            openLabel={t("openLuma")}
          />
        </ListBox>
      </div>
    );
  }

  let status: React.ReactNode = undefined;
  let line: React.ReactNode = t("lumaPitch");
  let buttons: React.ReactNode = null;
  const create = <Btn kind="primary" onClick={actions.createOnLuma}>{t("createOnLuma")}</Btn>;
  const linkButton = <Btn onClick={actions.linkLuma}>{t("linkExisting")}</Btn>;

  if (!account) {
    if (manage) buttons = <Btn kind="primary" onClick={actions.connectLuma}>{t("connect")}</Btn>;
    else {
      line = t("notConnectedForEvent");
      buttons = locked;
    }
  } else if (failing(account.status)) {
    status = <Status color={RED}>{t("statusNotSyncing")}</Status>;
    line = t("lumaRefused");
    if (manage) buttons = <Btn kind="primary" onClick={actions.replaceKey}>{t("replaceKey")}</Btn>;
  } else if (state === "on_publish") {
    status = <Status color={AMBER}>{t("statusGoesOut")}</Status>;
    line = t("sentOnPublish");
    if (manage) buttons = <Btn onClick={actions.keepOff}>{t("keepOff")}</Btn>;
  } else if (state === "kept_off") {
    status = <Status color={GREY}>{t("statusKeptOff")}</Status>;
    line = t("onlyOnCobuntu");
    if (manage) buttons = <>{linkButton}{create}</>;
  } else if (state === "no_hour") {
    status = <Status color={AMBER}>{t("statusNoTime")}</Status>;
    line = t("noTimeForLuma");
  } else if (state === "started") {
    status = <Status color={GREY}>{t("statusNotOnEvent")}</Status>;
    line = t("alreadyStarted");
  } else {
    status = <Status color={GREY}>{t("statusNotOnEvent")}</Status>;
    line = account.accountName;
    if (manage) buttons = <>{linkButton}{create}</>;
  }

  return (
    <div>
      <SectionTitle title={t(manage ? "sellElsewhere" : "elsewhere")} extra={whose} />
      <ListBox>
        <PlatformRow logo={LUMA_LOGO} name="Luma" status={status} line={line} actions={buttons} />
      </ListBox>
    </div>
  );
}

function ShotgunSection({ view, actions }: { view: TabView; actions: OverviewActions }) {
  const t = useT();
  const { account, link } = view.shotgun;
  const manage = view.viewer.canManage;
  const whose = view.owner.kind === "community" ? t("accountsBelongTo", { owner: view.owner.name }) : t("yourAccount");

  if (link) {
    const checked = account?.lastCheckedAt ?? link.lastSyncedAt;
    return (
      <div>
        <SectionTitle title={t("onShotgun")} extra={whose} />
        <ListBox>
          <PlatformRow
            logo={SHOTGUN_LOGO}
            name="Shotgun"
            status={failing(account?.status) ? <Status color={RED}>{t("statusNotSyncing")}</Status> : <Status color={GREEN}>{t("statusInSync")}</Status>}
            line={[view.event.name, checked ? t("checked", { when: formatRelativeTime(checked, new Date()) }) : null].filter(Boolean).join(" · ")}
            value={link.seatsLeft != null ? t("leftCount", { count: link.seatsLeft }) : undefined}
            onOpen={() => actions.openPlatform("shotgun")}
            openLabel={t("openShotgun")}
          />
        </ListBox>
      </div>
    );
  }
  // Shotgun only sends nights in: once the account is connected there is
  // nothing to do with it from an event that did not come from there.
  if (account || !manage) return null;
  return (
    <div>
      <SectionTitle title={t("shotgunSection")} extra={whose} />
      <ListBox>
        <PlatformRow
          logo={SHOTGUN_LOGO}
          name="Shotgun"
          line={t("shotgunPitch")}
          actions={<Btn kind="primary" onClick={actions.connectShotgun}>{t("connect")}</Btn>}
        />
      </ListBox>
    </div>
  );
}

function CalendarRow({
  calendar, name, offLine, inWord, onConnect, locked, style,
}: {
  calendar: CalendarView;
  name: string;
  offLine: string;
  inWord: string;
  onConnect: (() => void) | null;
  locked?: React.ReactNode;
  style?: React.CSSProperties;
}) {
  const t = useT();
  const broken = calendar.connected && failing(calendar.status);
  const status = !calendar.connected ? undefined
    : broken ? <Status color={RED}>{t("calendarBroken")}</Status>
    : calendar.entry === "in" ? <Status color={GREEN}>{inWord}</Status>
    : <Status color={GREY}>{t(calendar.entry === "removed" ? "removedThere" : "notInYet")}</Status>;
  const connect = onConnect ? <Btn kind="primary" onClick={onConnect}>{t("connect")}</Btn> : locked;
  return (
    <PlatformRow
      style={style}
      logo={GOOGLE_CALENDAR_LOGO}
      logoSize={30}
      name={name}
      line={calendar.connected ? calendar.accountName : offLine}
      status={status}
      actions={!calendar.connected || broken ? connect : (
        <Btn onClick={() => window.open("https://calendar.google.com", "_blank", "noopener")}>{t("open")}</Btn>
      )}
    />
  );
}

function Calendars({ view, actions }: { view: TabView; actions: OverviewActions }) {
  const t = useT();
  const { house, mine } = view.calendars;
  const manage = view.viewer.canManage;
  return (
    <div>
      <SectionTitle title={t("calendarSection")} />
      <ListBox>
        {house ? (
          <CalendarRow
            calendar={house}
            name={t("houseCalendar", { owner: view.owner.name })}
            offLine={t("houseCalendarHint")}
            inWord={t("inTheCalendar")}
            onConnect={manage ? () => actions.connectGoogle("house") : null}
            locked={<Locked>{t("leadersConnect", { owner: view.owner.name })}</Locked>}
          />
        ) : null}
        <CalendarRow
          calendar={mine}
          name={t("yourCalendar")}
          offLine={t("onlyYou")}
          inWord={t("inYourCalendar")}
          onConnect={() => actions.connectGoogle("mine")}
        />
      </ListBox>
    </div>
  );
}

export function IntegrationsOverview({ view, actions }: { view: TabView; actions: OverviewActions }) {
  const t = useT();
  const imported = !!view.shotgun.link;
  const anyAccount = !!view.luma.account || !!view.shotgun.account || !!view.calendars.house?.connected || view.calendars.mine.connected;
  return (
    <div className="flex flex-col gap-9">
      {imported ? (
        <div className="flex flex-col gap-7">
          <ShotgunFigures view={view} />
          <LowerQuantity view={view} />
        </div>
      ) : <Seats view={view} />}
      {imported ? <ShotgunSection view={view} actions={actions} /> : <LumaSection view={view} actions={actions} />}
      {imported ? null : <ShotgunSection view={view} actions={actions} />}
      <div>
        <Calendars view={view} actions={actions} />
        {anyAccount && actions.manageUrl ? (
          <div className="mt-3.5 text-right">
            <a href={actions.manageUrl} className="inline-flex min-h-11 items-center gap-[7px] text-[13.5px] font-medium" style={{ color: INK }}>
              {t("manageAccounts")}
              <ExternalLink aria-hidden className="h-3.5 w-3.5" />
            </a>
          </div>
        ) : null}
      </div>
    </div>
  );
}
