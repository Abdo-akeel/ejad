import type { BudgetPeriod, LegalStatus, NeedLevel, PropertyType, Purpose, RentPayment } from "@/generated/prisma/enums";
import { acceptedTypes, monthlyBudget, RENT_PAYMENT, TYPE, wantedTypes } from "@/lib/labels";

/** عقار من نوع قريب يخسر هذه الحصة من نسبته، فيبقى بعد النوع المطلوب حين يتساويان */
const SIMILAR_FACTOR = 0.85;
const PAYMENTS = Object.keys(RENT_PAYMENT);

export type MatchRequest = {
  purpose: Purpose;
  type: PropertyType | null;
  altTypes: PropertyType[];
  cityId: string | null;
  areaId: string | null;
  altAreaIds: string[];
  budgetMax: number | null;
  budgetPeriod?: BudgetPeriod | null;
  currency: string;
  sizeMin: number | null;
  sizeMax: number | null;
  floorMin: number | null;
  floorMax: number | null;
  furnished: boolean | null;
  rentPayment: RentPayment | null;
  leaseMonths: number | null;
  legalStatus: LegalStatus | null;
  legalLevel: NeedLevel | null;
  amenities: { key: string; level: NeedLevel }[];
};
export type MatchProperty = {
  purpose: Purpose;
  type: PropertyType;
  cityId: string;
  areaId: string;
  price: number;
  currency: string;
  size: number;
  floor: number | null;
  furnished: boolean | null;
  rentPayment: RentPayment | null;
  leaseMonths: number | null;
  legalStatus: LegalStatus | null;
  amenities: string[];
};
export type Weights = { price: number; area: number; size: number; amenities: number; floor: number; budgetOver: number; sizeTolerance: number };
export type MatchResult = { eligible: boolean; score: number; blockers: string[]; notes: { ok: boolean; text: string }[]; diff: string[] };

/**
 * نسبة المطابقة. الشرط الإلزامي يستبعد العقار، والمفضّل يؤثر في النسبة فقط.
 * المعيار الذي لم يحدده العميل يُحسب كاملاً حتى لا يُعاقب عقار بسبب فراغ في الطلب.
 */
export function match(r: MatchRequest, p: MatchProperty, rates: Record<string, number>, w: Weights, names: Record<string, string> = {}): MatchResult {
  const blockers: string[] = [];
  const notes: MatchResult["notes"] = [];
  const note = (ok: boolean, text: string) => notes.push({ ok, text });

  if (r.purpose !== p.purpose) blockers.push("الغرض مختلف");
  const similar = !!r.type && !wantedTypes(r).includes(p.type);
  if (similar && !acceptedTypes(r).includes(p.type)) blockers.push("نوع العقار مختلف");
  else if (similar) note(false, `نوع قريب من المطلوب: ${TYPE[p.type]}`);
  if (r.cityId && r.cityId !== p.cityId) blockers.push("المدينة مختلفة");

  let price = w.price;
  if (r.budgetMax) {
    const rr = rates[r.currency];
    const pr = rates[p.currency];
    if (!rr || !pr) blockers.push("سعر الصرف غير محدد");
    else {
      const over = ((p.price * pr) / (monthlyBudget(r.budgetMax, r.budgetPeriod) * rr) - 1) * 100;
      if (over > w.budgetOver + 1e-9) blockers.push(`السعر أعلى من الميزانية بنسبة ${Math.ceil(over)}%`);
      else if (over > 1e-9) {
        price = w.price * (1 - over / w.budgetOver);
        note(false, `أعلى من الميزانية بنسبة ${Math.max(1, Math.round(over))}%`);
      } else note(true, "ضمن الميزانية");
    }
  }

  let area = w.area;
  if (r.areaId) {
    if (r.areaId === p.areaId) note(true, "المنطقة المطلوبة");
    else if (r.altAreaIds.includes(p.areaId)) {
      area = (w.area * 2) / 3;
      note(true, "منطقة بديلة مقبولة");
    } else {
      area = 0;
      note(false, "منطقة أخرى في المدينة نفسها");
    }
  }

  let size = w.size;
  const gap = r.sizeMin && p.size < r.sizeMin ? (r.sizeMin - p.size) / r.sizeMin : r.sizeMax && p.size > r.sizeMax ? (p.size - r.sizeMax) / r.sizeMax : 0;
  if (gap > 0) {
    size = w.size * Math.max(0, 1 - (gap * 100) / w.sizeTolerance);
    note(false, p.size < (r.sizeMin ?? 0) ? "أصغر من المساحة المطلوبة" : "أكبر من المساحة المطلوبة");
  } else if (r.sizeMin || r.sizeMax) note(true, "المساحة مناسبة");

  let preferred = 0;
  let met = 0;
  for (const a of r.amenities) {
    const has = p.amenities.includes(a.key);
    const name = names[a.key] ?? a.key;
    if (a.level === "mandatory") has ? note(true, name) : blockers.push(`ينقصه شرط إلزامي: ${name}`);
    else {
      preferred++;
      if (has) met++;
      note(has, has ? name : `بدون ${name} (مفضّل)`);
    }
  }
  if (r.legalStatus && r.legalLevel) {
    const has = r.legalStatus === p.legalStatus;
    if (r.legalLevel === "mandatory") has ? note(true, "الوضع القانوني مطابق") : blockers.push("الوضع القانوني غير مطابق");
    else {
      preferred++;
      if (has) met++;
      note(has, has ? "الوضع القانوني مطابق" : "الوضع القانوني مختلف (مفضّل)");
    }
  }
  // شروط الإيجار تفضيلات: ما لم يُسجَّل في العقار يُعامل كغير مطابق حتى يُسأل عنه المالك
  const term = (known: boolean, ok: boolean, yes: string, no: string, unknown: string) => {
    preferred++;
    if (ok) met++;
    note(ok, ok ? yes : known ? no : unknown);
  };
  if (r.purpose === "rent") {
    if (r.furnished != null) term(p.furnished != null, p.furnished === r.furnished, r.furnished ? "مفروش" : "غير مفروش", r.furnished ? "غير مفروش" : "مفروش", "الفرش غير مسجل");
    if (r.rentPayment) term(!!p.rentPayment, !!p.rentPayment && PAYMENTS.indexOf(p.rentPayment) <= PAYMENTS.indexOf(r.rentPayment), "طريقة الدفع مناسبة", "يطلب مقدّماً أكبر", "طريقة الدفع غير مسجلة");
    if (r.leaseMonths) term(!!p.leaseMonths, !!p.leaseMonths && p.leaseMonths <= r.leaseMonths, "مدة العقد مناسبة", "يطلب مدة عقد أطول", "مدة العقد غير مسجلة");
  }
  const amenities = preferred ? (w.amenities * met) / preferred : w.amenities;

  let floor = w.floor;
  if (r.floorMin != null || r.floorMax != null) {
    const ok = p.floor != null && p.floor >= (r.floorMin ?? -99) && p.floor <= (r.floorMax ?? 999);
    if (!ok) floor = 0;
    note(ok, ok ? "الطابق مناسب" : "الطابق مختلف أو غير مسجل");
  }

  // الفروق كما تُكتب للعميل: بلا «(مفضّل)» ولا الاسم الثاني بين قوسين
  const diff = notes.filter((n) => !n.ok).map((n) => n.text.replace(/\s*\([^)]*\)/g, ""));
  const total = w.price + w.area + w.size + w.amenities + w.floor;
  const eligible = blockers.length === 0;
  return { eligible, score: eligible ? Math.round(((price + area + size + amenities + floor) / total) * 100 * (similar ? SIMILAR_FACTOR : 1)) : 0, blockers, notes, diff };
}
