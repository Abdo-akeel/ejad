import "server-only";
import { db, type Prisma } from "./db";
import { notify } from "./audit";
import { getSetting } from "./settings";
import { tripoliToday } from "@/lib/format";

const OFFSET = 2 * 3600e3; // طرابلس UTC+2 طوال السنة
type Hours = { dayStart: number; dayEnd: number; daysOff: number[] };

/** ساعات العمل بين وقتين بتوقيت طرابلس، دون أيام العطلة (0 الأحد … 5 الجمعة) */
export function workHoursBetween(from: Date, to: Date, h: Hours) {
  let total = 0;
  const end = to.getTime() + OFFSET;
  let t = from.getTime() + OFFSET;
  for (let i = 0; t < end && i < 400; i++) {
    const midnight = Math.floor(t / 86400e3) * 86400e3;
    if (!h.daysOff.includes(new Date(midnight).getUTCDay())) {
      const a = Math.max(t, midnight + h.dayStart * 3600e3);
      const b = Math.min(end, midnight + h.dayEnd * 3600e3);
      if (b > a) total += b - a;
    }
    t = midnight + 86400e3;
  }
  return total / 3600e3;
}

/** الطلبات المتأخرة الآن، حسب المهل المضبوطة في الإعدادات */
export async function overdue(now = new Date()) {
  const s = await getSetting("sla");
  const select = { id: true, trackingCode: true, createdAt: true, searchingAt: true, buyer: { select: { name: true } } } as const;
  const [fresh, searching, silent] = await Promise.all([
    db.buyerRequest.findMany({ where: { status: "new", firstContactAt: null }, select, orderBy: { createdAt: "asc" } }),
    db.buyerRequest.findMany({ where: { status: "searching", firstOfferAt: null, searchingAt: { lt: new Date(now.getTime() - s.firstOfferHours * 3600e3) } }, select, orderBy: { searchingAt: "asc" } }),
    db.buyerRequest.findMany({
      where: { status: "offers_sent", items: { every: { response: "pending", sentAt: { lt: new Date(now.getTime() - s.followUpDays * 86400e3) } } } },
      select: { ...select, items: { orderBy: { sentAt: "desc" }, take: 1, select: { id: true, sentAt: true } } },
    }),
  ]);
  return [
    ...fresh
      .filter((r) => workHoursBetween(r.createdAt, now, s) > s.firstContactHours)
      .map((r) => ({ id: r.id, code: r.trackingCode, name: r.buyer.name, kind: "contact" as const, since: r.createdAt, text: "تأخر أول اتصال بالعميل", key: `sla:contact:${r.id}` })),
    ...searching.map((r) => ({ id: r.id, code: r.trackingCode, name: r.buyer.name, kind: "offer" as const, since: r.searchingAt!, text: "لم يُرسل له أي عرض ضمن المهلة", key: `sla:offer:${r.id}` })),
    ...silent.filter((r) => r.items.length).map((r) => ({ id: r.id, code: r.trackingCode, name: r.buyer.name, kind: "follow" as const, since: r.items[0].sentAt, text: "لم يرد على العروض، يحتاج متابعة", key: `sla:follow:${r.items[0].id}` })),
  ];
}
export type Overdue = Awaited<ReturnType<typeof overdue>>[number];

/** عقارات متاحة لم يؤكد أحد توفرها ضمن المدة المضبوطة */
export async function staleWhere(now = new Date()) {
  const { confirmDays } = await getSetting("sla");
  return { status: { in: ["internal_matching", "public"] }, lastAvailabilityConfirmedAt: { lt: new Date(now.getTime() - confirmDays * 86400e3) } } satisfies Prisma.PropertyWhereInput;
}

/** للتنبيه البصري بجانب العقار، بالشرط نفسه */
export const isStale = (p: { status: string; lastAvailabilityConfirmedAt: Date }, confirmDays: number, now = Date.now()) =>
  (p.status === "internal_matching" || p.status === "public") && p.lastAvailabilityConfirmedAt.getTime() < now - confirmDays * 86400e3;

export async function runSlaCheck(now = new Date()) {
  const late = await overdue(now);
  let created = 0;
  for (const l of late) created += await notify({ type: "sla", title: l.text, body: `${l.name}، الطلب ${l.code}`, href: `/admin/requests/${l.id}`, urgent: l.kind !== "follow", dedupeKey: l.key });
  // تنبيه واحد في اليوم لكل العقارات، لا تنبيه لكل عقار
  const stale = await db.property.count({ where: await staleWhere(now) });
  if (stale) created += await notify({ type: "stale", title: "عقارات تحتاج تأكيد التوفر", body: `عددها ${stale}. اتصل بأصحابها أو بمكاتبها قبل إرسالها للعملاء.`, href: "/admin/properties?stale=1", dedupeKey: `stale:${tripoliToday(now)}` });
  await db.session.deleteMany({ where: { expiresAt: { lt: now } } });
  await db.metaEvent.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 30 * 86400e3) } } });
  await db.rateLimit.deleteMany({ where: { resetAt: { lt: now } } });
  return { overdue: late.length, created };
}
