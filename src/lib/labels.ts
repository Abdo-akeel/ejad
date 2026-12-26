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
type Wanted = { type: TypeKey | null; altTypes: readonly TypeKey[] };
export const wantedTypes = (r: Wanted): TypeKey[] => (r.type ? [...new Set([r.type, ...r.altTypes])] : []);
/** كل ما يصلح للطلب: الأنواع المطلوبة وما يقاربها. الفارغ يعني أي نوع */
export const acceptedTypes = (r: Wanted): TypeKey[] => [...new Set(wantedTypes(r).flatMap((t) => [t, ...(SIMILAR_TYPES[t] ?? [])]))];
export const wantedLabel = (r: Wanted & { category: keyof typeof CATEGORY }) => wantedTypes(r).map((t) => TYPE[t]).join(" أو ") || CATEGORY[r.category];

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
export const VIEWING = { requested: "بانتظار تحديد الموعد", confirmed: "موعد مؤكد", done: "تمت", cancelled: "أُلغيت" } as const;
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
export const REJECT_REASONS = ["السعر أعلى من المناسب", "المنطقة لا تناسبني", "المساحة لا تناسبني", "الحالة أو التشطيب", "سبب آخر"] as const;

export type Labels = Record<string, string>;
export const options = (o: Labels, keys?: readonly string[]) => (keys ?? Object.keys(o)).map((value) => ({ value, label: o[value] }));
