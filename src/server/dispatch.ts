import "server-only";
import { db, UserError } from "./db";
import { audit, notify } from "./audit";
import { matchesFor } from "./dto";
import { generateBatchPdf } from "./pdf";
import { validReject } from "@/lib/labels";
import { fmtDate } from "@/lib/format";

/**
 * يرسل عقارات لعميل: ينشئ دفعة وعناصرها بلقطة السعر، فتظهر فوراً في «متابعة طلبي».
 * إن سبق إرسال أي عقار للعميل يعيد قائمة التكرار بدل الإرسال، إلى أن يؤكد المدير.
 */
export async function dispatch(userId: string, i: { requestId: string; propertyIds: string[]; note?: string; allowRepeat?: boolean }) {
  const ids = [...new Set(i.propertyIds)];
  if (!ids.length) throw new UserError("اختر عقاراً واحداً على الأقل.");
  if (ids.length > 8) throw new UserError("ثمانية عقارات على الأكثر في الدفعة الواحدة.");
  const matches = (await matchesFor(i.requestId)).filter((m) => ids.includes(m.property.id));
  if (matches.length !== ids.length) throw new UserError("أحد العقارات لم يعد متاحاً أو لا يوافق الطلب.");
  const blocked = matches.find((m) => !m.result.eligible);
  if (blocked) throw new UserError(`${blocked.property.code}: ${blocked.result.blockers[0]}`);
  const raw = matches.find((m) => !m.property.reviewed);
  if (raw) throw new UserError(`راجع صور ووصف ${raw.property.code} قبل إرساله.`);

  const out = await db.$transaction(async (tx) => {
    // القفل يمنع مديرين من إرسال العقار نفسه في اللحظة نفسها دون تحذير
    await tx.$queryRaw`SELECT id FROM buyer_requests WHERE id = ${i.requestId} FOR UPDATE`;
    const r = await tx.buyerRequest.findUniqueOrThrow({ where: { id: i.requestId } });
    if (r.status === "new") throw new UserError("ابدأ البحث أولاً بعد الاتصال بالعميل.");
    if (r.status === "won" || r.status === "lost") throw new UserError("الطلب مغلق.");
    const before = await tx.dispatchItem.findMany({ where: { requestId: r.id, propertyId: { in: ids } }, orderBy: { sentAt: "desc" }, distinct: ["propertyId"], include: { property: { select: { code: true } } } });
    if (before.length && !i.allowRepeat) return { repeats: before.map((b) => ({ code: b.property.code, date: fmtDate(b.sentAt) })) };
    const props = await tx.property.findMany({ where: { id: { in: ids }, status: { in: ["internal_matching", "public"] } } });
    if (props.length !== ids.length) throw new UserError("أحد العقارات لم يعد متاحاً.");
    const batch = await tx.dispatchBatch.create({
      data: {
        requestId: r.id,
        sentById: userId,
        note: i.note?.trim() || null,
        items: {
          create: props.map((p) => ({
            requestId: r.id,
            propertyId: p.id,
            matchScore: matches.find((m) => m.property.id === p.id)!.result.score,
            matchDiff: matches.find((m) => m.property.id === p.id)!.result.diff,
            priceSnapshot: p.price,
            currency: p.currency,
            fxRateSnapshot: p.fxRateSnapshot,
            isRepeat: before.some((b) => b.propertyId === p.id),
          })),
        },
      },
    });
    await tx.buyerRequest.update({ where: { id: r.id }, data: { firstOfferAt: r.firstOfferAt ?? batch.sentAt, ...(r.status === "searching" && { status: "offers_sent" }) } });
    await audit(userId, "dispatch.send", "dispatch_batch", batch.id, { codes: props.map((p) => p.code), repeat: before.length > 0 }, tx);
    return { batchId: batch.id };
  });
  if (!out.batchId) return { ok: false as const, repeats: out.repeats! };

  // تعثر PDF لا يلغي الإرسال المسجل، ويمكن إعادة توليده من صفحة الطلب
  let pdf = true;
  try {
    await generateBatchPdf(out.batchId);
  } catch (e) {
    console.error("pdf", e);
    pdf = false;
  }
  return { ok: true as const, batchId: out.batchId, pdf };
}

/** رد العميل على عرض. requestId يأتي من جلسته، فلا يستطيع الرد على عروض غيره */
export async function respond(requestId: string, itemId: string, response: "interested" | "viewing_requested" | "rejected", reason?: string) {
  const item = await db.dispatchItem.findFirst({ where: { id: itemId, requestId }, include: { property: true, request: true } });
  if (!item) throw new UserError("العرض غير موجود.");
  if (item.request.status === "won" || item.request.status === "lost") throw new UserError("الطلب مغلق.");
  if (response === "rejected" && !validReject(reason)) throw new UserError("اختر السبب حتى نحسن العروض القادمة.");
  if (response !== "rejected" && !["internal_matching", "public"].includes(item.property.status)) throw new UserError("هذا العقار لم يعد متاحاً.");
  let viewingId: string | null = null;
  await db.$transaction(async (tx) => {
    await tx.dispatchItem.update({ where: { id: item.id }, data: { response, rejectReason: response === "rejected" ? reason!.trim().slice(0, 300) : null, respondedAt: new Date() } });
    const open = await tx.viewing.findFirst({ where: { requestId, propertyId: item.propertyId, status: { in: ["requested", "awaiting_owner_approval", "confirmed"] } } });
    if (response === "viewing_requested" && !open) {
      viewingId = (await tx.viewing.create({ data: { requestId, propertyId: item.propertyId } })).id;
      if (item.request.status === "offers_sent") await tx.buyerRequest.update({ where: { id: requestId }, data: { status: "viewing" } });
    }
    if (response === "rejected" && open && open.status !== "confirmed") await tx.viewing.update({ where: { id: open.id }, data: { status: "cancelled" } });
    const label = { interested: "مهتم بالعقار", viewing_requested: "طلب معاينة", rejected: "لا يناسبه العقار" }[response];
    await notify({ type: "response", title: `${label} ${item.property.code}`, body: `رد العميل على الطلب ${item.request.trackingCode}.`, href: `/admin/requests/${requestId}`, urgent: response === "viewing_requested" }, tx);
  });
  return { viewingId };
}
