import "server-only";
import { getClient, getStaff } from "./auth";
import { db } from "./db";

/** مفتاح ملف الصورة المسموح به لصاحب الجلسة، أو null. الأصل للإدارة فقط */
export async function imageKey(id: string, wantOriginal: boolean) {
  const img = await db.propertyImage.findUnique({ where: { id }, select: { original: true, watermarked: true, propertyId: true, property: { select: { status: true, officeId: true } } } });
  if (!img) return null;
  const staff = await getStaff();
  if (staff?.role === "admin") return wantOriginal ? img.original : img.watermarked;
  if (wantOriginal) return null;
  if (img.property.status === "public") return img.watermarked;
  if (staff?.role === "partner" && img.property.officeId === staff.officeId) return img.watermarked;
  const client = await getClient();
  if (client && (await db.dispatchItem.findFirst({ where: { requestId: client.requestId, propertyId: img.propertyId }, select: { id: true } }))) return img.watermarked;
  return null;
}

/** ملف عروض: للإدارة، أو للعميل صاحب الطلب نفسه */
export async function batchPdf(id: string) {
  const b = await db.dispatchBatch.findUnique({ where: { id }, select: { pdfPath: true, requestId: true, request: { select: { trackingCode: true } } } });
  if (!b?.pdfPath) return null;
  const allowed = (await getStaff())?.role === "admin" || (await getClient())?.requestId === b.requestId;
  return allowed ? { key: b.pdfPath, code: b.request.trackingCode } : null;
}
