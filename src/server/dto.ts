import "server-only";
import { db, type Prisma } from "./db";
import { getSetting } from "./settings";
import { acceptedTypes, matchText, typeKeys } from "@/lib/labels";

/**
 * المنفذ الوحيد لقراءة العقارات والطلبات. كل دور له select صريح:
 * الحقل غير المذكور لا يُقرأ من قاعدة البيانات أصلاً، فلا يمكن أن يتسرب.
 */

// ───── العميل والعموم: لا عنوان، لا مالك، لا مكتب ─────
const publicProperty = {
  id: true,
  code: true,
  purpose: true,
  category: true,
  type: true,
  price: true,
  currency: true,
  size: true,
  rooms: true,
  bathrooms: true,
  floor: true,
  furnished: true,
  rentPayment: true,
  leaseMonths: true,
  legalStatus: true,
  highlights: true,
  description: true,
  city: { select: { name: true } },
  area: { select: { name: true } },
  amenities: { select: { amenity: { select: { name: true } } }, orderBy: { amenity: { sort: "asc" } } },
  images: { select: { id: true }, orderBy: { sort: "asc" } },
} satisfies Prisma.PropertySelect;

type PublicRow = Prisma.PropertyGetPayload<{ select: typeof publicProperty }>;
export function toPublicProperty(p: PublicRow) {
  return {
    id: p.id,
    code: p.code,
    purpose: p.purpose,
    category: p.category,
    type: p.type,
    price: Number(p.price),
    currency: p.currency,
    size: p.size,
    rooms: p.rooms,
    bathrooms: p.bathrooms,
    floor: p.floor,
    furnished: p.furnished,
    rentPayment: p.rentPayment,
    leaseMonths: p.leaseMonths,
    legalStatus: p.legalStatus,
    highlights: p.highlights,
    description: p.description,
    city: p.city.name,
    area: p.area.name,
    amenities: p.amenities.map((a) => a.amenity.name),
    images: p.images.map((i) => i.id),
  };
}
export type PublicProperty = ReturnType<typeof toPublicProperty>;

/** المدينة الموقوفة لا تُعرض للعموم */
export async function publicListings(filter: { purpose?: "sale" | "rent"; cityId?: string } = {}) {
  const rows = await db.property.findMany({ where: { status: "public", city: { active: true }, ...filter }, select: publicProperty, orderBy: { createdAt: "desc" }, take: 60 });
  return rows.map(toPublicProperty);
}

/** كل ما يراه العميل عن طلبه: العروض المرسلة له هو فقط */
export async function clientRequest(requestId: string) {
  const r = await db.buyerRequest.findUniqueOrThrow({
    where: { id: requestId },
    select: {
      trackingCode: true,
      status: true,
      purpose: true,
      category: true,
      type: true,
      altTypes: true,
      budgetMax: true,
      budgetPeriod: true,
      currency: true,
      createdAt: true,
      city: { select: { name: true } },
      area: { select: { name: true } },
      buyer: { select: { name: true } },
      items: {
        orderBy: { sentAt: "desc" },
        select: { id: true, matchScore: true, matchDiff: true, priceSnapshot: true, currency: true, sentAt: true, response: true, rejectReason: true, property: { select: { ...publicProperty, status: true } } },
      },
      batches: { orderBy: { sentAt: "desc" }, select: { id: true, sentAt: true, pdfPath: true } },
      viewings: { where: { status: { not: "cancelled" } }, orderBy: { createdAt: "desc" }, select: { id: true, status: true, scheduledAt: true, property: { select: { code: true } } } },
    },
  });
  const seen = new Set<string>();
  return {
    trackingCode: r.trackingCode,
    status: r.status,
    purpose: r.purpose,
    category: r.category,
    type: r.type,
    altTypes: typeKeys(r.altTypes),
    budgetMax: r.budgetMax && Number(r.budgetMax),
    budgetPeriod: r.budgetPeriod,
    currency: r.currency,
    createdAt: r.createdAt,
    city: r.city?.name ?? null,
    area: r.area?.name ?? null,
    buyerName: r.buyer.name,
    offers: r.items
      .filter((i) => !seen.has(i.property.id) && seen.add(i.property.id))
      .map((i) => ({
        itemId: i.id,
        match: matchText(i.matchDiff, i.matchScore),
        sentAt: i.sentAt,
        response: i.response,
        rejectReason: i.rejectReason,
        available: i.property.status === "internal_matching" || i.property.status === "public",
        property: { ...toPublicProperty(i.property), price: Number(i.priceSnapshot), currency: i.currency },
      })),
    files: r.batches.filter((b) => b.pdfPath).map((b) => ({ id: b.id, sentAt: b.sentAt })),
    viewings: r.viewings.map((v) => ({ id: v.id, status: v.status, scheduledAt: v.status === "confirmed" || v.status === "done" ? v.scheduledAt : null, code: v.property.code })),
  };
}

// ───── المكتب الشريك: عقاراته، وطلبات مجهّلة ─────
export async function partnerProperties(officeId: string) {
  const rows = await db.property.findMany({
    where: { officeId },
    orderBy: { createdAt: "desc" },
    select: { ...publicProperty, status: true, lastAvailabilityConfirmedAt: true, reviewedAt: true, _count: { select: { items: true } } },
  });
  return rows.map((p) => ({ ...toPublicProperty(p), status: p.status, lastAvailabilityConfirmedAt: p.lastAvailabilityConfirmedAt, reviewed: !!p.reviewedAt, sentCount: p._count.items }));
}

/** صفحة عقار المكتب نفسه: المكان الوحيد الذي يرى فيه المكتب ما كتبه في الخانتين السريتين */
export async function partnerProperty(officeId: string, id: string) {
  const p = await db.property.findFirst({
    where: { id, officeId },
    select: { ...publicProperty, status: true, lastAvailabilityConfirmedAt: true, reviewedAt: true, exactAddressSecret: true, ownerContactSecret: true, _count: { select: { items: true } } },
  });
  return p && { ...toPublicProperty(p), status: p.status, lastAvailabilityConfirmedAt: p.lastAvailabilityConfirmedAt, reviewed: !!p.reviewedAt, sentCount: p._count.items, address: p.exactAddressSecret, owner: p.ownerContactSecret };
}

/** تقريب الميزانية لأعلى إلى رقمين معنويين، حتى لا يكشف الرقم الدقيق موقف العميل */
export function roughBudget(n: number) {
  if (n <= 0) return 0;
  const step = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1) * 5;
  return Math.ceil(n / step) * step;
}

const activeRequest = ["searching", "offers_sent", "viewing"] as const;
export const partnerRequestWhere = (areaIds: string[]): Prisma.BuyerRequestWhereInput => ({
  status: { in: [...activeRequest] },
  OR: [{ areaId: { in: areaIds } }, { altAreas: { some: { areaId: { in: areaIds } } } }],
});
export async function partnerRequests(officeId: string) {
  const areaIds = (await db.officeArea.findMany({ where: { officeId }, select: { areaId: true } })).map((a) => a.areaId);
  const rows = await db.buyerRequest.findMany({
    where: partnerRequestWhere(areaIds),
    orderBy: { createdAt: "desc" },
    take: 60,
    select: {
      id: true,
      purpose: true,
      category: true,
      type: true,
      altTypes: true,
      budgetMax: true,
      budgetPeriod: true,
      currency: true,
      sizeMin: true,
      sizeMax: true,
      furnished: true,
      rentPayment: true,
      leaseMonths: true,
      searchingAt: true,
      city: { select: { name: true } },
      area: { select: { name: true } },
      altAreas: { select: { area: { select: { name: true } } } },
      amenities: { select: { level: true, amenity: { select: { name: true } } } },
      suggestions: { where: { officeId }, select: { property: { select: { code: true } } } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    purpose: r.purpose,
    category: r.category,
    type: r.type,
    altTypes: typeKeys(r.altTypes),
    budget: r.budgetMax ? roughBudget(Number(r.budgetMax)) : null,
    budgetPeriod: r.budgetPeriod,
    currency: r.currency,
    sizeMin: r.sizeMin,
    sizeMax: r.sizeMax,
    furnished: r.furnished,
    rentPayment: r.rentPayment,
    leaseMonths: r.leaseMonths,
    since: r.searchingAt,
    city: r.city?.name ?? null,
    area: r.area?.name ?? null,
    altAreas: r.altAreas.map((a) => a.area.name),
    amenities: r.amenities.map((a) => ({ name: a.amenity.name, level: a.level })),
    suggested: r.suggestions.map((s) => s.property.code),
  }));
}
/** المواعيد المؤكدة لعقارات المكتب: الوقت والكود فقط، بلا اسم ولا هاتف */
export async function partnerViewings(officeId: string) {
  return db.viewing.findMany({
    where: { property: { officeId }, status: { in: ["confirmed", "done"] } },
    orderBy: { scheduledAt: "desc" },
    take: 60,
    select: { id: true, status: true, scheduledAt: true, property: { select: { code: true, type: true, area: { select: { name: true } } } } },
  });
}

// ───── الإدارة ─────
export async function adminProperty(id: string) {
  return db.property.findUnique({
    where: { id },
    include: {
      city: true,
      area: true,
      office: { select: { id: true, name: true, phone: true, contactName: true } },
      amenities: { include: { amenity: true } },
      images: { select: { id: true }, orderBy: { sort: "asc" } },
      items: { orderBy: { sentAt: "desc" }, include: { request: { select: { id: true, trackingCode: true, buyer: { select: { name: true } } } }, batch: { select: { sentBy: { select: { name: true } } } } } },
      _count: { select: { items: true } },
    },
  });
}
export const adminRequest = (id: string) =>
  db.buyerRequest.findUnique({
    where: { id },
    include: {
      buyer: true,
      city: true,
      area: true,
      altAreas: { include: { area: true } },
      amenities: { include: { amenity: true } },
      batches: { orderBy: { sentAt: "desc" }, include: { sentBy: { select: { name: true } }, items: { include: { property: { select: { id: true, code: true, type: true, area: { select: { name: true } } } } } } } },
      viewings: { orderBy: { createdAt: "desc" }, include: { property: { select: { id: true, code: true } } } },
      suggestions: { include: { office: { select: { name: true } }, property: { select: { id: true, code: true } } } },
      invoices: { orderBy: { issuedAt: "desc" }, include: { appliedFees: { select: { amount: true } } } },
      messages: { orderBy: { createdAt: "desc" }, take: 20 },
    },
  });

/** العقارات المرشحة لطلب، مرتبة بالنسبة، مع عدد مرات الإرسال وتاريخ آخر إرسال للعميل نفسه */
export async function matchesFor(requestId: string) {
  const { match } = await import("./matching");
  const { rateMap } = await import("./settings");
  const r = await db.buyerRequest.findUniqueOrThrow({ where: { id: requestId }, include: { altAreas: true, amenities: true, suggestions: { select: { propertyId: true } } } });
  const [weights, rates, props, amenities] = await Promise.all([
    getSetting("matching"),
    rateMap(),
    db.property.findMany({
      where: { status: { in: ["internal_matching", "public"] }, purpose: r.purpose, ...(r.type && { type: { in: acceptedTypes(r) } }), ...(r.cityId && { cityId: r.cityId }) },
      select: {
        ...publicProperty,
        cityId: true,
        areaId: true,
        status: true,
        reviewedAt: true,
        lastAvailabilityConfirmedAt: true,
        amenities: { select: { amenityKey: true, amenity: { select: { name: true } } } },
        office: { select: { name: true } },
        items: { where: { requestId }, orderBy: { sentAt: "desc" }, take: 1, select: { sentAt: true } },
        _count: { select: { items: true } },
      },
    }),
    db.amenity.findMany(),
  ]);
  const names = Object.fromEntries(amenities.map((a) => [a.key, a.name]));
  const req = {
    ...r,
    altTypes: typeKeys(r.altTypes),
    budgetMax: r.budgetMax && Number(r.budgetMax),
    altAreaIds: r.altAreas.map((a) => a.areaId),
    amenities: r.amenities.map((a) => ({ key: a.amenityKey, level: a.level })),
  };
  const suggested = new Set(r.suggestions.map((s) => s.propertyId));
  return props
    .map((p) => ({
      property: { ...toPublicProperty(p), office: p.office?.name ?? null, reviewed: !!p.reviewedAt, lastAvailabilityConfirmedAt: p.lastAvailabilityConfirmedAt, status: p.status },
      result: match(req, { ...p, price: Number(p.price), amenities: p.amenities.map((a) => a.amenityKey) }, rates, weights, names),
      sentCount: p._count.items,
      sentToClientAt: p.items[0]?.sentAt ?? null,
      suggested: suggested.has(p.id),
    }))
    .sort((a, b) => b.result.score - a.result.score || a.sentCount - b.sentCount);
}
export type Candidate = Awaited<ReturnType<typeof matchesFor>>[number];
