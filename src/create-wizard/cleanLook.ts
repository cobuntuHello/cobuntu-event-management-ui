/**
 * The event creation wizard's clean look (T-527, 16 Dec 2026).
 *
 * The wizard's chrome comes from management-ui-shared's `cw2` set: thick
 * bottom borders, hover bounce, a tilted badge with twinkling stars, a fat
 * progress bar with a riding knob, a brand-tinted wash. Products and courses
 * still use it as it is. This overrides it for EVENTS ONLY, from here, so the
 * shared package does not change under them: every rule is scoped to
 * `.cw2-clean`, which the event wizard puts on its own root AND on `<body>`
 * while it is mounted (the app mounts windows on `<body>`, outside the root).
 *
 * ── The rules it follows ────────────────────────────────────────────────────
 *
 *  - Depth, not colour. Cards, rows and windows lift off the page with a soft
 *    layered shadow and an inner top highlight. Every shade is a grey or ink,
 *    never the community's brand colour: the wizard is white label, so nothing
 *    here may depend on, or fight, a brand.
 *  - The page is white. The warm wash and the drifting aura are gone.
 *  - Nothing bounces, tilts or twinkles. The step still moves to the next with
 *    a short, plain fade.
 *  - A picked choice is shown by a thicker ink border and a check, not a colour.
 *
 * `!important` is used on purpose: the shared rules are written with the same
 * or higher specificity and some set inline styles. Scoping to `.cw2-clean`
 * keeps the blast radius to this wizard.
 */
const INK = "var(--text-color,#18181b)";
const RAISED = "0 1px 0 var(--mg-shine,rgba(255,255,255,.9)) inset,0 1px 2px rgba(24,24,27,.07),0 6px 14px -6px rgba(24,24,27,.14)";
const RAISED_HOVER = "0 1px 0 var(--mg-shine,rgba(255,255,255,.9)) inset,0 2px 4px rgba(24,24,27,.09),0 10px 20px -8px rgba(24,24,27,.20)";
const SURFACE = "var(--mg-paper,linear-gradient(180deg,#fff 0%,#fafafa 100%))";
const HAIR = "1px solid color-mix(in srgb,var(--mg-ink,#18181b) 10%,transparent)";

export const CLEAN_LOOK_CSS = `
.cw2-clean{--primary-btn-bg:var(--mg-fill,var(--mg-ink,#18181b));--brand-contrast:var(--mg-on-fill,var(--mg-on-ink,#fff));--cw2-accent:${INK};--cw2-edge:${INK};--cw2-wash:var(--mg-wash,#fafafa);--cw2-line:color-mix(in srgb,var(--mg-ink,#18181b) 10%,transparent);
  /* The form's own pieces (calendar page header, date pills, "done" checks) read these. The community's colour where the app names it, ink where it does not (admin). */
  --brand-color:var(--mg-accent,var(--mg-ink,#18181b));--brand-on:var(--mg-on-accent,var(--mg-on-ink,#fff));--brand-text:var(--mg-ink,#18181b);--cw2-pill:var(--mg-well-flat,#e9e9eb)}

/* Page: white, no wash, no drifting aura */
.cw2-clean .cw2-shell{background:var(--mg-paper,#fff)!important}
.cw2-clean .cw2-shell::before{display:none!important}

/* Rows, cards and picks: hairline + raised, never a thick bottom edge or a bounce */
.cw2-clean .cw2 .cw2-row,.cw2-clean .cw2 .cw2-card,.cw2-clean .cw2 .cw2-pick,.cw2-clean .cw2 .cw2-don .group{
  background:${SURFACE}!important;border:${HAIR}!important;border-bottom-width:1px!important;border-radius:14px!important;
  box-shadow:${RAISED}!important;transform:none!important;transition:box-shadow .15s ease,border-color .15s ease!important}
.cw2-clean .cw2 .cw2-row:hover,.cw2-clean .cw2 .cw2-card[data-interactive]:hover,.cw2-clean .cw2 .cw2-pick:hover:not(:disabled),.cw2-clean .cw2 .cw2-don .group:hover{
  border-color:color-mix(in srgb,var(--mg-ink,#18181b) 22%,transparent)!important;box-shadow:${RAISED_HOVER}!important;transform:none!important}
.cw2-clean .cw2 .cw2-row:active{transform:none!important;box-shadow:0 1px 2px rgba(24,24,27,.10) inset!important}
.cw2-clean .cw2 .cw2-pick[aria-checked=true],.cw2-clean .cw2 .cw2-pick[aria-pressed=true]{border:2px solid var(--mg-edge,${INK})!important;background:var(--mg-paper,#fff)!important}
.cw2-clean .cw2 .cw2-row .cw2-t b{font-weight:600}

/* Existing form rows (EventForm's own cards) get the same lift */
.cw2-clean .cw2-form .rounded-2xl.bg-zinc-50{background:${SURFACE}!important;border:${HAIR}!important;box-shadow:${RAISED}!important}
.cw2-clean .cw2-form button.rounded-2xl.bg-zinc-50:hover,.cw2-clean .cw2-form [role=button].rounded-2xl.bg-zinc-50:hover{border-color:color-mix(in srgb,var(--mg-ink,#18181b) 22%,transparent)!important;box-shadow:${RAISED_HOVER}!important}

/* Icon wells: embossed neutral discs, no tint, no wobble */
.cw2-clean .cw2 .cw2-bub,.cw2-clean .cw2 .cw2-pick .cw2-bub,.cw2-clean .cw2 .cw2-don .group>div:first-child{
  background:var(--mg-well-flat,linear-gradient(180deg,#fff,#f1f1f2))!important;color:var(--mg-ink2,#52525b)!important;border-radius:999px!important;
  box-shadow:0 1px 0 var(--mg-shine,#fff) inset,0 0 0 1px rgba(24,24,27,.08),0 1px 2px rgba(24,24,27,.10)!important;transform:none!important}
.cw2-clean .cw2 .cw2-row:hover .cw2-bub,.cw2-clean .cw2 .cw2-pick:hover .cw2-bub{transform:none!important}
.cw2-clean .cw2-form .emui-ib-ico,.cw2-clean .cw2-form .emui-tip-ico{box-shadow:0 0 0 1px rgba(24,24,27,.06)!important}

/* The form's detail rows (location, description, category, tags, registration form): the small tinted discs become the same embossed neutral wells,
   and an empty row's title reads like an answered one (dark, semibold) instead of a muted placeholder */
.cw2-clean .cw2-form .rounded-full.bg-green-100,.cw2-clean .cw2-form .rounded-full.bg-amber-100,.cw2-clean .cw2-form .rounded-full.bg-purple-100,.cw2-clean .cw2-form .rounded-full.bg-indigo-100,.cw2-clean .cw2-form .rounded-full.bg-emerald-100{
  width:32px!important;height:32px!important;background:var(--mg-well-flat,linear-gradient(180deg,#fff,#f1f1f2))!important;color:var(--mg-ink2,#52525b)!important;
  box-shadow:0 1px 0 var(--mg-shine,#fff) inset,0 0 0 1px rgba(24,24,27,.08),0 1px 2px rgba(24,24,27,.10)!important}
.cw2-clean .cw2-form .rounded-full.bg-green-100 svg,.cw2-clean .cw2-form .rounded-full.bg-amber-100 svg,.cw2-clean .cw2-form .rounded-full.bg-purple-100 svg,.cw2-clean .cw2-form .rounded-full.bg-indigo-100 svg,.cw2-clean .cw2-form .rounded-full.bg-emerald-100 svg{
  width:16px!important;height:16px!important;color:var(--mg-ink2,#52525b)!important}
.cw2-clean .cw2-form button.rounded-2xl.bg-zinc-50 .flex-1>.block.text-sm{color:var(--mg-ink,#18181b)!important;font-weight:600!important}


/* The date block: a raised white card like every other card on the step, its date, time and timezone buttons raised like the clickable cards */
.cw2-clean .cw2-form .cw2-datepanel{background:${SURFACE}!important;border:${HAIR}!important;box-shadow:${RAISED}!important;border-radius:14px!important;padding:14px 16px!important}
.cw2-clean .cw2-form .cw2-datepanel [class*="bg-zinc-50"]{background:${SURFACE}!important;border:${HAIR}!important;box-shadow:${RAISED}!important;border-radius:12px!important;transform:none!important}
.cw2-clean .cw2-form .cw2-datepanel [class*="bg-zinc-50"]:hover{border-color:color-mix(in srgb,var(--mg-ink,#18181b) 22%,transparent)!important;box-shadow:${RAISED_HOVER}!important}
.cw2-clean .cw2-form .cw2-datepanel button svg,.cw2-clean .cw2-form .cw2-datepanel [class*="bg-zinc-50"] svg{color:var(--mg-ink2,#52525b)!important}
.cw2-clean .cw2-form .cw2-datepanel .text-zinc-700{color:var(--mg-ink,#18181b)!important}
.cw2-clean .cw2-form .cw2-cal-page{animation:none!important;transform:none!important}


/* The event name: a raised white field like the other cards, a hairline at rest, an ink border and a soft ring on focus. The generic input rule above would flatten it to a 10px-radius hairline, so this repeats the class to outrank it. */
.cw2-clean .cw2-shell input.cw2-name.cw2-name.cw2-name.cw2-name.cw2-name.cw2-name{border:1px solid color-mix(in srgb,var(--mg-ink,#18181b) 16%,transparent)!important;border-radius:14px!important;background:${SURFACE}!important;color:var(--mg-ink,#18181b)!important;font-weight:600!important;
  box-shadow:${RAISED}!important}
.cw2-clean .cw2-shell input.cw2-name.cw2-name.cw2-name.cw2-name.cw2-name.cw2-name:focus{border-color:var(--mg-ink,#18181b)!important;box-shadow:0 0 0 1px #18181b,0 0 0 5px rgba(24,24,27,.08)!important}
.cw2-clean .cw2-shell input.cw2-name.cw2-name.cw2-name.cw2-name.cw2-name.cw2-name[aria-invalid=true]{border-color:#dc2626!important}
.cw2-clean .cw2-shell input.cw2-name.cw2-name.cw2-name.cw2-name.cw2-name.cw2-name[aria-invalid=true]:focus{box-shadow:0 0 0 1px #dc2626,0 0 0 5px rgba(220,38,38,.10)!important}
.cw2-clean .cw2-shell input.cw2-name::placeholder{color:#71717a!important;font-weight:500!important;opacity:1}


/* No "New" badges anywhere */
.cw2-clean .cw2 .cw2-new{display:none!important}

/* Toggle: the community's colour when on, a plain knob with a small shadow, a short slide */
.cw2-clean .cw2 .cw2-tog{background:var(--mg-track,#d4d4d8)!important;box-shadow:0 1px 2px rgba(24,24,27,.12) inset}
.cw2-clean .cw2 .cw2-tog::after{box-shadow:0 1px 2px rgba(24,24,27,.28);transition:left .18s ease!important}
/* The knob follows the fill: on a pale brand, or on ink that is white, a white knob would vanish. */
.cw2-clean .cw2 .cw2-tog[data-on=true]::after,.cw2-clean [role=switch][data-state=checked]>span{background-color:var(--mg-on-accent,var(--mg-on-ink,#fff))!important}
.cw2-clean .cw2 .cw2-tog[data-on=true],.cw2-clean .cw2 .cw2-row[role=switch]>.cw2-tog[data-on=true]{background:var(--mg-accent,var(--mg-ink,#18181b))!important}

/* Add ticket: a quiet dashed box */
.cw2-clean .cw2 .cw2-add{border:1px dashed color-mix(in srgb,var(--mg-ink,#18181b) 22%,transparent)!important;border-radius:14px!important;background:var(--mg-paper,rgba(255,255,255,.7))!important;color:var(--mg-ink2,#3f3f46)!important}
.cw2-clean .cw2 .cw2-add:hover{border-color:color-mix(in srgb,var(--mg-ink,#18181b) 40%,transparent)!important;background:var(--mg-paper,#fff)!important;color:var(--mg-ink,#18181b)!important}

/* Step title: no tilted badge, no stars */
.cw2-clean .cw2 .cw2-badge{background:var(--mg-well-flat,linear-gradient(180deg,#fff,#f1f1f2))!important;color:var(--mg-ink,#27272a)!important;border-radius:14px!important;transform:none!important;animation:none!important;
  box-shadow:0 1px 0 var(--mg-shine,#fff) inset,0 0 0 1px rgba(24,24,27,.08),0 2px 6px rgba(24,24,27,.10)!important}
.cw2-clean .cw2 .cw2-badge .cw2-twinkle{display:none!important}

/* The step title stands alone, as in the mock: no icon tile beside it */
.cw2-clean .cw2 .cw2-badge{display:none!important}
.cw2-clean .cw2 h2{font-weight:600}

/* Progress: a thin track, an ink fill, no riding knob, no shine */
.cw2-clean .cw2 [role=progressbar]{height:6px!important;background:rgba(24,24,27,.08)!important;box-shadow:none!important;margin-top:12px!important}
.cw2-clean .cw2 [role=progressbar]>div{background:var(--mg-accent,var(--mg-ink,#18181b))!important;transition:width .3s ease!important;animation:none!important}
.cw2-clean .cw2 [role=progressbar]>div>span{display:none!important}
.cw2-clean .cw2 [role=progressbar]>span[aria-hidden]{display:none!important}
.cw2-clean .cw2 .cw2-shine::after{display:none!important}
.cw2-clean .cw2 [role=progressbar]+*{margin-top:0}

/* Motion: a short plain fade between steps, nothing springs */
.cw2-clean .cw2-stage.cw2-go>*,.cw2-clean .cw2-stage.cw2-go .cw2-rows>*{animation:cw2-clean-fade .22s ease both!important;animation-delay:0s!important}
@keyframes cw2-clean-fade{from{opacity:0}to{opacity:1}}

/* Windows: a calm raised sheet */
.cw2-clean .cw2-window{border-radius:16px!important;box-shadow:0 0 0 1px rgba(24,24,27,.06),0 24px 60px -12px rgba(24,24,27,.30)!important;padding:24px!important}
.cw2-clean .cw2-window [data-slot=dialog-footer],.cw2-clean .cw2-window footer{margin:20px -24px -24px!important;padding:16px 24px!important;border-radius:0 0 16px 16px!important}
.cw2-clean .cw2-window h2{font-size:20px!important;font-weight:600!important}
/* Not bare fields (.cw2-bare): their container draws them (the ticket's name box, the stub's big price). */
.cw2-clean .cw2-shell input:not([type=checkbox]):not([type=radio]):not([role=switch]):not([type=range]):not(.cw2-bare),.cw2-clean .cw2-shell textarea,.cw2-clean .cw2-shell select,
.cw2-clean .cw2-window input:not([type=checkbox]):not([type=radio]):not([role=switch]):not([type=range]):not(.cw2-bare),.cw2-clean .cw2-window textarea,.cw2-clean .cw2-window select{
  border:1px solid color-mix(in srgb,var(--mg-ink,#18181b) 16%,transparent)!important;border-radius:10px!important}
.cw2-clean .cw2-shell input:focus,.cw2-clean .cw2-shell textarea:focus,.cw2-clean .cw2-shell select:focus,.cw2-clean .cw2-window input:focus,.cw2-clean .cw2-window textarea:focus,.cw2-clean .cw2-window select:focus{
  border-color:var(--mg-ink,#18181b)!important;box-shadow:0 0 0 3px rgba(24,24,27,.08)!important}
.cw2-clean .cw2-shell .rounded-xl.border,.cw2-clean .cw2-shell .rounded-2xl.border,.cw2-clean .cw2-window .rounded-xl.border,.cw2-clean .cw2-window .rounded-2xl.border,
.cw2-clean .cw2-shell .rounded-2xl.bg-zinc-50,.cw2-clean .cw2-shell .rounded-xl.bg-zinc-50{border:${HAIR}!important;border-bottom-width:1px!important;border-radius:14px!important;box-shadow:${RAISED}!important}
.cw2-clean .cw2-window .flex.flex-wrap>button:not([data-slot]),.cw2-clean .cw2-shell .flex.flex-wrap>button.border{border:${HAIR}!important;border-bottom-width:1px!important;box-shadow:${RAISED}!important;transform:none!important}
.cw2-clean .cw2-window .flex.flex-wrap>button[aria-pressed=true],.cw2-clean .cw2-window .flex.flex-wrap>button[aria-checked=true],.cw2-clean .cw2-window .flex.flex-wrap>button[data-state=on]{border:2px solid var(--mg-edge,var(--mg-ink,#18181b))!important;background:var(--mg-paper,#fff)!important}
.cw2-clean .cw2-window label.uppercase,.cw2-clean .cw2-shell label.uppercase{color:var(--mg-ink2,#52525b)!important}

/* Buttons: the secondary is a lifted white button, the primary is ink with a soft top highlight */
.cw2-clean button[type=button].cursor-pointer.font-semibold{box-shadow:0 1px 0 var(--mg-shine,rgba(255,255,255,.18)) inset,0 2px 4px rgba(24,24,27,.22),0 8px 16px -8px rgba(24,24,27,.4)}

/* Date, time and timezone pickers (T-532). The popovers portal to <body>, which carries .cw2-clean while the wizard is mounted. */
.cw2-clean .cw2-raised{background:${SURFACE};border:${HAIR};box-shadow:${RAISED}}
.cw2-clean .cw2-raised:hover{border-color:color-mix(in srgb,var(--mg-ink,#18181b) 22%,transparent)}
.cw2-clean .cw2-pop{background:var(--mg-paper,#fff)!important;border:${HAIR}!important;border-radius:16px!important;box-shadow:0 2px 6px rgba(24,24,27,.06),0 14px 36px rgba(24,24,27,.14)!important}
.cw2-clean .cw2-form .cw2-datepanel [data-state=open][data-state=open]{border-color:${INK}!important;box-shadow:0 0 0 4px rgba(24,24,27,.08)!important}
@media (max-width:639px){
  /* On a phone the picker is a bottom sheet: pinned to the bottom edge, rounded on top, the page dimmed behind it by an oversized shadow (a tap on the dimmed page still dismisses it). */
  .cw2-clean [data-radix-popper-content-wrapper]:has(>.cw2-sheet){position:fixed!important;left:0!important;right:0!important;top:auto!important;bottom:0!important;transform:none!important;width:100%!important;min-width:0!important;z-index:260!important}
  .cw2-clean .cw2-sheet{width:100%!important;max-width:100%!important;max-height:82vh;overflow-y:auto;border-radius:22px 22px 0 0!important;border-bottom:0!important;padding-bottom:max(18px,env(safe-area-inset-bottom))!important;box-shadow:0 0 0 100vmax rgba(24,24,27,.38),0 -8px 30px rgba(24,24,27,.16)!important}
  .cw2-clean .cw2-sheet::before{content:"";display:block;width:40px;height:5px;border-radius:999px;background:var(--mg-track,#d4d4d8);margin:0 auto 12px}
}

@media (prefers-reduced-motion:reduce){.cw2-clean *,.cw2-clean *::before,.cw2-clean *::after{animation:none!important;transition:none!important}}
`;
