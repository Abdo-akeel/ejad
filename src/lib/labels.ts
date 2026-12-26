import { money } from "./format";

export const PURPOSE = { sale: "شراء", rent: "إيجار" } as const;
export const PURPOSE_OFFER = { sale: "للبيع", rent: "للإيجار" } as const;
export const CATEGORY = { residential: "سكني", commercial: "تجاري", investment: "استثماري" } as const;
export const TYPE = {
  apartment: "شقة",
  house: "منزل",
  villa: "فيلا",
  floor: "دور كامل",
  shop: "محل تجاري",
  showroom: "صالة عرض",
  office: "مكتب",
  office_apartment: "شقة مكتبية",
  warehouse: "مخزن",
  hangar: "هنقر",
  building: "عمارة",
  land: "أرض",
  farm: "مزرعة",
  rest_house: "استراحة",
} as const;
export type TypeKey = keyof typeof TYPE;
export const TYPES_BY_CATEGORY = {
  residential: ["apartment", "house", "villa", "floor", "rest_house"],
  commercial: ["shop", "showroom", "office", "office_apartment", "warehouse", "hangar", "building"],
  investment: ["land", "building", "farm", "rest_house", "shop"],
} as const;
/** أنواع يغني أحدها عن الآخر: تظهر للعميل بنسبة أقل بدل استبعادها */
export const SIMILAR_TYPES: Partial<Record<TypeKey, readonly TypeKey[]>> = { office: ["office_apartment"], office_apartment: ["office"] };
/** الأنواع الإضافية محفوظة JSON في القاعدة، فتُقرأ من هنا دائماً */
export const typeKeys = (v: unknown): TypeKey[] => (Array.isArray(v) ? v.filter((t): t is TypeKey => typeof t === "string" && Object.hasOwn(TYPE, t)) : []);
type Wanted = { type: TypeKey | null; altTypes: unknown };
export const wantedTypes = (r: Wanted): TypeKey[] => (r.type ? [...new Set([r.type, ...typeKeys(r.altTypes)])] : []);
/** كل ما يصلح للطلب: الأنواع المطلوبة وما يقاربها. الفارغ يعني أي نوع */
export const acceptedTypes = (r: Wanted): TypeKey[] => [...new Set(wantedTypes(r).flatMap((t) => [t, ...(SIMILAR_TYPES[t] ?? [])]))];
export const wantedLabel = (r: Wanted & { category: keyof typeof CATEGORY }) => wantedTypes(r).map((t) => TYPE[t]).join(" أو ") || CATEGORY[r.category];

/** ما يميّز كل نوع عن قريبه، حتى يختار العميل النوع الصحيح */
export const TYPE_HINT: Record<TypeKey, string> = {
  apartment: "وحدة سكنية داخل عمارة.",
  house: "حوش أو بيت مستقل بمدخله، وغالباً ملاصق لجيرانه.",
  villa: "بيت مستقل بحديقة أو مساحة تحيط به.",
  floor: "طابق كامل في مبنى، لا تشاركه فيه وحدة أخرى.",
  shop: "محل على الشارع للبيع أو الخدمات.",
  showroom: "مساحة عرض واسعة بواجهة، مثل معارض السيارات والأثاث.",
  office: "مكتب في مبنى إداري أو تجاري.",
  office_apartment: "شقة في عمارة تُستعمل مكتباً أو عيادة.",
  warehouse: "مخزن مغلق للبضائع.",
  hangar: "مبنى معدني بسقف مرتفع للتخزين أو الورش.",
  building: "عمارة كاملة بكل وحداتها.",
  land: "أرض بلا بناء، سكنية أو تجارية.",
  farm: "أرض زراعية، ببناء أو دونه.",
  rest_house: "استراحة للعطلات والمناسبات.",
};

type Detail = "rooms" | "bathrooms" | "floor" | "furnished";
const HOME: readonly Detail[] = ["rooms", "bathrooms", "furnished"];
/** الخانات التي لها معنى لكل نوع. غيرها لا يظهر ولا يُحفظ */
const DETAILS: Record<TypeKey, readonly Detail[]> = {
  apartment: [...HOME, "floor"],
  house: HOME,
  villa: HOME,
  floor: [...HOME, "floor"],
  shop: ["bathrooms", "floor"],
  showroom: ["bathrooms", "floor"],
  office: [...HOME, "floor"],
  office_apartment: [...HOME, "floor"],
  warehouse: ["bathrooms"],
  hangar: ["bathrooms"],
  building: [],
  land: [],
  farm: ["rooms", "bathrooms"],
  rest_house: HOME,
};
export const hasDetail = (type: string, d: Detail) => DETAILS[type as TypeKey]?.includes(d) ?? false;

/** مرتبة من الأخف على المستأجر إلى الأثقل، والمطابقة تعتمد هذا الترتيب */
export const RENT_PAYMENT = { monthly: "شهري", quarterly: "ثلاثة أشهر مقدماً", semiannual: "ستة أشهر مقدماً", annual: "سنة مقدماً" } as const;
export const LEASE: Record<string, string> = { 1: "شهر", 3: "ثلاثة أشهر", 6: "ستة أشهر", 12: "سنة", 24: "سنتان", 36: "ثلاث سنوات" };
export const FURNISHED = { yes: "مفروش", no: "غير مفروش" } as const;
export const furnishedKey = (v: boolean | null) => (v == null ? "" : v ? "yes" : "no");
export const BUDGET_PERIOD = { monthly: "شهري", annual: "سنوي" } as const;
type Period = keyof typeof BUDGET_PERIOD | null | undefined;
/** أسعار الإيجار في النظام شهرية، فتُحوّل الميزانية السنوية إليها قبل المقارنة */
export const monthlyBudget = (amount: number, period: Period) => (period === "annual" ? amount / 12 : amount);
export const budgetText = (r: { budgetMax: unknown; currency: string; purpose: keyof typeof PURPOSE; budgetPeriod: Period }) =>
  `${money(String(r.budgetMax), r.currency)}${r.purpose === "rent" ? (r.budgetPeriod === "annual" ? " سنوياً" : " شهرياً") : ""}`;

export const SERIOUSNESS = { a: "أ", b: "ب", c: "ج" } as const;
export const SERIOUSNESS_HINT = { a: "أ: جاهز للشراء أو الإيجار الآن", b: "ب: مهتم ويقارن", c: "ج: يستكشف" } as const;

export const RENT_MONTHS = { "0.5": "نصف شهر إيجار", "1": "شهر إيجار واحد" } as const;
export const RENT_PAYER = { tenant: "المستأجر", landlord: "المالك", split: "المستأجر والمالك مناصفة" } as const;
export type RentPayer = keyof typeof RENT_PAYER;
type Commission = { salePct: string; rentMonths: string; rentPayer: RentPayer };
/** صياغة العمولة المعتمدة في الموقع، من الإعدادات */
export const commissionText = (c: Commission) => ({
  sale: `${c.salePct}% من قيمة الصفقة، تُدفع عند إتمام الصفقة.`,
  rent: `${RENT_MONTHS[c.rentMonths as keyof typeof RENT_MONTHS] ?? `${c.rentMonths} شهر إيجار`}، ${c.rentPayer === "split" ? "يدفعها المستأجر والمالك مناصفة" : `يدفعها ${RENT_PAYER[c.rentPayer]}`} مرة واحدة عند توقيع العقد.`,
});

/** ما يراه العميل بدل النسبة: «مطابق — بدون مصعد». العروض القديمة بلا فروق محفوظة */
export function matchText(diff: unknown, score: number) {
  if (Array.isArray(diff)) return diff.length ? `مطابق — ${diff.join("، ")}` : "مطابق لكل ما طلبته";
  return score === 100 ? "مطابق لكل ما طلبته" : "مطابق لشروطك الأساسية، مع فروق في بعض التفضيلات";
}

type RentTerms = { furnished: boolean | null; rentPayment: keyof typeof RENT_PAYMENT | null; leaseMonths: number | null };
export const rentRows = (p: RentTerms, lease = "أقل مدة عقد"): [string, string][] => [
  ...(p.furnished != null ? [["الفرش", FURNISHED[p.furnished ? "yes" : "no"]] as [string, string]] : []),
  ...(p.rentPayment ? [["الدفع", RENT_PAYMENT[p.rentPayment]] as [string, string]] : []),
  ...(p.leaseMonths ? [[lease, LEASE[p.leaseMonths] ?? `${p.leaseMonths} شهراً`] as [string, string]] : []),
];
export const LEGAL = {
  ready_papers: "أوراق جاهزة",
  real_estate_certificate: "شهادة عقارية",
  contract_only: "عقد فقط",
  in_progress: "إجراءات قيد الإتمام",
} as const;
export const PROPERTY_STATUS = {
  internal_matching: "مخفي (مطابقة داخلية)",
  public: "معروض للعموم",
  reserved: "محجوز",
  closed: "أُغلق",
  archived: "مؤرشف",
} as const;
export const REQUEST_STATUS = {
  new: "جديد",
  searching: "قيد البحث",
  offers_sent: "أُرسلت عروض",
  viewing: "معاينة",
  negotiating: "تفاوض",
  won: "تمت الصفقة",
  lost: "أُغلق دون صفقة",
} as const;
export const SOURCE = {
  web: "الموقع",
  admin: "إدخال يدوي",
  whatsapp: "واتساب",
  meta_lead_ads: "إعلان Meta",
} as const;
export const RESPONSE = {
  pending: "بانتظار الرد",
  interested: "مهتم",
  viewing_requested: "طلب معاينة",
  rejected: "لا يناسبه",
} as const;
export const VIEWING = { requested: "بانتظار تحديد الموعد", awaiting_owner_approval: "بانتظار موافقة المالك", confirmed: "موعد مؤكد", done: "تمت", cancelled: "أُلغيت" } as const;
export const ACCOUNT_TYPE = {
  asset: "أصول",
  liability: "التزامات",
  equity: "حقوق الشركاء",
  revenue: "إيرادات",
  expense: "مصروفات",
} as const;
export const ENTRY_SOURCE = {
  manual: "يدوي",
  invoice: "فاتورة",
  receipt: "إيصال قبض",
  payment: "إيصال صرف",
  search_fee: "تسوية رسوم بحث",
  settlement: "توزيع أرباح",
  reversal: "قيد عكسي",
} as const;
export const INVOICE_TYPE = { search_fee: "رسوم بحث", commission: "عمولة" } as const;
export const INVOICE_STATUS = { issued: "غير مدفوعة", partial: "مدفوعة جزئياً", paid: "مدفوعة", void: "ملغاة" } as const;
export const FEE_STATE = {
  held: "أمانة للعميل",
  deducted: "خُصمت من العمولة",
  refunded: "أُعيدت للعميل",
  recognized: "ثُبّتت إيراداً",
} as const;
export const WA_STATUS = {
  queued: "قيد الإرسال",
  sent: "أُرسلت",
  delivered: "وصلت",
  read: "قُرئت",
  failed: "فشلت",
  fallback: "عبر wa.me",
} as const;
export const REJECT_REASONS = ["السعر", "الموقع", "المساحة", "المرافق", "أخرى"] as const;
/** السبب من القائمة، و«أخرى» تقبل توضيحاً بعدها: «أخرى: الواجهة» */
export const validReject = (r: string | undefined): r is string => !!r && ((REJECT_REASONS as readonly string[]).includes(r) || /^أخرى: \S/.test(r));

export type Labels = Record<string, string>;
export const options = (o: Labels, keys?: readonly string[]) => (keys ?? Object.keys(o)).map((value) => ({ value, label: o[value] }));
