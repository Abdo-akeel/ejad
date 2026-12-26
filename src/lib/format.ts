const DIGITS = "٠١٢٣٤٥٦٧٨٩";
/** لوحة المفاتيح العربية تكتب فاصل الآلاف ٬ والفاصلة العشرية ٫ */
export const toLatinDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => String(DIGITS.indexOf(d))).replaceAll("٬", "").replaceAll("٫", ".");

/** الوحدة كما تظهر في كل الجداول والتقارير: د.ل للدينار */
export const currencyUnit = (currency: string) => ({ LYD: "د.ل", USD: "$", EUR: "€" })[currency] ?? currency;
export function money(v: number | string, currency = "LYD") {
  const n = Number(v);
  const s = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 }).format(n);
  const unit = currencyUnit(currency);
  // العزل يبقي إشارة السالب يسار الرقم داخل نص عربي
  return `${n < 0 ? `\u2066${s}\u2069` : s} ${unit}`;
}
export const num = (v: number) => new Intl.NumberFormat("en-US").format(v);

const tz = "Africa/Tripoli";
export const fmtDate = (d: Date | string) =>
  new Intl.DateTimeFormat("ar-LY-u-nu-latn", { day: "numeric", month: "long", year: "numeric", timeZone: tz }).format(new Date(d));
export const fmtDateTime = (d: Date | string) =>
  new Intl.DateTimeFormat("ar-LY-u-nu-latn", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: tz }).format(new Date(d));
/** تاريخ اليوم في طرابلس بصيغة YYYY-MM-DD */
export const tripoliToday = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);

export function ago(d: Date | string) {
  const m = Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60000));
  if (m < 1) return "الآن";
  if (m < 60) return `قبل ${m} د`;
  if (m < 1440) return `قبل ${Math.floor(m / 60)} س`;
  return `قبل ${Math.floor(m / 1440)} يوم`;
}

/** يوحّد الهاتف إلى صيغة دولية بلا +، والافتراضي ليبيا. يعيد null إن كان غير صالح */
export function normalizePhone(raw: string): string | null {
  const s = toLatinDigits(raw).replace(/[^\d+]/g, "");
  let d = s.replace(/\+/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  else if (!s.startsWith("+") && d.startsWith("0")) d = `218${d.slice(1)}`;
  else if (!s.startsWith("+") && d.length === 9 && d.startsWith("9")) d = `218${d}`;
  if (d.startsWith("2180")) d = `218${d.slice(4)}`;
  if (d.startsWith("218")) return /^2189\d{8}$/.test(d) ? d : null;
  return s.startsWith("+") || s.startsWith("00") ? (/^\d{8,15}$/.test(d) ? d : null) : null;
}
export const waLink = (phone: string, text: string) => `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
