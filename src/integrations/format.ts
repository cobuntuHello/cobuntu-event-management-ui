/** "€540", "€12.50": minor units, with cents only when there are some. */
export function money(minor: number | null | undefined, currency: string | null | undefined): string | null {
  if (minor == null) return null;
  const code = (currency || "EUR").toUpperCase();
  try {
    const f = new Intl.NumberFormat(undefined, { style: "currency", currency: code });
    const digits = f.resolvedOptions().maximumFractionDigits ?? 2;
    const major = minor / 10 ** digits;
    if (digits > 0 && Number.isInteger(major)) {
      return new Intl.NumberFormat(undefined, { style: "currency", currency: code, minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(major);
    }
    return f.format(major);
  } catch {
    return `${code} ${(minor / 100).toFixed(2)}`;
  }
}

/** "Fri 18 Dec, 19:30" in the reader's own locale. */
export function nightLabel(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}
