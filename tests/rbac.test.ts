import { beforeAll, expect, test } from "vitest";
import { db } from "@/server/db";
import { resolveSession } from "@/server/auth";
import { setSetting } from "@/server/settings";
import { sha256 } from "@/server/crypto";
import { dispatch, respond } from "@/server/dispatch";
import { clientRequest, partnerProperties, partnerRequests, partnerViewings, publicListings } from "@/server/dto";
import { offerHtml } from "@/server/pdf";
import { addProperty, addRequest, reset, SECRET_ADDRESS, SECRET_OWNER, world, type World } from "./fixtures";

let w: World;
beforeAll(async () => {
  await reset();
  w = await world();
});

test("عقار المكتب يبدأ مخفياً، وقاعدة البيانات ترفض غير ذلك", async () => {
  const p = await addProperty(w, w.o1.id, w.o1.userId);
  expect(p.status).toBe("internal_matching");
  expect(p.code).toBe("S-001");
  expect((await publicListings()).length).toBe(0);
  const { id: _i, code: _c, ...copy } = p;
  await expect(db.property.create({ data: { ...copy, code: "S-999", status: "public" } })).rejects.toThrow(/OFFICE_PROPERTY_MUST_START_HIDDEN/);
});

test("لا يصل العنوان أو المالك أو المكتب إلى العميل في العرض أو PDF أو القائمة العامة", async () => {
  const p = await addProperty(w, w.o1.id, w.o1.userId);
  await db.property.update({ where: { id: p.id }, data: { reviewedAt: new Date(), status: "public" } });
  const r = await addRequest(w);
  const sent = await dispatch(w.admin.id, { requestId: r.id, propertyIds: [p.id] });
  expect(sent.ok).toBe(true);
  const batch = await db.dispatchBatch.findFirstOrThrow({ where: { requestId: r.id } });
  const outputs = [JSON.stringify(await clientRequest(r.id)), JSON.stringify(await publicListings()), await offerHtml(batch.id)];
  for (const o of outputs) {
    expect(o).toContain(p.code);
    for (const s of [SECRET_ADDRESS, SECRET_OWNER, "0919998877", "مكتب الأول", "218911111111", "exactAddress", "ownerContact"]) expect(o).not.toContain(s);
  }
});

test("المكتب لا يرى بيانات المشترين ولا عقارات المنافسين", async () => {
  const other = await addProperty(w, w.o2.id, w.o2.userId);
  const r = await addRequest(w, { phone: "0925550001", budgetMax: "317250", notes: "ملاحظة خاصة" });
  const seen = JSON.stringify([await partnerProperties(w.o1.id), await partnerRequests(w.o1.id), await partnerViewings(w.o1.id)]);
  for (const s of [other.code, "زبون سري", "218925550001", r.trackingCode, "ملاحظة خاصة", "317250"]) expect(seen).not.toContain(s);
  expect((await partnerRequests(w.o1.id)).length).toBeGreaterThan(0);
  expect((await partnerRequests(w.o2.id)).length).toBe(0);
});

test("العميل يرد على عروضه فقط", async () => {
  const item = await db.dispatchItem.findFirstOrThrow();
  const stranger = await addRequest(w, { phone: "0925550002" });
  await expect(respond(stranger.id, item.id, "interested")).rejects.toThrow("العرض غير موجود");
  await expect(respond(item.requestId, item.id, "rejected")).rejects.toThrow("اختر السبب");
  await expect(respond(item.requestId, item.id, "rejected", "لا أعرف")).rejects.toThrow("اختر السبب");
  await respond(item.requestId, item.id, "rejected", "أخرى: الواجهة");
  await respond(item.requestId, item.id, "rejected", "السعر");
  await respond(item.requestId, item.id, "viewing_requested");
  expect(await db.viewing.count({ where: { requestId: item.requestId } })).toBe(1);
});

test("تكرار الإرسال يحتاج تأكيداً، وسجل الإرسال لا يُحذف ولا يُزوّر", async () => {
  const item = await db.dispatchItem.findFirstOrThrow();
  const again = { requestId: item.requestId, propertyIds: [item.propertyId] };
  const first = await dispatch(w.admin.id, again);
  expect(first).toMatchObject({ ok: false, repeats: [{ code: expect.any(String) }] });
  expect(await db.dispatchItem.count({ where: again.propertyIds && { propertyId: item.propertyId } })).toBe(1);
  expect((await dispatch(w.admin.id, { ...again, allowRepeat: true })).ok).toBe(true);
  await expect(db.dispatchItem.delete({ where: { id: item.id } })).rejects.toThrow(/IMMUTABLE_RECORD/);
  await expect(db.dispatchItem.update({ where: { id: item.id }, data: { priceSnapshot: 1 } })).rejects.toThrow(/IMMUTABLE_RECORD/);
});

test("عقار غير مراجَع لا يُرسل", async () => {
  const p = await addProperty(w, w.o1.id, w.o1.userId);
  const r = await addRequest(w, { phone: "0925550003" });
  await expect(dispatch(w.admin.id, { requestId: r.id, propertyIds: [p.id] })).rejects.toThrow("راجع صور");
});

test("الجلسات: الدور من قاعدة البيانات، والمنتهية والموقوفة مرفوضة", async () => {
  const mk = (t: string, d: object) => db.session.create({ data: { tokenHash: sha256(t), role: "partner", userId: w.o1.userId, expiresAt: new Date(Date.now() + 1e6), ...d } });
  await mk("ok", {});
  await mk("old", { expiresAt: new Date(0) });
  await mk("forged", { role: "admin" });
  // البوابة معطلة في الإطلاق الأول، فجلسة المكتب الصحيحة نفسها مرفوضة
  expect(await resolveSession("ok")).toBeNull();
  await setSetting("features", { partnerPortal: true });
  expect(await resolveSession("ok")).toMatchObject({ role: "partner", officeId: w.o1.id });
  expect(await resolveSession("old")).toBeNull();
  expect(await resolveSession("forged")).toBeNull();
  expect(await resolveSession("nope")).toBeNull();
  await db.office.update({ where: { id: w.o1.id }, data: { active: false } });
  expect(await resolveSession("ok")).toBeNull();
});
