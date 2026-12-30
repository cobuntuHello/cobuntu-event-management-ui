"use client";

import * as React from "react";
import { ModalShell, V2WindowProvider, WizardMotionStyles } from "@cobuntu/management-ui-shared";
import { ACTION_TONES, ActionIcon, type ActionTone } from "../page/sections/actionTones";

/**
 * The window every quick action opens (Share, Group chat, Duplicate, Private
 * hire, Add-ons, Publish/Unpublish, Delete).
 *
 * It is the creation wizard's v2 window (the shared ModalShell inside a
 * V2WindowProvider), so the manage page's dialogs look like the wizard's: the
 * tilted badge, the big title, the white footer bar. The badge takes the
 * colour of the tile that opened it (actionTones), so the dialog visibly
 * belongs to its button.
 *
 * On a phone (<640px) the window becomes a bottom sheet with full-width,
 * stacked buttons, the primary one nearest the thumb.
 */
export interface ActionDialogProps {
  tone: ActionTone;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  onClose: () => void;
  /** The buttons. Wrap them in <DialogButtons>. */
  footer?: React.ReactNode;
  children?: React.ReactNode;
}

export function ActionDialog({ tone, title, subtitle, onClose, footer, children }: ActionDialogProps) {
  return (
    <V2WindowProvider>
      <WizardMotionStyles />
      <style>{ACTION_DIALOG_CSS}</style>
      <ModalShell
        onClose={onClose}
        title={title}
        subtitle={subtitle}
        icon={<ActionIcon tone={tone} size={26} />}
        footer={footer}
        width="w-full sm:w-[480px]"
        maxHeight="90vh"
        className={`emui-act emui-act-${tone} emui-sheet`}
      >
        {children}
      </ModalShell>
    </V2WindowProvider>
  );
}

/** The footer row: secondary first, primary last (on a phone: primary on top). */
export function DialogButtons({ children }: { children: React.ReactNode }) {
  return <div className="emui-foot">{children}</div>;
}

type ButtonVariant = "secondary" | "primary" | "warn" | "danger";

export function DialogButton({
  variant = "secondary",
  className,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  const v = { secondary: "emui-btn-s", primary: "emui-btn-p", warn: "emui-btn-warn", danger: "emui-btn-danger" }[variant];
  return <button type="button" {...rest} className={["emui-btn", v, className].filter(Boolean).join(" ")} />;
}

/** A tinted callout: an icon square and a bold line over a plain one. */
export function DialogNote({
  tone,
  icon,
  title,
  children,
}: {
  tone: "amber" | "red" | "green" | "neutral";
  icon: React.ReactNode;
  title: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className={`emui-note emui-note-${tone}`}>
      <span className="emui-note-ico" aria-hidden="true">{icon}</span>
      <div className="min-w-0">
        <p className="emui-note-t">{title}</p>
        {children ? <p className="emui-note-b">{children}</p> : null}
      </div>
    </div>
  );
}

/** Small sentence-case section label, as in the wizard. */
export function DialogSection({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="emui-sec">
      <h3 className="emui-lbl">{label}</h3>
      {children}
    </section>
  );
}

const toneRules = (Object.keys(ACTION_TONES) as ActionTone[])
  .map((k) => `.emui-act-${k}{--pw-c:${ACTION_TONES[k].fg};--pw-cd:${ACTION_TONES[k].edge};--pw-cl:${ACTION_TONES[k].bg}}`)
  .join("\n");

export const ACTION_DIALOG_CSS = `${toneRules}
.emui-foot{display:flex;justify-content:flex-end;align-items:center;gap:10px}
.emui-btn{font:inherit;font-size:14.5px;font-weight:500;line-height:1;height:46px;padding:0 20px;border-radius:10px;display:inline-flex;align-items:center;justify-content:center;gap:8px;cursor:pointer;border:0;white-space:nowrap;box-sizing:border-box;transition:background-color .15s ease,filter .15s ease}
.emui-btn-s{background:color-mix(in srgb,var(--mg-ink,#151515) 4%,transparent);color:var(--mg-ink,#151515)}
.emui-btn-s:hover:not(:disabled){background:color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent)}
.emui-btn-p{background:var(--primary-btn-bg,var(--brand-color,#cc8450));color:var(--brand-contrast,#fff)}
.emui-btn-warn{background:#b45309;color:#fff}
.emui-btn-danger{background:#c0392b;color:#fff}
.emui-btn-p:hover:not(:disabled),.emui-btn-warn:hover:not(:disabled),.emui-btn-danger:hover:not(:disabled){filter:brightness(.94)}
.emui-btn:disabled{opacity:.4;cursor:not-allowed}
.emui-btn:focus-visible{outline:2px solid var(--brand-color,#cc8450);outline-offset:2px}
.emui-sec+.emui-sec,.emui-sec+.emui-note,.emui-note+.emui-sec{margin-top:22px}
.emui-lbl{margin:0 0 10px;font-size:12.5px;font-weight:500;color:color-mix(in srgb,var(--mg-ink,#151515) 44%,transparent)}
.emui-note{display:flex;gap:12px;align-items:flex-start;padding:14px 16px;border-radius:12px;font-size:13.5px;line-height:1.5}
.emui-note+.emui-note{margin-top:10px}
.emui-note-ico{width:32px;height:32px;border-radius:999px;background:var(--mg-paper,#fff);display:flex;align-items:center;justify-content:center;flex:none}
.emui-note-t{margin:0;font-size:14px;font-weight:600}
.emui-note-b{margin:2px 0 0}
.emui-note-amber{background:var(--mg-warn-wash,#fdf3e4);color:var(--mg-warn,#5c2d0c)}.emui-note-amber .emui-note-ico{color:var(--mg-warn,#b45309)}
.emui-note-red{background:var(--mg-danger-wash,#fdecea);color:var(--mg-danger,#6e1710)}.emui-note-red .emui-note-ico{color:var(--mg-danger,#b42318)}
.emui-note-green{background:var(--mg-ok-wash,#e8f6ee);color:var(--mg-ok,#14532d)}.emui-note-green .emui-note-ico{color:var(--mg-ok,#1a7f45)}
.emui-note-neutral{background:color-mix(in srgb,var(--mg-ink,#151515) 4%,transparent);color:var(--mg-ink2,#3f3f46)}.emui-note-neutral .emui-note-ico{color:color-mix(in srgb,var(--mg-ink,#151515) 64%,transparent)}
.emui-rows{border:1px solid color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent);border-radius:14px;background:var(--mg-paper,#fff);overflow:hidden}
.emui-rows>*+*{border-top:1px solid color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent)}
.emui-row{display:flex;align-items:center;gap:12px;min-height:60px;padding:0 14px}
.emui-av{width:36px;height:36px;border-radius:999px;display:flex;align-items:center;justify-content:center;font-weight:600;font-size:13px;flex:none;background:color-mix(in srgb,var(--mg-ink,#151515) 6%,transparent);color:color-mix(in srgb,var(--mg-ink,#151515) 64%,transparent)}
.emui-pill{display:inline-flex;align-items:center;min-height:24px;padding:0 10px;border-radius:999px;font-size:12px;font-weight:600;white-space:nowrap}
.emui-opt{display:flex;gap:12px;align-items:flex-start;width:100%;box-sizing:border-box;text-align:left;font:inherit;color:var(--mg-ink,#18181b);padding:14px 16px;background:var(--mg-paper,#fff);border:1px solid color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent);border-radius:14px;cursor:pointer;transition:border-color .15s ease,box-shadow .15s ease}
.emui-opt:hover{border-color:color-mix(in srgb,var(--mg-ink,#151515) 20%,transparent)}
.emui-opt[aria-checked=true]{border-color:var(--brand-color,#cc8450);box-shadow:inset 0 0 0 1px var(--brand-color,#cc8450)}
.emui-opt+.emui-opt{margin-top:10px}
.emui-dot{margin-top:2px;width:18px;height:18px;border-radius:999px;border:2px solid var(--mg-line,#d4d4d8);flex:none;display:flex;align-items:center;justify-content:center}
.emui-opt[aria-checked=true] .emui-dot{border-color:var(--brand-color,#cc8450)}
.emui-opt[aria-checked=true] .emui-dot::after{content:"";width:8px;height:8px;border-radius:999px;background:var(--brand-color,#cc8450)}
@keyframes emuiSheetUp{from{transform:translateY(40px);opacity:.4}}
@media (max-width:639px){
  [data-testid=modal-backdrop]:has(>.emui-sheet){align-items:flex-end;padding:0}
  .emui-sheet{width:100%!important;max-height:92vh!important;border-radius:16px 16px 0 0!important;animation:emuiSheetUp .25s ease-out}
  .emui-sheet>footer{border-radius:0!important;padding-bottom:max(16px,env(safe-area-inset-bottom))!important}
  .emui-foot{flex-direction:column-reverse;align-items:stretch}
  .emui-foot .emui-btn{width:100%}
}
@media (prefers-reduced-motion:reduce){.emui-sheet{animation:none}.emui-btn{transition:none}}
`;
