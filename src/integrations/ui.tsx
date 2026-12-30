import * as React from "react";
import { ChevronRight } from "lucide-react";

/*
 * The tab's own small pieces. Every colour is mixed from the theme's ink, so
 * the same markup reads on the admin's white and on a dark community theme.
 */

export const INK = "var(--text-color, #18181b)";
const mix = (pct: number) => `color-mix(in srgb, var(--text-color, #18181b) ${pct}%, transparent)`;
export const MUTED = mix(68);
export const SOFT = mix(58);
export const LINE = mix(10);
export const FILL = mix(5);
export const FREE = mix(9);
export const BRAND = "var(--brand-color, #18181b)";
/** Cobuntu's own colour in the seat ring; Luma is the ink. */
export const COBUNTU_SEATS = "#c68346";
export const GREEN = "#16a34a";
export const AMBER = "#d97706";
export const GREY = "#a1a1aa";
export const RED = "#dc2626";
export const DANGER_TEXT = "#b42318";

type ButtonKind = "muted" | "primary" | "danger";

export function Btn({
  kind = "muted", icon, children, className = "", style, ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: ButtonKind; icon?: React.ReactNode }) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-button,10px)] px-4 text-[14px] font-medium cursor-pointer transition-[filter,opacity] hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:h-4 [&_svg]:w-4 ${className}`}
      style={{
        background: kind === "primary" ? BRAND : FILL,
        color: kind === "primary" ? "var(--brand-contrast,#fff)" : kind === "danger" ? DANGER_TEXT : INK,
        ...style,
      }}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}

/** A status: a dot and a word, never a coloured pill. */
export function Status({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-[7px] whitespace-nowrap text-[13.5px] font-medium" style={{ color: INK }}>
      <i aria-hidden className="block h-2 w-2 rounded-full" style={{ background: color }} />
      {children}
    </span>
  );
}

export function Logo({ src, name, size = 44 }: { src: string; name: string; size?: number }) {
  return (
    <img
      src={src}
      alt={name}
      className="shrink-0 object-contain"
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.26) }}
    />
  );
}

export function SectionTitle({ title, extra }: { title: React.ReactNode; extra?: React.ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h3 className="text-[15px] font-semibold" style={{ color: INK }}>{title}</h3>
      {extra ? <span className="text-[13px]" style={{ color: SOFT }}>{extra}</span> : null}
    </div>
  );
}

export function ListBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-2xl border [&>*+*]:border-t" style={{ borderColor: LINE }}>
      {React.Children.map(children, (child) =>
        React.isValidElement<{ style?: React.CSSProperties }>(child)
          ? React.cloneElement(child, { style: { borderColor: LINE, ...child.props.style } })
          : child,
      )}
    </div>
  );
}

/**
 * One platform on the tab. With `onOpen` the whole row opens its page; the
 * buttons in `actions` stay their own targets.
 */
export function PlatformRow({
  logo, name, status, line, value, actions, onOpen, openLabel, logoSize = 44, style,
}: {
  logo: string;
  name: string;
  status?: React.ReactNode;
  line?: React.ReactNode;
  value?: React.ReactNode;
  actions?: React.ReactNode;
  onOpen?: () => void;
  openLabel?: string;
  logoSize?: number;
  style?: React.CSSProperties;
}) {
  const body = (
    <>
      <Logo src={logo} name="" size={logoSize} />
      <span className="min-w-0 flex-1 basis-[180px]">
        <span className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
          <span className={logoSize < 40 ? "text-[14.5px] font-semibold" : "text-[16px] font-semibold"}>{name}</span>
          {status}
        </span>
        {line ? <span className="mt-[3px] block text-[13px] leading-snug" style={{ color: SOFT }}>{line}</span> : null}
      </span>
      {value ? <span className="whitespace-nowrap text-[14px]" style={{ color: MUTED }}>{value}</span> : null}
    </>
  );
  const pad = logoSize < 40 ? "px-4 sm:px-5 py-3.5" : "px-4 sm:px-5 py-[18px]";
  if (onOpen) {
    return (
      <button
        type="button"
        onClick={onOpen}
        aria-label={openLabel}
        className={`flex w-full flex-wrap items-center gap-x-4 gap-y-3 text-left cursor-pointer ${pad}`}
        style={{ color: INK, ...style }}
      >
        {body}
        <ChevronRight aria-hidden className="h-[18px] w-[18px] shrink-0" style={{ color: GREY }} />
      </button>
    );
  }
  return (
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-3 ${pad}`} style={{ color: INK, ...style }}>
      {body}
      {actions ? <span className="flex flex-wrap items-center gap-2">{actions}</span> : null}
    </div>
  );
}

/** A row that is itself the button: "Sync history", "Unlink". */
export function ActionRow({
  icon, children, onClick, danger, style,
}: { icon: React.ReactNode; children: React.ReactNode; onClick: () => void; danger?: boolean; style?: React.CSSProperties }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-12 w-full items-center gap-3 px-4 text-left text-[14px] font-medium cursor-pointer [&_svg]:h-4 [&_svg]:w-4"
      style={{ color: danger ? DANGER_TEXT : INK, ...style }}
    >
      {icon}
      <span className="flex-1">{children}</span>
      <ChevronRight aria-hidden style={{ color: GREY }} />
    </button>
  );
}

export function SwitchRow({
  title, hint, on, onChange, disabled, style,
}: { title: string; hint: string; on: boolean; onChange: (next: boolean) => void; disabled?: boolean; style?: React.CSSProperties }) {
  return (
    <div className="flex items-center gap-3.5 px-4 py-3.5" style={style}>
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-semibold" style={{ color: INK }}>{title}</p>
        <p className="mt-[3px] text-[12.5px] leading-snug" style={{ color: SOFT }}>{hint}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={title}
        disabled={disabled}
        onClick={() => onChange(!on)}
        className="flex h-11 w-12 shrink-0 items-center cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
      >
        <span className="relative block h-7 w-12 rounded-full transition-colors" style={{ background: on ? BRAND : "var(--mg-track,#d4d4d8)" }}>
          {/* fixed-colour: the dot is white off, and what reads on the brand colour on */}
          <span className="absolute top-0.5 block h-6 w-6 rounded-full transition-all" style={{ background: on ? "var(--brand-contrast,#fff)" : "#fff", left: on ? 22 : 2 }} />
        </span>
      </button>
    </div>
  );
}

/** The seats as one ring: who holds how many of the limit. */
export function SeatRing({
  parts, total, big, small, label,
}: { parts: Array<{ n: number; color: string }>; total: number; big: string; small: string; label: string }) {
  const size = 200;
  const width = 18;
  const r = (size - width) / 2;
  const c = 2 * Math.PI * r;
  const shown = parts.filter((p) => p.n > 0);
  const gap = shown.length > 1 ? 3 : 0;
  let offset = 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size, color: INK }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
        {shown.map((p, i) => {
          const length = total > 0 ? (c * p.n) / total : 0;
          const arc = (
            <circle
              key={i}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={p.color}
              strokeWidth={width}
              strokeDasharray={`${Math.max(0, length - gap)} ${c - Math.max(0, length - gap)}`}
              strokeDashoffset={-offset}
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
          );
          offset += length;
          return arc;
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[48px] font-semibold leading-none tracking-tight tabular-nums">{big}</span>
        <span className="mt-1.5 text-[13px]" style={{ color: SOFT }}>{small}</span>
      </div>
    </div>
  );
}

export function SourceRow({
  color, logo, icon, name, hint, count, money, style,
}: {
  /** The ring's colour for this source; absent when there is no ring to key to. */
  color?: string;
  logo?: string;
  /** For a row that is not a platform: a plain icon in the logo's place. */
  icon?: React.ReactNode;
  name: string;
  hint?: string;
  count: React.ReactNode;
  money?: string | null;
  style?: React.CSSProperties;
}) {
  return (
    <div
      className={`grid ${color ? "grid-cols-[10px_28px_minmax(0,1fr)_auto_auto]" : "grid-cols-[28px_minmax(0,1fr)_auto_auto]"} items-center gap-3 py-3.5 sm:gap-3.5`}
      style={{ color: INK, ...style }}
    >
      {color ? <i aria-hidden className="block h-2.5 w-2.5 rounded-[3px]" style={{ background: color }} /> : null}
      {logo ? <Logo src={logo} name="" size={28} /> : icon ? (
        <span aria-hidden className="flex h-7 w-7 items-center justify-center rounded-[7px] [&_svg]:h-4 [&_svg]:w-4" style={{ background: FILL, color: MUTED }}>{icon}</span>
      ) : <span />}
      <div className="min-w-0">
        <p className="text-[15px] font-semibold">{name}</p>
        {hint ? <p className="mt-0.5 text-[12.5px]" style={{ color: SOFT }}>{hint}</p> : null}
      </div>
      <span className="min-w-[3ch] text-right text-[15px] tabular-nums">{count}</span>
      <span className="min-w-[4.5ch] text-right text-[15px] font-semibold tabular-nums">{money ?? ""}</span>
    </div>
  );
}

export function Stat({ label, value, hint, wide }: { label: string; value: React.ReactNode; hint?: string; wide?: boolean }) {
  return (
    <div className={wide ? "col-span-2 min-w-0 sm:col-span-1" : "min-w-0"}>
      <p className="text-[13px]" style={{ color: SOFT }}>{label}</p>
      <p className="mt-1.5 text-[34px] font-semibold leading-tight tracking-tight tabular-nums" style={{ color: INK }}>{value}</p>
      {hint ? <p className="mt-1 text-[12.5px]" style={{ color: SOFT }}>{hint}</p> : null}
    </div>
  );
}

export function Banner({
  icon, tone, title, children, action,
}: { icon: React.ReactNode; tone: string; title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-3 rounded-2xl px-[18px] py-4" style={{ background: FILL }}>
      <span className="shrink-0 [&_svg]:h-5 [&_svg]:w-5" style={{ color: tone }}>{icon}</span>
      <div className="min-w-0 flex-1 basis-[220px] text-[14px] leading-normal">
        <p className="font-semibold" style={{ color: INK }}>{title}</p>
        <p style={{ color: MUTED }}>{children}</p>
      </div>
      {action}
    </div>
  );
}
