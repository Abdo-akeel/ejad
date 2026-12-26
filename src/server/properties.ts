import "server-only";
import { z } from "zod";
import { db, nextNumber, UserError } from "./db";
import { audit, notify } from "./audit";
import { rateOf } from "./settings";
import { decrypt, encrypt } from "./crypto";
import { processImage } from "./storage";
import { parseAmount } from "./accounting";
import { CATEGORY, FURNISHED, hasDetail, LEASE, LEGAL, PURPOSE, RENT_PAYMENT, TYPE } from "@/lib/labels";
import { toLatinDigits } from "@/lib/format";

const keys = <T extends object>(o: T) => Object.keys(o) as [Extract<keyof T, string>, ...Extract<keyof T, string>[]];
export const zNum = z.preprocess((v) => (typeof v === "string" ? toLatinDigits(v).replace(/[,،\s]/g, "") : v), z.string());
export const zInt = (min: number, max: number) => zNum.pipe(z.coerce.number<string>().int("أدخل رقماً صحيحاً").min(min, `أقل قيمة ${min}`).max(max, `أعلى قيمة ${max}`));
export const opt = <T extends z.ZodType>(s: T) => z.preprocess((v) => (v === "" || v == null ? undefined : v), s.optional());
export const zPurpose = z.enum(keys(PURPOSE), "اختر الغرض");
export const zCategory = z.enum(keys(CATEGORY), "اختر التصنيف");
export const zType = z.enum(keys(TYPE), "اختر نوع العقار");
export const zLegal = z.enum(keys(LEGAL));
export const rentTerms = {
  furnished: opt(z.enum(keys(FURNISHED)).transform((v) => v === "yes")),
  rentPayment: opt(z.enum(keys(RENT_PAYMENT), "اختر طريقة الدفع")),
  leaseMonths: opt(zInt(1, 120).refine((n) => n in LEASE, "اختر مدة العقد من القائمة")),
};
type Terms = { [K in keyof typeof rentTerms]?: z.infer<(typeof rentTerms)[K]> };
/** شروط الإيجار لا معنى لها في البيع، والفرش لا معنى له في الأرض والمخزن */
export const cleanTerms = (purpose: string, types: string[], i: Terms) => ({
  furnished: purpose === "rent" && types.some((t) => hasDetail(t, "furnished")) ? (i.furnished ?? null) : null,
  rentPayment: purpose === "rent" ? (i.rentPayment ?? null) : null,
  leaseMonths: purpose === "rent" ? (i.leaseMonths ?? null) : null,
});

export const propertySchema = z.object({
  purpose: zPurpose,
  category: zCategory,
  type: zType,
  cityId: z.string().min(1, "اختر المدينة"),
  areaId: z.string().min(1, "اختر المنطقة"),
  price: zNum.pipe(z.string().min(1, "أدخل السعر")),
  currency: z.string().min(1),
  size: zInt(1, 10_000_000),
  rooms: opt(zInt(0, 200)),
  bathrooms: opt(zInt(0, 100)),
  floor: opt(zInt(-5, 100)),
  ...rentTerms,
  legalStatus: opt(zLegal),
  highlights: opt(z.string().max(300)),
  description: opt(z.string().max(2000)),
  exactAddressSecret: opt(z.string().max(500)),
  ownerContactSecret: opt(z.string().max(500)),
  amenities: z.array(z.string()).default([]),
});
export type PropertyInput = z.infer<typeof propertySchema>;

/** يقرأ الحقول من النموذج، ويرمي أول خطأ برسالة مفهومة */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.infer<S> {
  const r = schema.safeParse(data);
  if (!r.success) throw new UserError(r.error.issues[0].message);
  return r.data;
}
/** keepCityId: السجل القديم يُعدَّل في مدينته ولو أُوقفت بعد إدخاله */
export async function assertArea(cityId: string, areaIds: string[], keepCityId?: string | null) {
  const ids = [...new Set(areaIds)];
  if ((await db.area.count({ where: { cityId, id: { in: ids }, active: true, ...(cityId !== keepCityId && { city: { active: true } }) } })) !== ids.length) throw new UserError("المنطقة لا تتبع المدينة المختارة.");
}

/** النص العام يصل إلى العميل، فلا يحمل رقم هاتف */
function assertNoPhone(...texts: (string | undefined)[]) {
  if (LEAK.test(toLatinDigits(texts.map((t) => t ?? "").join("\n")))) throw new UserError("الوصف يظهر للعميل. احذف منه أرقام الهواتف وضعها في الخانة السرية.");
}
export const propertyPatch = propertySchema.pick({ price: true, currency: true, highlights: true, description: true, exactAddressSecret: true, ownerContactSecret: true, furnished: true, rentPayment: true, leaseMonths: true });
/** تصحيح السعر وشروط الإيجار والنصوص. العروض المرسلة سابقاً تبقى بلقطة سعرها */
export async function updateProperty(userId: string, id: string, i: z.infer<typeof propertyPatch>) {
  assertNoPhone(i.highlights, i.description);
  const price = parseAmount(i.price);
  const old = await db.property.findUniqueOrThrow({ where: { id }, select: { price: true, currency: true, purpose: true, type: true } });
  const repriced = !old.price.eq(price) || old.currency !== i.currency;
  await db.property.update({
    where: { id },
    data: { ...cleanTerms(old.purpose, [old.type], i), highlights: i.highlights ?? null, description: i.description ?? null, exactAddressSecret: i.exactAddressSecret ?? null, ownerContactSecret: i.ownerContactSecret ?? null, ...(repriced && { price, currency: i.currency, fxRateSnapshot: await rateOf(i.currency) }) },
  });
  await audit(userId, "property.update", "property", id, repriced ? { from: `${old.price} ${old.currency}`, to: `${price} ${i.currency}` } : undefined);
}

const LEAK = /(?:\+?\d[\s-]?){8,}/;
/**
 * الصور تُرفع واحدة في كل طلب قبل حفظ العقار، فلا تتجاوز معالجتها حد الخادم المجاني ولا تضيع كلها بانقطاع واحد.
 * يعود إيصال مشفّر مربوط برافعها، فلا يستطيع المتصفح أن ينسب إلى عقاره صورة ليست له.
 */
export async function storePhoto(userId: string, input: Buffer) {
  return encrypt(JSON.stringify({ userId, ...(await processImage(input)) }));
}
export async function receivePhoto(userId: string, fd: FormData) {
  const f = fd.get("photo");
  if (!(f instanceof File)) throw new UserError("لم تصل الصورة. حاول مرة أخرى.");
  return { ok: true as const, photo: await storePhoto(userId, Buffer.from(await f.arrayBuffer())) };
}
function openPhoto(userId: string, receipt: string) {
  try {
    const { userId: by, original, watermarked } = JSON.parse(decrypt(receipt)) as Record<string, string>;
    if (by === userId && original && watermarked) return { original, watermarked };
  } catch {}
  throw new UserError("تعذر التحقق من إحدى الصور. أعد إضافتها.");
}

export async function createProperty(actor: { userId: string; officeId: string | null }, input: PropertyInput, photos: string[]) {
  if (photos.length > 12) throw new UserError("الحد الأقصى 12 صورة لكل عقار.");
  await assertArea(input.cityId, [input.areaId]);
  assertNoPhone(input.highlights, input.description);
  const price = parseAmount(input.price);
  const fx = await rateOf(input.currency);
  const stored = photos.map((r) => openPhoto(actor.userId, r));

  return db.$transaction(async (tx) => {
    const prefix = input.purpose === "sale" ? "S" : "L";
    const code = `${prefix}-${String(await nextNumber(tx, prefix)).padStart(3, "0")}`;
    const { amenities, price: _p, ...rest } = input;
    const p = await tx.property.create({
      data: {
        ...rest,
        rooms: hasDetail(input.type, "rooms") ? input.rooms : null,
        bathrooms: hasDetail(input.type, "bathrooms") ? input.bathrooms : null,
        floor: hasDetail(input.type, "floor") ? input.floor : null,
        ...cleanTerms(input.purpose, [input.type], input),
        code,
        price,
        fxRateSnapshot: fx,
        createdById: actor.userId,
        officeId: actor.officeId,
        status: "internal_matching",
        reviewedAt: actor.officeId ? null : new Date(),
        amenities: { create: [...new Set(amenities)].map((amenityKey) => ({ amenityKey })) },
        images: { create: stored.map((s, sort) => ({ ...s, sort })) },
      },
    });
    await audit(actor.userId, "property.create", "property", p.id, { code }, tx);
    if (actor.officeId) await notify({ type: "property", title: `عقار جديد للمراجعة ${code}`, body: "رفعه مكتب شريك وينتظر مراجعة الصور والوصف.", href: `/admin/properties/${p.id}` }, tx);
    return p;
  });
}
