import * as React from "react";
import { Check, ExternalLink, Lock } from "lucide-react";
import {
  ModalShell, MODAL_BUTTON_PRIMARY, MODAL_BUTTON_PRIMARY_STYLE, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE,
} from "@cobuntu/management-ui-shared";
import { useEventT } from "../create-wizard/i18n";
import { IntegrationsApiError } from "./api";
import { BRAND, DANGER_TEXT, FILL, GREEN, INK, LINE, MUTED, RED, SOFT, Logo } from "./ui";

export const useT = () => useEventT("eventsUi.manageUi.integrations");

/** The backend's refusal in the reader's language where the tab knows the code. */
export function useErrorText(): (err: unknown) => string {
  const t = useT();
  return React.useCallback(
    (err: unknown) => {
      if (!(err instanceof IntegrationsApiError)) return t("failed");
      if (err.code === "LUMA_AUTH") return t("lumaRefused");
      if (err.code === "LUMA_UNREACHABLE") return t("lumaUnreachable");
      if (err.code === "SHOTGUN_AUTH") return t("shotgunRefused");
      if (err.code === "SHOTGUN_UNREACHABLE") return t("shotgunUnreachable");
      if (err.code === "ACCOUNT_TAKEN") return err.message || t("accountTaken");
      return err.message || t("failed");
    },
    [t],
  );
}

/** One press, one request: the buttons wait, and a refusal is shown in the window. */
export function useBusy() {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const alive = React.useRef(true);
  const running = React.useRef(false);
  const text = useErrorText();
  React.useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  const run = React.useCallback(
    async (job: () => Promise<void>) => {
      if (running.current) return;
      running.current = true;
      setBusy(true);
      setError(null);
      try {
        await job();
      } catch (err) {
        if (alive.current) setError(text(err));
      } finally {
        running.current = false;
        if (alive.current) setBusy(false);
      }
    },
    [text],
  );
  return { busy, error, run };
}

export function Window({
  logo, title, subtitle, step, onClose, footer, children,
}: {
  logo: string;
  title: string;
  subtitle?: string;
  step?: [number, number];
  onClose: () => void;
  footer: React.ReactNode;
  children: React.ReactNode;
}) {
  const t = useT();
  const sub = [subtitle, step ? t("stepOf", { step: step[0], total: step[1] }) : null].filter(Boolean).join(" · ");
  return (
    <ModalShell
      onClose={onClose}
      width="w-full sm:w-[480px]"
      maxHeight="90vh"
      plain
      icon={<Logo src={logo} name="" size={24} />}
      title={title}
      subtitle={sub || undefined}
      footer={<div className="flex flex-wrap justify-end gap-2">{footer}</div>}
    >
      <div style={{ color: INK }}>{children}</div>
    </ModalShell>
  );
}

export function Secondary(props: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`${MODAL_BUTTON_SECONDARY} !h-11`} style={MODAL_BUTTON_SECONDARY_STYLE} {...props} />;
}

export function Primary({ danger, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { danger?: boolean }) {
  return (
    <button
      type="button"
      className={`${danger ? MODAL_BUTTON_SECONDARY : MODAL_BUTTON_PRIMARY} !h-11`}
      style={danger ? { ...MODAL_BUTTON_SECONDARY_STYLE, color: DANGER_TEXT } : MODAL_BUTTON_PRIMARY_STYLE}
      {...props}
    />
  );
}

export function Field({
  label, value, onChange, placeholder, secret, invalid,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  secret?: boolean;
  invalid?: boolean;
}) {
  return (
    <label className="mt-3.5 block">
      <span className="mb-[7px] block text-[13px] font-semibold">{label}</span>
      <input
        type={secret ? "password" : "text"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        aria-invalid={invalid || undefined}
        className="h-[46px] w-full rounded-[11px] border bg-transparent px-3.5 text-[16px] outline-none sm:text-[14px]"
        style={{ borderColor: invalid ? RED : LINE, color: INK }}
      />
    </label>
  );
}

export function Note({ children, icon, tone }: { children: React.ReactNode; icon?: React.ReactNode; tone?: string }) {
  return (
    <p className="mt-2.5 flex items-start gap-[9px] text-[12.5px] leading-normal [&_svg]:mt-0.5 [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:shrink-0" style={{ color: tone ?? SOFT }}>
      {icon ?? <Lock aria-hidden />}
      <span>{children}</span>
    </p>
  );
}

export function HowTo({ children, href, linkLabel }: { children: React.ReactNode; href: string; linkLabel: string }) {
  return (
    <div className="rounded-xl px-4 py-3.5 text-[13.5px] leading-normal" style={{ background: FILL }}>
      {children}
      <a href={href} target="_blank" rel="noreferrer" className="mt-1 flex min-h-11 w-fit items-center gap-[7px] font-semibold" style={{ color: INK }}>
        {linkLabel}
        <ExternalLink aria-hidden className="h-3.5 w-3.5" />
      </a>
    </div>
  );
}

export function Question({ children }: { children: React.ReactNode }) {
  return <p className="mt-5 text-[13px] font-semibold first:mt-0">{children}</p>;
}

export function Choice({
  title, hint, extra, selected, onSelect, disabled, multiple,
}: {
  title: string;
  hint?: string;
  extra?: string;
  selected: boolean;
  onSelect: () => void;
  disabled?: boolean;
  multiple?: boolean;
}) {
  return (
    <button
      type="button"
      role={multiple ? "checkbox" : "radio"}
      aria-checked={selected}
      disabled={disabled}
      onClick={onSelect}
      className="mt-2 flex min-h-11 w-full items-start gap-[13px] rounded-[13px] border px-3.5 py-3 text-left cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
      style={{ borderColor: selected ? INK : LINE, color: INK }}
    >
      {multiple ? (
        <span
          aria-hidden
          className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-md"
          style={selected ? { background: INK, color: "var(--bg-color, #fff)" } : { border: "2px solid var(--mg-line,#d4d4d8)" }}
        >
          {selected ? <Check className="h-3.5 w-3.5" /> : null}
        </span>
      ) : (
        <span aria-hidden className="mt-px h-5 w-5 shrink-0 rounded-full" style={{ border: selected ? `7px solid ${BRAND}` : "2px solid var(--mg-track,#d4d4d8)" }} />
      )}
      <span className="min-w-0 flex-1">
        <span className="flex justify-between gap-2.5">
          <span className="text-[14px] font-semibold">{title}</span>
          {extra ? <span className="shrink-0 text-[12.5px]" style={{ color: MUTED }}>{extra}</span> : null}
        </span>
        {hint ? <span className="mt-[3px] block text-[12.5px] leading-snug" style={{ color: SOFT }}>{hint}</span> : null}
      </span>
    </button>
  );
}

export function Points({ items }: { items: Array<[React.ReactNode, React.ReactNode]> }) {
  return (
    <ul>
      {items.map(([icon, text], i) => (
        <li key={i} className="flex gap-[11px] border-b py-2.5 text-[13.5px] leading-normal last:border-b-0 [&_svg]:mt-0.5 [&_svg]:h-[15px] [&_svg]:w-[15px] [&_svg]:shrink-0" style={{ borderColor: LINE }}>
          <span style={{ color: MUTED }}>{icon}</span>
          <span>{text}</span>
        </li>
      ))}
    </ul>
  );
}

export function Facts({ rows }: { rows: Array<[string, React.ReactNode]> }) {
  return (
    <dl>
      {rows.map(([k, v], i) => (
        <div key={i} className="flex justify-between gap-3 border-b py-[11px] text-[13.5px] last:border-b-0" style={{ borderColor: LINE }}>
          <dt style={{ color: SOFT }}>{k}</dt>
          <dd className="text-right font-semibold tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Done({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="flex flex-col items-center pb-3.5 pt-1.5 text-center">
      <span className="flex h-[52px] w-[52px] items-center justify-center rounded-full" style={{ background: "rgba(22,163,74,.1)", color: GREEN }}>
        <Check aria-hidden className="h-[26px] w-[26px]" />
      </span>
      <p className="mt-3.5 text-[19px] font-semibold">{title}</p>
      <p className="mt-[5px] text-[13.5px] leading-normal" style={{ color: SOFT }}>{hint}</p>
    </div>
  );
}

export function WindowError({ error }: { error: string | null }) {
  return error ? <p role="alert" className="mt-3 text-[13px]" style={{ color: DANGER_TEXT }}>{error}</p> : null;
}
