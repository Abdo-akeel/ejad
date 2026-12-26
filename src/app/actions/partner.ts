"use server";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/server/auth";
import { guard, str } from "@/server/action";
import { db, UserError } from "@/server/db";
import { audit, notify } from "@/server/audit";
import { createProperty, parse, receivePhoto, propertySchema } from "@/server/properties";
import { partnerRequestWhere } from "@/server/dto";
import type { Result, Upload } from "@/lib/result";

export async function partnerUploadPhoto(fd: FormData): Promise<Upload> {
  const s = await requireRole("partner");
  return guard(() => receivePhoto(s.userId, fd));
}
export async function partnerAddProperty(fd: FormData): Promise<Result> {
  const s = await requireRole("partner");
  return guard(async () => {
    const p = await createProperty(s, parse(propertySchema, { ...Object.fromEntries(fd), amenities: fd.getAll("amenities") }), fd.getAll("photos").map(String));
    revalidatePath("/partner");
    return { ok: true, message: `حُفظ العقار بالكود ${p.code}. هو مخفي عن العموم، وتراجعه إيجاد قبل عرضه على الزبائن المطابقين.` };
  });
}

/** كل الشروط تحمل officeId من الجلسة، فلا يصل مكتب إلى عقار غيره بتغيير المعرّف */
export async function partnerConfirm(id: string): Promise<Result> {
  const s = await requireRole("partner");
  return guard(async () => {
    const r = await db.property.updateMany({ where: { id, officeId: s.officeId, status: { in: ["internal_matching", "public"] } }, data: { lastAvailabilityConfirmedAt: new Date() } });
    if (!r.count) throw new UserError("العقار غير موجود.");
    return { ok: true, message: "شكراً، سجلنا أنه ما زال متاحاً." };
  });
}
export async function partnerArchive(id: string): Promise<Result> {
  const s = await requireRole("partner");
  return guard(async () => {
    const r = await db.property.updateMany({ where: { id, officeId: s.officeId, status: { in: ["internal_matching", "public"] } }, data: { status: "archived" } });
    if (!r.count) throw new UserError("العقار غير موجود.");
    await audit(s.userId, "property.archive", "property", id);
    return { ok: true };
  });
}
export async function partnerSuggest(requestId: string, fd: FormData): Promise<Result> {
  const s = await requireRole("partner");
  return guard(async () => {
    const areaIds = (await db.officeArea.findMany({ where: { officeId: s.officeId } })).map((a) => a.areaId);
    const [r, p] = await Promise.all([
      db.buyerRequest.findFirst({ where: { id: requestId, ...partnerRequestWhere(areaIds) }, select: { id: true, trackingCode: true } }),
      db.property.findFirst({ where: { id: str(fd, "propertyId"), officeId: s.officeId, status: { in: ["internal_matching", "public"] } }, select: { id: true, code: true } }),
    ]);
    if (!r || !p) throw new UserError("اختر عقاراً متاحاً من عقاراتك.");
    await db.requestSuggestion.upsert({ where: { requestId_propertyId: { requestId: r.id, propertyId: p.id } }, create: { requestId: r.id, propertyId: p.id, officeId: s.officeId }, update: {} });
    await notify({ type: "suggestion", title: `مكتب رشّح ${p.code}`, body: `للطلب ${r.trackingCode}.`, href: `/admin/requests/${r.id}`, dedupeKey: `suggest:${r.id}:${p.id}` });
    return { ok: true, message: `أُرسل ترشيح ${p.code} إلى إيجاد.` };
  });
}
