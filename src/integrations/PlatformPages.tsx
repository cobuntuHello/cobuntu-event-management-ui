import * as React from "react";
import { AlertTriangle, ArrowLeft, ArrowRight, Clock, ExternalLink, KeyRound, Lock, RefreshCw, SlidersHorizontal, Unlink } from "lucide-react";
import { formatRelativeTime } from "../components/activity/activitySentences";
import type { TabPlatform, TabView } from "./api";
import { LUMA_LOGO, SHOTGUN_LOGO } from "./brand";
import { money } from "./format";
import {
  ActionRow, AMBER, Banner, Btn, FILL, GREEN, GREY, INK, LINE, ListBox, Logo, MUTED, RED, SOFT, SectionTitle, Stat, Status, SwitchRow,
} from "./ui";
import { useT } from "./windowBits";

export interface PageActions {
  back: () => void;
  checkNow: () => void;
  checking: boolean;
  setDetails: (on: boolean) => void;
  history: () => void;
  unlink: () => void;
  replaceKey: () => void;
  /** Where the account's own settings live, when this app has such a page. */
  manageUrl: string | null;
  openAttendees: () => void;
}

const failing = (status: string | undefined) => (status ?? "").toUpperCase() === "ERROR";

function Header({
  logo, name, status, line, actions, onBack,
}: { logo: string; name: string; status: React.ReactNode; line: string; actions: React.ReactNode; onBack: () => void }) {
  const t = useT();
  return (
    <>
      <Btn icon={<ArrowLeft aria-hidden />} onClick={onBack}>{t("back")}</Btn>
      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Logo src={logo} name="" size={52} />
        <div className="min-w-0 flex-1 basis-[200px]">
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
            <h2 className="text-[24px] font-semibold tracking-tight" style={{ color: INK }}>{name}</h2>
            {status}
          </div>
          <p className="mt-[3px] text-[13.5px]" style={{ color: SOFT }}>{line}</p>
        </div>
        <div className="flex flex-wrap gap-2">{actions}</div>
      </div>
    </>
  );
}

function OpenButton({ url, label }: { url: string | null | undefined; label: string }) {
  if (!url) return null;
  return <Btn icon={<ExternalLink aria-hidden />} onClick={() => window.open(url, "_blank", "noopener")}>{label}</Btn>;
}

export function LumaPage({ view, actions }: { view: TabView; actions: PageActions }) {
  const t = useT();
  const link = view.luma.link!;
  const sales = view.luma.sales;
  const manage = view.viewer.canManage;
  const broken = failing(view.luma.account?.status);
  const checked = view.luma.account?.lastCheckedAt ?? link.lastSyncedAt;
  const when = checked ? formatRelativeTime(checked, new Date()) : null;
  const line = broken
    ? when ? t("lastWorked", { when }) : t("neverChecked")
    : !manage ? t("managedBy", { owner: view.owner.name })
    : link.detailsPaused ? t("detailsStoppedLine")
    : when ? t("checkedLine", { when }) : t("neverChecked");
  const { limit, left } = view.capacity;
  const currency = sales?.currency ?? view.currency;
  const attendees = sales?.tickets ?? 0;

  return (
    <section>
      <Header
        logo={LUMA_LOGO}
        name="Luma"
        status={
          broken ? <Status color={RED}>{t("statusNotSyncing")}</Status>
          : link.coHosted ? <Status color={GREY}>{t("statusViewOnly")}</Status>
          : <Status color={GREEN}>{t("statusInSync")}</Status>
        }
        line={line}
        onBack={actions.back}
        actions={broken ? null : (
          <>
            {manage ? <Btn icon={<RefreshCw aria-hidden />} onClick={actions.checkNow} disabled={actions.checking}>{t("checkNow")}</Btn> : null}
            <OpenButton url={link.url} label={t("openOnLuma")} />
          </>
        )}
      />

      {broken && manage ? (
        <div className="mt-7">
          <Banner icon={<AlertTriangle aria-hidden />} tone={RED} title={t("keyRefusedTitle")} action={
            <Btn kind="primary" icon={<KeyRound aria-hidden />} onClick={actions.replaceKey}>{t("replaceKey")}</Btn>
          }>
            {t("keyRefusedBody")}
          </Banner>
        </div>
      ) : null}

      {link.coHosted ? (
        <div className="mt-7 flex flex-col gap-6">
          <Banner icon={<Lock aria-hidden />} tone={MUTED} title={t("coHostedTitle")}>{t("coHostedBody")}</Banner>
          {link.seatsLeft != null ? <Stat label={t("leftOnLuma")} value={link.seatsLeft} /> : null}
        </div>
      ) : (
        <div
          className="mt-7 grid grid-cols-2 gap-5 rounded-[18px] p-5 sm:grid-cols-[1.25fr_1fr_1fr] sm:gap-8 sm:px-7 sm:py-6"
          style={{ background: FILL }}
        >
          {manage ? (
            <Stat
              wide
              label={t("salesOnLuma")}
              value={money(sales?.salesMinor ?? 0, currency)}
              hint={[t("beforeFees"), sales?.refundedMinor ? t("refundedAmount", { amount: money(sales.refundedMinor, currency)! }) : null].filter(Boolean).join(" · ")}
            />
          ) : null}
          <Stat
            label={t("ticketsSold")}
            value={attendees}
            hint={sales?.refundedTickets ? t("refundedTickets", { count: sales.refundedTickets }) : undefined}
          />
          {limit != null ? (
            <Stat label={manage ? t("leftToSell") : t("left")} value={left ?? 0} hint={manage ? t("leftToSellHint", { limit }) : t("leftShared")} />
          ) : (
            <Stat label={t("seatLimit")} value={t("none")} hint={t("bothKeepSelling")} />
          )}
        </div>
      )}

      {manage && !link.coHosted ? (
        <>
          <div className="mt-9">
            <SectionTitle
              title={t("tickets")}
              extra={attendees > 0 ? (
                <button type="button" onClick={actions.openAttendees} className="min-h-11 font-medium underline cursor-pointer" style={{ color: INK }}>
                  {t("allInAttendees", { count: attendees })}
                </button>
              ) : undefined}
            />
            {sales && sales.lines.length > 0 ? (
              <table className="w-full table-fixed border-collapse text-[14px] tabular-nums" style={{ color: INK }}>
                <thead>
                  <tr className="border-b text-left text-[12.5px]" style={{ borderColor: LINE, color: SOFT }}>
                    <th className="w-[46%] pb-2.5 font-normal">{t("ticket")}</th>
                    <th className="hidden pb-2.5 text-right font-normal sm:table-cell">{t("price")}</th>
                    <th className="pb-2.5 text-right font-normal">{t("sold")}</th>
                    <th className="pb-2.5 text-right font-normal">{t("sales")}</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.lines.map((l, i) => (
                    <tr key={l.typeId ?? i} className="border-b" style={{ borderColor: LINE }}>
                      <td className="py-[13px] pr-2">
                        {l.name}
                        <span className="block text-[12.5px] sm:hidden" style={{ color: SOFT }}>{money(l.priceMinor, currency)}</span>
                      </td>
                      <td className="hidden py-[13px] text-right sm:table-cell">{money(l.priceMinor, currency)}</td>
                      <td className="py-[13px] text-right">{l.sold}</td>
                      <td className="py-[13px] text-right">{money(l.salesMinor, currency)}</td>
                    </tr>
                  ))}
                  <tr className="font-semibold">
                    <td className="pt-[13px]">{t("total")}</td>
                    <td className="hidden sm:table-cell" />
                    <td className="pt-[13px] text-right">{sales.tickets}</td>
                    <td className="pt-[13px] text-right">{money(sales.salesMinor, currency)}</td>
                  </tr>
                </tbody>
              </table>
            ) : (
              <p className="text-[13.5px]" style={{ color: SOFT }}>{t("noTicketsYet")}</p>
            )}
          </div>

          <div className="mt-9">
            <SectionTitle title={t("thisEvent")} />
            <ListBox>
              <SwitchRow
                title={t("updateOnLuma")}
                hint={t("updateOnLumaHint")}
                on={!link.detailsPaused}
                onChange={actions.setDetails}
              />
              <ActionRow icon={<Clock aria-hidden />} onClick={actions.history}>{t("syncHistory")}</ActionRow>
              {actions.manageUrl ? (
                <ActionRow icon={<SlidersHorizontal aria-hidden />} onClick={() => window.location.assign(actions.manageUrl!)}>{t("manageLuma")}</ActionRow>
              ) : null}
              {link.bornOn === "cobuntu" ? (
                <ActionRow icon={<Unlink aria-hidden />} onClick={actions.unlink} danger>{t("unlink")}</ActionRow>
              ) : null}
            </ListBox>
          </div>
        </>
      ) : null}

      {!manage ? (
        <p className="mt-8 flex items-center gap-2.5 text-[13.5px]" style={{ color: MUTED }}>
          <Lock aria-hidden className="h-[15px] w-[15px] shrink-0" />
          {t("onlyOwnerChanges")}
        </p>
      ) : null}
    </section>
  );
}

/** "Lower the quantity on Shotgun by 8": it cannot see what sold here. */
export function LowerQuantity({ view }: { view: TabView }) {
  const t = useT();
  const link = view.shotgun.link;
  // With no limit on their side there is no quantity to lower.
  if (!link || link.seatsLeft == null || view.cobuntu.sold === 0) return null;
  return (
    <Banner
      icon={<AlertTriangle aria-hidden />}
      tone={AMBER}
      title={t("lowerQuantity", { count: view.cobuntu.sold })}
      action={link.url ? <OpenButton url={link.url} label={t("openShotgunSite")} /> : undefined}
    >
      {t("lowerQuantityWhy")}
    </Banner>
  );
}

export function ShotgunFigures({ view }: { view: TabView }) {
  const t = useT();
  const left = view.shotgun.link?.seatsLeft;
  return (
    <div className="grid grid-cols-2 gap-6">
      <Stat label={t("leftOnShotgun")} value={left ?? t("none")} hint={left == null ? undefined : t("theirCount")} />
      <Stat label={t("soldOnCobuntu")} value={view.cobuntu.sold} hint={money(view.cobuntu.salesMinor, view.currency) ?? undefined} />
    </div>
  );
}

export function ShotgunPage({ view, actions }: { view: TabView; actions: PageActions }) {
  const t = useT();
  const link = view.shotgun.link!;
  const manage = view.viewer.canManage;
  const broken = failing(view.shotgun.account?.status);
  const checked = view.shotgun.account?.lastCheckedAt ?? link.lastSyncedAt;
  const line = [t("importedLine"), checked ? t("checked", { when: formatRelativeTime(checked, new Date()) }) : null].filter(Boolean).join(" · ");
  const waves = view.shotgun.waves ?? [];
  const waveWord = { sold_out: t("waveSoldOut"), on_sale: t("waveOnSale"), next: t("waveNext") };

  return (
    <section>
      <Header
        logo={SHOTGUN_LOGO}
        name="Shotgun"
        status={broken ? <Status color={RED}>{t("statusNotSyncing")}</Status> : <Status color={GREEN}>{t("statusInSync")}</Status>}
        line={line}
        onBack={actions.back}
        actions={
          <>
            {manage ? <Btn icon={<RefreshCw aria-hidden />} onClick={actions.checkNow} disabled={actions.checking}>{t("checkNow")}</Btn> : null}
            <OpenButton url={link.url} label={t("openOnShotgun")} />
          </>
        }
      />

      <div className="mt-9 grid gap-10 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-14">
        <div className="min-w-0">
          <ShotgunFigures view={view} />
          <div className="mt-8"><LowerQuantity view={view} /></div>
          {waves.length > 0 ? (
            <div className="mt-8">
              <SectionTitle title={t("waves")} />
              <table className="w-full border-collapse text-[14px] tabular-nums" style={{ color: INK }}>
                <thead>
                  <tr className="border-b text-left text-[12.5px]" style={{ borderColor: LINE, color: SOFT }}>
                    <th className="pb-2.5 font-normal">{t("ticket")}</th>
                    <th className="pb-2.5 text-right font-normal">{t("price")}</th>
                    <th className="pb-2.5 text-right font-normal">{t("soldOnCobuntu")}</th>
                    <th className="pb-2.5 text-right font-normal">{t("onShotgunCol")}</th>
                  </tr>
                </thead>
                <tbody>
                  {waves.map((w) => (
                    <tr key={w.tierId} className="border-b last:border-b-0" style={{ borderColor: LINE }}>
                      <td className="py-[13px] pr-2">{w.name}</td>
                      <td className="py-[13px] text-right">{money(w.priceMinor, view.currency)}</td>
                      <td className="py-[13px] text-right">{w.sold}</td>
                      <td className="py-[13px] text-right">{waveWord[w.state]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>

        {manage ? (
          <div className="min-w-0">
            <ListBox>
              <SwitchRow
                title={t("updateFromShotgun")}
                hint={t("updateFromShotgunHint")}
                on={!link.detailsPaused}
                onChange={actions.setDetails}
              />
              <ActionRow icon={<Clock aria-hidden />} onClick={actions.history}>{t("syncHistory")}</ActionRow>
              {actions.manageUrl ? (
                <ActionRow icon={<SlidersHorizontal aria-hidden />} onClick={() => window.location.assign(actions.manageUrl!)}>{t("manageShotgun")}</ActionRow>
              ) : null}
            </ListBox>
            <p className="mt-4 flex items-center gap-2 text-[12.5px]" style={{ color: SOFT }}>
              <ArrowRight aria-hidden className="h-4 w-4 shrink-0" />
              {t("shotgunReadOnly")}
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}

export type OpenPlatform = TabPlatform | null;
