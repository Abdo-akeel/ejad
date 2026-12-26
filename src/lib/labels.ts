export const PURPOSE = { sale: "شراء", rent: "إيجار" } as const;
export const PURPOSE_OFFER = { sale: "للبيع", rent: "للإيجار" } as const;
export const CATEGORY = { residential: "سكني", commercial: "تجاري", investment: "استثماري" } as const;
export const TYPE = {
  apartment: "شقة",
  house: "منزل",
  villa: "فيلا",
  floor: "دور كامل",
  shop: "محل تجاري",
  office: "مكتب",
  office_apartment: "شقة مكتبية",
  warehouse: "مخزن",
  building: "عمارة",
  land: "أرض",
  farm: "مزرعة",
} as const;
export const TYPES_BY_CATEGORY = {
  residential: ["apartment", "house", "villa", "floor"],
  commercial: ["shop", "office", "office_apartment", "warehouse", "building"],
  investment: ["land", "building", "farm", "shop"],
} as const;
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
