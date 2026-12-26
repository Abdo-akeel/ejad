import "server-only";
import { z } from "zod";
import { db, UserError, type Tx } from "./db";
import { newTrackingCode, newTrackingToken } from "./crypto";
import { audit, notify } from "./audit";
import { rateOf } from "./settings";
import { parseAmount } from "./accounting";
import { assertArea, cleanTerms, opt, rentTerms, zCategory, zInt, zLegal, zNum, zPurpose, zType } from "./properties";
import { normalizePhone } from "@/lib/format";
import { hasDetail } from "@/lib/labels";
import type { RequestSource, RequestStatus } from "@/generated/prisma/enums";

const need = z.enum(["mandatory", "preferred"]);
export const requestSchema = z
  .object({
    purpose: zPurpose,
    category: zCategory,
    type: zType,
    altTypes: z.array(zType).max(3, "ثلاثة أنواع إضافية على الأكثر").default([]),
    cityId: z.string("اختر المدينة").min(1, "اختر المدينة"),
    areaId: z.string("اختر المنطقة").min(1, "اختر المنطقة"),
    altAreaIds: z.array(z.string()).max(5, "خمس مناطق بديلة على الأكثر").default([]),
    budgetMax: zNum.pipe(z.string("أدخل الميزانية").min(1, "أدخل الميزانية")),
    budgetPeriod: opt(z.enum(["monthly", "annual"])),
    currency: z.string().min(1),
    sizeMin: opt(zInt(1, 10_000_000)),
    sizeMax: opt(zInt(1, 10_000_000)),
    floorMin: opt(zInt(-5, 100)),
    floorMax: opt(zInt(-5, 100)),
    ...rentTerms,
    legalStatus: opt(zLegal),
    legalLevel: opt(need),
    amenities: z.array(z.object({ key: z.string(), level: need })).default([]),
    notes: opt(z.string().max(1000, "الملاحظات طويلة")),
    name: z.string("اكتب اسمك").trim().min(2, "اكتب اسمك").max(80),
    phone: z.string("اكتب رقم هاتفك"),
  })
  .refine((v) => !v.sizeMin || !v.sizeMax || v.sizeMin <= v.sizeMax, "أقل مساحة أكبر من أعلى مساحة.")
  .refine((v) => v.floorMin == null || v.floorMax == null || v.floorMin <= v.floorMax, "أدنى طابق أعلى من أقصى طابق.");
export type RequestInput = z.infer<typeof requestSchema>;

/** الاسم المسجل سابقاً لا يتغير من نموذج عام، فقد يكتب أحد رقم غيره */
export const upsertBuyer = (tx: Tx, name: string, phone: string) => tx.buyer.upsert({ where: { phone }, create: { name, phone }, update: {} });

async function values(i: RequestInput, keepCityId?: string | null) {
  await assertArea(i.cityId, [i.areaId, ...i.altAreaIds], keepCityId);
  const { altAreaIds, amenities, name: _n, phone: _p, budgetMax, ...rest } = i;
  const altTypes = [...new Set(i.altTypes)].filter((t) => t !== i.type);
  const types = [i.type, ...altTypes];
  const floors = types.some((t) => hasDetail(t, "floor"));
  return {
    data: { ...rest, altTypes, floorMin: floors ? i.floorMin : null, floorMax: floors ? i.floorMax : null, ...cleanTerms(i.purpose, types, i), legalLevel: i.legalStatus ? (i.legalLevel ?? "preferred") : null, budgetMax: parseAmount(budgetMax), budgetPeriod: i.purpose === "rent" ? (i.budgetPeriod ?? "monthly") : null, fxRateSnapshot: await rateOf(i.currency) } as const,
    alt: [...new Set(altAreaIds)].filter((a) => a !== i.areaId).map((areaId) => ({ areaId })),
    amen: [...new Map(amenities.map((a) => [a.key, a])).values()].map((a) => ({ amenityKey: a.key, level: a.level })),
  };
}

export async function createRequest(i: RequestInput, source: RequestSource, userId: string | null = null) {
  const phone = normalizePhone(i.phone);
  if (!phone) throw new UserError("رقم الهاتف غير صحيح. مثال: 0912345678");
  const v = await values(i);
  return db.$transaction(async (tx) => {
    const buyer = await upsertBuyer(tx, i.name, phone);
    const r = await tx.buyerRequest.create({
      data: { ...v.data, buyerId: buyer.id, trackingCode: newTrackingCode(), trackingToken: newTrackingToken(), source, altAreas: { create: v.alt }, amenities: { create: v.amen } },
    });
    if (source !== "admin") await notify({ type: "request", title: "طلب عميل جديد", body: `الطلب ${r.trackingCode} ينتظر أول اتصال.`, href: `/admin/requests/${r.id}` }, tx);
    await audit(userId, "request.create", "buyer_request", r.id, { source }, tx);
    return { id: r.id, trackingCode: r.trackingCode, trackingToken: r.trackingToken, phone, name: buyer.name };
  });
}

export async function updateRequest(userId: string, id: string, i: RequestInput) {
  const old = await db.buyerRequest.findUniqueOrThrow({ where: { id }, select: { cityId: true } });
  const v = await values(i, old.cityId);
  await db.$transaction(async (tx) => {
    await tx.requestArea.deleteMany({ where: { requestId: id } });
    await tx.requestAmenity.deleteMany({ where: { requestId: id } });
    const blank = { sizeMin: null, sizeMax: null, floorMin: null, floorMax: null, legalStatus: null, notes: null };
    await tx.buyerRequest.update({ where: { id }, data: { ...blank, ...v.data, altAreas: { create: v.alt }, amenities: { create: v.amen } } });
    await audit(userId, "request.update", "buyer_request", id, undefined, tx);
  });
}

const FLOW: Record<RequestStatus, RequestStatus[]> = {
  new: ["searching", "lost"],
  searching: ["lost"],
  offers_sent: ["viewing", "negotiating", "won", "lost"],
  viewing: ["negotiating", "won", "lost"],
  negotiating: ["viewing", "won", "lost"],
  won: ["negotiating"],
  lost: ["searching"],
};
export const nextStatuses = (s: RequestStatus) => FLOW[s];

export async function setStatus(userId: string, id: string, status: RequestStatus, lostReason?: string) {
  const r = await db.buyerRequest.findUniqueOrThrow({ where: { id }, include: { _count: { select: { items: true } } } });
  if (!FLOW[r.status].includes(status)) throw new UserError("هذا الانتقال غير متاح من الحالة الحالية.");
  if (status === "searching" && (!r.type || !r.cityId || !r.budgetMax)) throw new UserError("أكمل بيانات الطلب (النوع والمدينة والميزانية) قبل بدء البحث.");
  if (status === "lost" && !lostReason?.trim()) throw new UserError("اكتب سبب الإغلاق.");
  const now = new Date();
  const closing = status === "won" || status === "lost";
  await db.buyerRequest.update({
    where: { id },
    data: {
      status: r.status === "lost" && r._count.items ? "offers_sent" : status,
      ...(status === "searching" && { firstContactAt: r.firstContactAt ?? now, searchingAt: r.searchingAt ?? now }),
      closedAt: closing ? now : null,
      lostReason: status === "lost" ? lostReason!.trim() : null,
    },
  });
  await audit(userId, "request.status", "buyer_request", id, { from: r.status, to: status });
}
