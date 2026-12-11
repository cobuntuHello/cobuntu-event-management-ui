import * as React from "react";
import { AlertTriangle, ArrowLeftRight, ArrowRight, Check, ExternalLink, Link2, Pause, Users } from "lucide-react";
import { formatRelativeTime } from "../components/activity/activitySentences";
import type { CandidateDetail, CreatePreview, HistoryEntry, IntegrationsApi, LinkCandidate, TabPlatform, TabView } from "./api";
import { LUMA_LOGO, SHOTGUN_LOGO } from "./brand";
import { money, nightLabel } from "./format";
import { AMBER, INK, LINE, MUTED, SOFT } from "./ui";
import {
  Choice, Done, Facts, Field, HowTo, Note, Points, Primary, Question, Secondary, Window, WindowError, useBusy, useT,
} from "./windowBits";

interface Shared {
  api: IntegrationsApi;
  view: TabView;
  onClose: () => void;
  /** Re-read the tab after anything changed. */
  reload: () => Promise<void>;
}

/**
 * Paste the key, then say what happens with this event and the rest. Replacing
 * a refused key is the same first step with nothing after it.
 */
export function ConnectLumaWindow({ api, view, onClose, reload, replace }: Shared & { replace?: boolean }) {
  const t = useT();
  const { busy, error, run } = useBusy();
  const [key, setKey] = React.useState("");
  const [step, setStep] = React.useState<"key" | "what" | "done">("key");
  const [account, setAccount] = React.useState<string | null>(null);
  const [create, setCreate] = React.useState(true);
  const [scope, setScope] = React.useState<"chosen" | "all">("chosen");
  const [outcome, setOutcome] = React.useState<"linked" | "on_publish" | "kept_off">("linked");
  const subtitle = view.owner.kind === "community" ? t("forOwner", { owner: view.owner.name }) : t("forYou");

  const connect = () => run(async () => {
    const out = await api.connectLuma(key.trim());
    setAccount(out.accountName);
    await reload();
    // A new key for an account that was already set up changes nothing else.
    if (replace) onClose();
    // Nothing to ask about an event that is already there, or cannot go.
    else if (view.event.started) onClose();
    else setStep("what");
  });

  const apply = () => run(async () => {
    await api.setScope(scope);
    if (create) setOutcome((await api.createOnLuma()).outcome);
    else {
      await api.keepOff(true);
      setOutcome("kept_off");
    }
    await reload();
    setStep("done");
  });

  if (step === "what") {
    return (
      <Window
        logo={LUMA_LOGO}
        title={t("thisEventOnLuma")}
        subtitle={account ? t("connectedTo", { account }) : undefined}
        step={[2, 2]}
        onClose={onClose}
        footer={<>
          <Secondary onClick={onClose}>{t("notNow")}</Secondary>
          <Primary onClick={apply} disabled={busy}>{create ? t("createAndSync") : t("save")}</Primary>
        </>}
      >
        <Question>{t("whatHappens")}</Question>
        <div role="radiogroup">
          <Choice title={t("createOnLuma")} hint={t("createHint")} selected={create} onSelect={() => setCreate(true)} />
          <Choice title={t("keepOffChoice")} hint={t("keepOffHint")} selected={!create} onSelect={() => setCreate(false)} />
        </div>
        <Question>{t("otherEvents")}</Question>
        <div role="radiogroup">
          <Choice title={t("onlyChosen")} hint={t("onlyChosenHint")} selected={scope === "chosen"} onSelect={() => setScope("chosen")} />
          <Choice title={t("wholeCalendar")} hint={t("wholeCalendarHint")} selected={scope === "all"} onSelect={() => setScope("all")} />
        </div>
        <WindowError error={error} />
      </Window>
    );
  }

  if (step === "done") {
    const url = view.luma.link?.url;
    return (
      <Window
        logo={LUMA_LOGO}
        title={t("lumaConnected")}
        subtitle={account ?? undefined}
        onClose={onClose}
        footer={<>
          <Secondary onClick={onClose}>{t("done")}</Secondary>
          {url ? <Primary onClick={() => window.open(url, "_blank", "noopener")}><ExternalLink aria-hidden className="h-4 w-4" />{t("openOnLuma")}</Primary> : null}
        </>}
      >
        {outcome === "linked" ? (
          <>
            <Done title={t("eventIsOnLuma")} hint={t("eventIsOnLumaHint")} />
            <Facts rows={[
              [t("soldOnLumaLine"), view.luma.sales?.tickets ?? 0],
              ...(view.capacity.limit != null && view.capacity.left != null
                ? [[t("seatsLeftLine"), t("seatsOf", { left: view.capacity.left, limit: view.capacity.limit })] as [string, React.ReactNode]]
                : []),
            ]} />
          </>
        ) : outcome === "on_publish" ? (
          <Done title={t("goesOutTitle")} hint={t("goesOutHint")} />
        ) : (
          <Done title={t("statusKeptOff")} hint={t("onlyOnCobuntu")} />
        )}
      </Window>
    );
  }

  return (
    <Window
      logo={LUMA_LOGO}
      title={replace ? t("replaceKey") : t("connectLumaTitle")}
      subtitle={subtitle}
      step={replace || view.event.started ? undefined : [1, 2]}
      onClose={onClose}
      footer={<>
        <Secondary onClick={onClose}>{t("cancel")}</Secondary>
        <Primary onClick={connect} disabled={busy || key.trim().length < 10}>
          {busy ? t("connecting") : replace ? t("saveKey") : t("connect")}
        </Primary>
      </>}
    >
      <HowTo href="https://lu.ma" linkLabel={t("openLumaSite")}>{t("lumaHow")}</HowTo>
      <Field label={t("apiKey")} value={key} onChange={setKey} placeholder={t("lumaKeyPlaceholder")} secret invalid={!!error} />
      {error ? <WindowError error={error} /> : <Note>{t("keyNote")}</Note>}
    </Window>
  );
}

/** Creating copies the event over; say so first when a twin is already there. */
export function CreateOnLumaWindow({ api, view, onClose, reload }: Shared) {
  const t = useT();
  const { busy, error, run } = useBusy();
  const [preview, setPreview] = React.useState<CreatePreview | null>(null);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    let live = true;
    api.createPreview()
      .then((p) => { if (live) setPreview(p); })
      // The twin check is a courtesy: if it cannot run, creating still can.
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [api]);

  const twin = preview?.sameNight[0];
  return (
    <Window
      logo={LUMA_LOGO}
      title={t("createTitle")}
      subtitle={view.luma.account?.accountName ?? undefined}
      onClose={onClose}
      footer={<>
        <Secondary onClick={onClose}>{t("cancel")}</Secondary>
        <Primary
          disabled={busy || (!preview && !failed)}
          onClick={() => run(async () => { await api.createOnLuma(); await reload(); onClose(); })}
        >
          {twin ? t("createAnyway") : t("create")}
        </Primary>
      </>}
    >
      {twin ? (
        <div className="mb-3.5">
          <Note icon={<AlertTriangle aria-hidden />} tone={AMBER}>
            {t(twin.where === "luma" ? "sameNightLuma" : "sameNightCobuntu", { name: twin.name })}
          </Note>
        </div>
      ) : null}
      <Points items={[[<Check key="a" />, t("createCopies")], [<ArrowLeftRight key="b" />, t("createSyncs")]]} />
      <WindowError error={error} />
    </Window>
  );
}

export function StopDetailsWindow({ api, view, onClose, reload, platform }: Shared & { platform: TabPlatform }) {
  const t = useT();
  const { busy, error, run } = useBusy();
  return (
    <Window
      logo={platform === "luma" ? LUMA_LOGO : SHOTGUN_LOGO}
      title={t("stopTitle")}
      subtitle={view.event.name}
      onClose={onClose}
      footer={<>
        <Secondary onClick={onClose}>{t("cancel")}</Secondary>
        <Primary disabled={busy} onClick={() => run(async () => { await api.setDetails(platform, true); await reload(); onClose(); })}>
          {t("stopUpdating")}
        </Primary>
      </>}
    >
      <Points items={[
        [<Pause key="a" />, t("stopFields")],
        [<ArrowLeftRight key="b" />, t("stopGuests")],
        [<ArrowRight key="c" />, t("stopOthers")],
      ]} />
      <WindowError error={error} />
    </Window>
  );
}

const KINDS = new Set([
  "created", "details_sent", "guest_sent", "guest_in", "guest_left", "linked", "unlinked",
  "imported", "updated", "cancelled", "seats", "needs_stripe", "duplicate",
]);

export function HistoryWindow({ api, view, onClose, platform }: Shared & { platform: TabPlatform }) {
  const t = useT();
  const { error, run } = useBusy();
  const [entries, setEntries] = React.useState<HistoryEntry[] | null>(null);
  React.useEffect(() => {
    void run(async () => setEntries((await api.history(platform)).entries));
  }, [api, platform, run]);
  const now = new Date();
  return (
    <Window
      logo={platform === "luma" ? LUMA_LOGO : SHOTGUN_LOGO}
      title={t("syncHistory")}
      subtitle={view.event.name}
      onClose={onClose}
      footer={<Secondary onClick={onClose}>{t("close")}</Secondary>}
    >
      {entries && entries.length === 0 ? <p className="text-[13.5px]" style={{ color: SOFT }}>{t("historyEmpty")}</p> : null}
      {entries && entries.length > 0 ? (
        <Facts rows={entries.map((e) => [formatRelativeTime(e.createdAt, now), t(`history_${KINDS.has(e.kind) ? e.kind : "other"}`)])} />
      ) : null}
      <WindowError error={error} />
    </Window>
  );
}

/**
 * Tie a Luma event they already have to this one: pick it, say which of their
 * tickets is which of ours, then check the seats before anything moves.
 */
export function LinkLumaWindow({ api, view, onClose, reload }: Shared) {
  const t = useT();
  const { busy, error, run } = useBusy();
  const [events, setEvents] = React.useState<LinkCandidate[] | null>(null);
  const [search, setSearch] = React.useState("");
  const [picked, setPicked] = React.useState<string | null>(null);
  const [detail, setDetail] = React.useState<CandidateDetail | null>(null);
  const [matches, setMatches] = React.useState<Record<string, string>>({});
  const [step, setStep] = React.useState<1 | 2 | 3>(1);

  React.useEffect(() => {
    void run(async () => setEvents((await api.candidates()).events));
  }, [api, run]);

  const open = () => run(async () => {
    const d = await api.candidate(picked!);
    setDetail(d);
    setMatches(Object.fromEntries(d.ticketTypes.map((x) => [x.id, x.suggestedTierId ?? ""])));
    setStep(2);
  });

  if (step === 2 && detail) {
    const chosen = Object.values(matches);
    const complete = detail.ticketTypes.every((x) => matches[x.id]) && new Set(chosen).size === chosen.length;
    return (
      <Window
        logo={LUMA_LOGO}
        title={t("matchTitle")}
        subtitle={t("matchSub")}
        step={[2, 3]}
        onClose={onClose}
        footer={<>
          <Secondary onClick={() => setStep(1)}>{t("back")}</Secondary>
          <Primary onClick={() => setStep(3)} disabled={!complete}>{t("continue")}</Primary>
        </>}
      >
        <div className="grid grid-cols-[1fr_16px_1fr] gap-3 pb-1 text-[12.5px]" style={{ color: SOFT }}>
          <span>{t("onLumaCol")}</span><span /><span>{t("onCobuntuCol")}</span>
        </div>
        {detail.ticketTypes.map((x) => {
          const tier = detail.tiers.find((y) => y.id === matches[x.id]);
          const theirs = money(x.priceMinor, view.currency);
          return (
            <div key={x.id} className="grid grid-cols-[1fr_16px_1fr] items-center gap-3 border-b py-3" style={{ borderColor: LINE }}>
              <div className="min-w-0">
                <p className="text-[14px] font-semibold">{x.name}</p>
                <p className="mt-0.5 text-[12.5px]" style={{ color: SOFT }}>{[theirs, t("soldCount", { count: x.sold })].filter(Boolean).join(" · ")}</p>
              </div>
              <ArrowRight aria-hidden className="h-4 w-4" style={{ color: MUTED }} />
              <div className="min-w-0">
                <select
                  aria-label={x.name}
                  value={matches[x.id] ?? ""}
                  onChange={(e) => setMatches((m) => ({ ...m, [x.id]: e.target.value }))}
                  className="h-11 w-full rounded-[11px] border bg-transparent px-2.5 text-[16px] font-medium sm:text-[13.5px]"
                  style={{ borderColor: LINE, color: INK }}
                >
                  <option value="">{t("pickTicket")}</option>
                  {detail.tiers.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
                </select>
                {tier && x.priceMinor != null && tier.priceMinor !== x.priceMinor ? (
                  <p className="mt-[5px] text-[12px]" style={{ color: AMBER }}>
                    {t("priceReplaces", { ours: money(tier.priceMinor, view.currency)!, theirs: theirs! })}
                  </p>
                ) : null}
              </div>
            </div>
          );
        })}
        <WindowError error={error} />
      </Window>
    );
  }

  if (step === 3 && detail) {
    const { limit, taken } = view.capacity;
    const rows: Array<[string, React.ReactNode]> = [];
    if (limit != null) rows.push([t("seatsOnEvent"), limit]);
    rows.push([t("soldOnCobuntuLine"), view.cobuntu.sold], [t("soldOnLumaLine"), detail.guests]);
    if (limit != null) rows.push([t("leftAfter"), Math.max(0, limit - taken - detail.guests)]);
    return (
      <Window
        logo={LUMA_LOGO}
        title={t("checkTitle")}
        subtitle={detail.name}
        step={[3, 3]}
        onClose={onClose}
        footer={<>
          <Secondary onClick={() => setStep(2)}>{t("back")}</Secondary>
          <Primary
            disabled={busy}
            onClick={() => run(async () => {
              await api.link(detail.externalId, detail.ticketTypes.map((x) => ({ ticketTypeId: x.id, tierId: matches[x.id] })));
              await reload();
              onClose();
            })}
          >
            {t("linkAndSync")}
          </Primary>
        </>}
      >
        <Facts rows={rows} />
        <div className="mt-2.5">
          <Points items={[
            ...(detail.guests > 0 ? [[<Users key="a" />, t("guestsJoin", { count: detail.guests })] as [React.ReactNode, React.ReactNode]] : []),
            [<ArrowRight key="b" />, t("yoursReplace")],
          ]} />
        </div>
        <WindowError error={error} />
      </Window>
    );
  }

  const q = search.trim().toLowerCase();
  const shown = (events ?? []).filter((e) => !q || e.name.toLowerCase().includes(q));
  return (
    <Window
      logo={LUMA_LOGO}
      title={t("linkTitle")}
      subtitle={view.luma.account?.accountName ? t("linkFrom", { account: view.luma.account.accountName }) : undefined}
      step={[1, 3]}
      onClose={onClose}
      footer={<>
        <Secondary onClick={onClose}>{t("cancel")}</Secondary>
        <Primary onClick={open} disabled={busy || !picked}><Link2 aria-hidden className="h-4 w-4" />{t("continue")}</Primary>
      </>}
    >
      <Field label={t("linkSearch")} value={search} onChange={setSearch} />
      <div role="radiogroup" className="mt-1.5">
        {shown.map((e) => (
          <Choice
            key={e.externalId}
            title={e.name}
            hint={e.linkedEventName ? t("takenBy", { name: e.linkedEventName }) : nightLabel(e.startAt)}
            extra={e.sameNight ? t("sameNight") : undefined}
            disabled={!!e.linkedEventName}
            selected={picked === e.externalId}
            onSelect={() => setPicked(e.externalId)}
          />
        ))}
      </div>
      {events && shown.length === 0 ? <p className="mt-3 text-[13.5px]" style={{ color: SOFT }}>{t("linkNone")}</p> : null}
      <WindowError error={error} />
    </Window>
  );
}

export function UnlinkWindow({ api, view, onClose, reload }: Shared) {
  const t = useT();
  const { busy, error, run } = useBusy();
  const tickets = view.luma.sales?.tickets ?? 0;
  return (
    <Window
      logo={LUMA_LOGO}
      title={t("unlinkTitle")}
      subtitle={view.luma.link?.url?.replace(/^https?:\/\//, "") ?? view.event.name}
      onClose={onClose}
      footer={<>
        <Secondary onClick={onClose}>{t("cancel")}</Secondary>
        <Primary danger disabled={busy} onClick={() => run(async () => { await api.unlink(); await reload(); onClose(); })}>{t("unlink")}</Primary>
      </>}
    >
      <Points items={[
        [<Check key="a" />, t("unlinkStays")],
        ...(tickets > 0 ? [[<Pause key="b" />, t("unlinkLeaves", { count: tickets })] as [React.ReactNode, React.ReactNode]] : []),
        [<AlertTriangle key="c" />, t("unlinkOversell")],
        [<Link2 key="d" />, t("unlinkAgain")],
      ]} />
      <WindowError error={error} />
    </Window>
  );
}
