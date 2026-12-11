import * as React from "react";
import { ArrowRight, CalendarDays, Lock } from "lucide-react";
import type { IntegrationsApi, ShotgunNight, TabView } from "./api";
import { GOOGLE_CALENDAR_LOGO, SHOTGUN_LOGO } from "./brand";
import { nightLabel } from "./format";
import { SOFT } from "./ui";
import {
  Choice, Done, Facts, Field, HowTo, Note, Points, Primary, Question, Secondary, Window, WindowError, useBusy, useT,
} from "./windowBits";

/** Paste the details, then tick the nights to bring in. Nothing is saved before the last press. */
export function ConnectShotgunWindow({
  api, view, onClose, reload,
}: { api: IntegrationsApi; view: TabView; onClose: () => void; reload: () => Promise<void> }) {
  const t = useT();
  const { busy, error, run } = useBusy();
  const [organizerId, setOrganizerId] = React.useState("");
  const [key, setKey] = React.useState("");
  const [nights, setNights] = React.useState<ShotgunNight[] | null>(null);
  const [ticked, setTicked] = React.useState<ReadonlySet<string>>(new Set());
  const [later, setLater] = React.useState<"choose" | "drafts">("choose");
  const [done, setDone] = React.useState(false);
  const owner = view.owner.kind;
  const creds = { organizerId: organizerId.trim(), key: key.trim() };
  const open = (nights ?? []).filter((n) => !n.cancelled);
  const bringing = open.filter((n) => ticked.has(n.id) && !n.importedEventId);

  const check = () => run(async () => setNights((await api.shotgunPreview(owner, creds)).events));

  const connect = () => run(async () => {
    const picked = open.filter((n) => ticked.has(n.id) || n.importedEventId).map((n) => n.id);
    await api.connectShotgun(owner, creds, later === "drafts"
      ? { events: "all", newEvents: "draft", skippedEventIds: open.filter((n) => !picked.includes(n.id)).map((n) => n.id) }
      : { events: "picked", newEvents: "draft", pickedEventIds: picked });
    await reload();
    setDone(true);
  });

  if (done) {
    return (
      <Window
        logo={SHOTGUN_LOGO}
        title={t("shotgunConnected")}
        subtitle={view.owner.name}
        onClose={onClose}
        footer={<Primary onClick={onClose}>{t("done")}</Primary>}
      >
        <Done title={t("nightsComing", { count: bringing.length })} hint={t("nightsComingHint")} />
        <Facts rows={bringing.map((n) => [n.name, t("draft")])} />
      </Window>
    );
  }

  if (nights) {
    return (
      <Window
        logo={SHOTGUN_LOGO}
        title={t("whichNights")}
        subtitle={t("fromShotgun")}
        step={[2, 2]}
        onClose={onClose}
        footer={<>
          <Secondary onClick={onClose}>{t("notNow")}</Secondary>
          <Primary onClick={connect} disabled={busy}>{t("bringIn", { count: bringing.length })}</Primary>
        </>}
      >
        {open.length === 0 ? <p className="text-[13.5px]" style={{ color: SOFT }}>{t("noNights")}</p> : null}
        {open.map((n) => (
          <Choice
            key={n.id}
            multiple
            title={n.name}
            hint={n.importedEventId ? t("alreadyImported") : nightLabel(n.startTime)}
            disabled={!!n.importedEventId}
            selected={!!n.importedEventId || ticked.has(n.id)}
            onSelect={() => setTicked((prev) => {
              const next = new Set(prev);
              if (next.has(n.id)) next.delete(n.id);
              else next.add(n.id);
              return next;
            })}
          />
        ))}
        <Question>{t("laterNights")}</Question>
        <div role="radiogroup">
          <Choice title={t("iChoose")} hint={t("iChooseHint")} selected={later === "choose"} onSelect={() => setLater("choose")} />
          <Choice title={t("asDrafts")} hint={t("asDraftsHint")} selected={later === "drafts"} onSelect={() => setLater("drafts")} />
        </div>
        <WindowError error={error} />
      </Window>
    );
  }

  return (
    <Window
      logo={SHOTGUN_LOGO}
      title={t("connectShotgunTitle")}
      subtitle={owner === "community" ? t("forOwner", { owner: view.owner.name }) : t("forYou")}
      step={[1, 2]}
      onClose={onClose}
      footer={<>
        <Secondary onClick={onClose}>{t("cancel")}</Secondary>
        <Primary onClick={check} disabled={busy || !/^\d+$/.test(creds.organizerId) || creds.key.length < 8}>
          {busy ? t("connecting") : t("connect")}
        </Primary>
      </>}
    >
      <HowTo href="https://smartboard.shotgun.live" linkLabel={t("openShotgunSite")}>{t("shotgunHow")}</HowTo>
      <Field label={t("organizerId")} value={organizerId} onChange={setOrganizerId} placeholder={t("organizerPlaceholder")} invalid={!!error} />
      <Field label={t("apiKey")} value={key} onChange={setKey} placeholder={t("shotgunKeyPlaceholder")} secret invalid={!!error} />
      {error ? <WindowError error={error} /> : <Note>{t("shotgunReadOnly")}</Note>}
    </Window>
  );
}

export type GoogleWhich = "house" | "mine";

/** What connecting does, said before leaving for Google's own screen. */
export function ConnectGoogleWindow({
  view, which, onClose, onContinue,
}: { view: TabView; which: GoogleWhich; onClose: () => void; onContinue: () => Promise<void> }) {
  const t = useT();
  const { busy, error, run } = useBusy();
  const house = which === "house";
  return (
    <Window
      logo={GOOGLE_CALENDAR_LOGO}
      title={house ? t("connectGoogleTitle") : t("connectYourGoogleTitle")}
      subtitle={house ? t("forOwner", { owner: view.owner.name }) : t("onlyYouSeeIt")}
      onClose={onClose}
      footer={<>
        <Secondary onClick={onClose}>{t("cancel")}</Secondary>
        <Primary disabled={busy} onClick={() => run(onContinue)}>{t("continueGoogle")}</Primary>
      </>}
    >
      <Points items={[
        [<CalendarDays key="a" />, house ? t("googleCreatesHouse", { owner: view.owner.name }) : t("googleCreatesMine")],
        [<ArrowRight key="b" />, house ? t("googleHouseGoes") : t("googleMineGoes")],
        [<Lock key="c" />, t("googlePrivate")],
      ]} />
      <WindowError error={error} />
    </Window>
  );
}

/** Back from Google: connected, or why not. */
export function GoogleResultWindow({
  result, onClose, onRetry,
}: { result: "connected" | "permission" | { error: string }; onClose: () => void; onRetry: () => void }) {
  const t = useT();
  if (result === "connected") {
    return (
      <Window
        logo={GOOGLE_CALENDAR_LOGO}
        title={t("googleConnected")}
        onClose={onClose}
        footer={<>
          <Secondary onClick={onClose}>{t("done")}</Secondary>
          <Primary onClick={() => window.open("https://calendar.google.com", "_blank", "noopener")}>{t("openCalendar")}</Primary>
        </>}
      >
        <Done title={t("googleConnected")} hint={t("googleInHint")} />
      </Window>
    );
  }
  const permission = result === "permission";
  return (
    <Window
      logo={GOOGLE_CALENDAR_LOGO}
      title={permission ? t("permissionTitle") : t("googleCancelled")}
      subtitle={t("permissionSub")}
      onClose={onClose}
      footer={<>
        <Secondary onClick={onClose}>{t("cancel")}</Secondary>
        <Primary onClick={onRetry}>{t("tryAgain")}</Primary>
      </>}
    >
      <p className="text-[14px] leading-normal">{permission ? t("permissionBody") : result.error}</p>
    </Window>
  );
}
