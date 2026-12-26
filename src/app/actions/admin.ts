"use server";
import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { requireRole } from "@/server/auth";
import { guard, str } from "@/server/action";
import { D, db, UserError } from "@/server/db";
import { audit } from "@/server/audit";
import { hashPassword } from "@/server/crypto";
import { createProperty, parse, receivePhoto, propertyPatch, propertySchema, updateProperty } from "@/server/properties";
import { createRequest, requestSchema, setStatus, updateRequest } from "@/server/requests";
import { dispatch } from "@/server/dispatch";
import { generateBatchPdf } from "@/server/pdf";
import { sendTemplate } from "@/server/whatsapp";
import { DEFAULTS, encryptSetting, feature, type Features, setSetting } from "@/server/settings";
import { runSlaCheck } from "@/server/sla";
import { assertArea } from "@/server/properties";
import * as acc from "@/server/accounting";
import { fmtDateTime, money, normalizePhone, toLatinDigits, tripoliToday } from "@/lib/format";
import { RENT_MONTHS, RENT_PAYER, type RentPayer, SERIOUSNESS } from "@/lib/labels";
import type { Result, Upload } from "@/lib/result";
import type { PropertyStatus, RequestSeriousness, RequestStatus } from "@/generated/prisma/enums";

const admin = () => requireRole("admin");
type WaOut = Awaited<ReturnType<typeof sendTemplate>>;
const waResult = (r: WaOut, done: string): Result =>
  r.sent ? { ok: true, message: done } : { ok: true, message: r.error ? `لم تُرسل آلياً: ${r.error}\nأرسلها يدوياً:` : "سُجّلت الرسالة. إن لم يفتح واتساب فافتحه من هنا:", link: r.link };

// ───── الطلبات ─────
export async function adminSaveRequest(id: string | null, input: unknown) {
  const s = await admin();
  return guard(async () => {
    const data = parse(requestSchema, input);
    if (id) {
      await updateRequest(s.userId, id, data);
      return { ok: true as const, id };
    }
    return { ok: true as const, id: (await createRequest(data, "admin", s.userId)).id };
  });
}
export async function changeStatus(id: string, status: RequestStatus, fd: FormData): Promise<Result> {
  const s = await admin();
  return guard(async () => {
    await setStatus(s.userId, id, status, str(fd, "reason"));
    return { ok: true };
  });
}
export async function saveNotes(id: string, fd: FormData): Promise<Result> {
  await admin();
  return guard(async () => {
    await db.buyerRequest.update({ where: { id }, data: { adminNotes: str(fd, "adminNotes").slice(0, 4000) || null } });
    return { ok: true, message: "حُفظت الملاحظات." };
  });
}
export async function setSeriousness(id: string, fd: FormData): Promise<Result> {
  const s = await admin();
  return guard(async () => {
    const v = str(fd, "seriousness");
    if (v && !(v in SERIOUSNESS)) throw new UserError("تصنيف غير معروف.");
    await db.buyerRequest.update({ where: { id }, data: { seriousness: (v || null) as RequestSeriousness | null } });
    await audit(s.userId, "request.seriousness", "buyer_request", id, { to: v || null });
    return { ok: true, message: "حُفظ التصنيف." };
  });
}
export async function sendOffers(requestId: string, propertyIds: string[], note: string, allowRepeat: boolean) {
  const s = await admin();
  return guard(async () => {
    const r = await dispatch(s.userId, { requestId, propertyIds, note, allowRepeat });
    return r.ok ? { ...r, error: undefined } : { ...r, error: undefined as string | undefined };
  });
}
export async function rebuildPdf(batchId: string): Promise<Result> {
  await admin();
  return guard(async () => {
    await generateBatchPdf(batchId);
    return { ok: true, message: "الملف جاهز." };
  });
}
export async function sendBatchWhatsapp(batchId: string): Promise<Result> {
  await admin();
  return guard(async () => {
    const b = await db.dispatchBatch.findUniqueOrThrow({ where: { id: batchId }, include: { request: { include: { buyer: true } }, _count: { select: { items: true } } } });
    const r = await sendTemplate("ejad_offers_ready", b.request.buyer.phone, [b.request.buyer.name, String(b._count.items), b.request.trackingCode, b.request.trackingToken], { requestId: b.requestId, pdfPath: b.pdfPath });
    return waResult(r, "أُرسلت الرسالة مع ملف العروض.");
  });
}
export async function sendReceivedWhatsapp(requestId: string): Promise<Result> {
  await admin();
  return guard(async () => {
    const r = await db.buyerRequest.findUniqueOrThrow({ where: { id: requestId }, include: { buyer: true } });
    return waResult(await sendTemplate("ejad_request_received", r.buyer.phone, [r.buyer.name, r.trackingCode, r.trackingToken], { requestId }), "أُرسل تأكيد الاستلام.");
  });
}

// ───── المعاينات ─────
/** الموعد المقترح يمر بموافقة المالك أو المكتب قبل تأكيده للعميل، وكذلك أي تغيير لموعد مؤكد */
export async function proposeViewing(id: string, fd: FormData): Promise<Result> {
  const s = await admin();
  return guard(async () => {
    const at = new Date(`${str(fd, "at")}:00+02:00`);
    if (Number.isNaN(at.getTime()) || at < new Date()) throw new UserError("اختر موعداً قادماً.");
    const r = await db.viewing.updateMany({ where: { id, status: { in: ["requested", "awaiting_owner_approval", "confirmed"] } }, data: { status: "awaiting_owner_approval", scheduledAt: at, note: str(fd, "note") || null } });
    if (!r.count) throw new UserError("هذه المعاينة أُغلقت.");
    await audit(s.userId, "viewing.propose", "viewing", id, { at: at.toISOString() });
    return { ok: true, message: "حُفظ الموعد بانتظار موافقة المالك أو المكتب." };
  });
}
export async function askOfficeApproval(id: string): Promise<Result> {
  await admin();
  return guard(async () => {
    const v = await db.viewing.findUniqueOrThrow({ where: { id }, include: { property: { include: { office: true } } } });
    if (!v.property.office || !v.scheduledAt || v.status !== "awaiting_owner_approval") throw new UserError("حدد موعداً لعقار تابع لمكتب أولاً.");
    return waResult(await sendTemplate("ejad_office_approval", v.property.office.phone, [v.property.office.name, v.property.code, fmtDateTime(v.scheduledAt)]), "أُرسل طلب الموافقة إلى المكتب.");
  });
}
export async function confirmViewing(id: string): Promise<Result> {
  const s = await admin();
  return guard(async () => {
    const r = await db.viewing.updateMany({ where: { id, status: "awaiting_owner_approval", scheduledAt: { gt: new Date() } }, data: { status: "confirmed" } });
    if (!r.count) throw new UserError("يلزم موعد قادم بانتظار موافقة المالك أولاً.");
    const v = await db.viewing.findUniqueOrThrow({ where: { id }, include: { request: { include: { buyer: true } }, property: { select: { code: true } } } });
    const at = v.scheduledAt!;
    await audit(s.userId, "viewing.confirm", "viewing", id, { at: at.toISOString() });
    return waResult(await sendTemplate("ejad_viewing_confirmed", v.request.buyer.phone, [v.request.buyer.name, v.property.code, fmtDateTime(at)], { requestId: v.requestId }), "تأكد الموعد وأُبلغ العميل.");
  });
}
export async function notifyOfficeViewing(id: string): Promise<Result> {
  await admin();
  return guard(async () => {
    const v = await db.viewing.findUniqueOrThrow({ where: { id }, include: { property: { include: { office: true } } } });
    if (!v.property.office || !v.scheduledAt) throw new UserError("هذا العقار غير تابع لمكتب أو لم يُحدد موعده.");
    return waResult(await sendTemplate("ejad_office_viewing", v.property.office.phone, [v.property.office.name, v.property.code, fmtDateTime(v.scheduledAt)]), "أُبلغ المكتب.");
  });
}
export async function closeViewing(id: string, status: "done" | "cancelled"): Promise<Result> {
  await admin();
  return guard(async () => {
    await db.viewing.update({ where: { id }, data: { status: status === "done" ? "done" : "cancelled" } });
    return { ok: true };
  });
}

// ───── العقارات والمكاتب ─────
export async function adminUploadPhoto(fd: FormData): Promise<Upload> {
  const s = await admin();
  return guard(() => receivePhoto(s.userId, fd));
}
export async function adminAddProperty(fd: FormData): Promise<Result> {
  const s = await admin();
  return guard(async () => {
    const p = await createProperty({ userId: s.userId, officeId: str(fd, "officeId") || null }, parse(propertySchema, { ...Object.fromEntries(fd), amenities: fd.getAll("amenities") }), fd.getAll("photos").map(String));
    redirect(`/admin/properties/${p.id}`);
  });
}
export async function editProperty(id: string, fd: FormData): Promise<Result> {
  const s = await admin();
  return guard(async () => {
    await updateProperty(s.userId, id, parse(propertyPatch, Object.fromEntries(fd)));
    return { ok: true, message: "حُفظ التعديل." };
  });
}
export async function reviewProperty(id: string): Promise<Result> {
  const s = await admin();
  return guard(async () => {
    await db.property.update({ where: { id }, data: { reviewedAt: new Date() } });
    await audit(s.userId, "property.review", "property", id);
    return { ok: true, message: "صار العقار جاهزاً للإرسال." };
  });
}
export async function confirmProperty(id: string): Promise<Result> {
  const s = await admin();
  return guard(async () => {
    await db.property.update({ where: { id }, data: { lastAvailabilityConfirmedAt: new Date() } });
    await audit(s.userId, "property.confirm", "property", id);
    return { ok: true, message: "سُجّل أنه ما زال متاحاً." };
  });
}
export async function setPropertyStatus(id: string, fd: FormData): Promise<Result> {
  const s = await admin();
  return guard(async () => {
    const status = str(fd, "status") as PropertyStatus;
    const p = await db.property.findUniqueOrThrow({ where: { id } });
    if (!["internal_matching", "public", "reserved", "closed", "archived"].includes(status)) throw new UserError("حالة غير معروفة.");
    if (status === "public" && !p.reviewedAt) throw new UserError("راجع الصور والوصف قبل العرض للعموم.");
    await db.property.update({ where: { id }, data: { status } });
    await audit(s.userId, "property.status", "property", id, { from: p.status, to: status });
    return { ok: true, message: "تغيرت الحالة." };
  });
}
export async function removeImage(id: string): Promise<Result> {
  const s = await admin();
  return guard(async () => {
    const i = await db.propertyImage.delete({ where: { id } });
    await audit(s.userId, "property.image_delete", "property", i.propertyId);
    return { ok: true };
  });
}
export async function createOffice(fd: FormData): Promise<Result> {
  const s = await admin();
  return guard(async () => {
    const phone = normalizePhone(str(fd, "phone"));
    const email = str(fd, "email").toLowerCase();
    const [name, contactName, cityId] = ["name", "contactName", "cityId"].map((k) => str(fd, k));
    const areaIds = fd.getAll("areaIds").map(String);
    if (!name || !contactName) throw new UserError("اكتب اسم المكتب والمسؤول.");
    if (!phone) throw new UserError("رقم الهاتف غير صحيح.");
    if (!areaIds.length) throw new UserError("اختر منطقة عمل واحدة على الأقل.");
    await assertArea(cityId, areaIds);
    // بلا بوابة مفعّلة يُسجل المكتب فقط، ويُنشأ حساب دخوله بعد تفعيلها
    const portal = await feature("partnerPortal");
    const login = portal ? await newLogin(email, contactName) : null;
    const o = await db.office.create({ data: { name, contactName, phone, cityId, areas: { create: areaIds.map((areaId) => ({ areaId })) }, ...(login && { users: { create: login.user } }) } });
    await audit(s.userId, "office.create", "office", o.id);
    return { ok: true, message: login ? `أُنشئ الحساب. كلمة المرور تظهر الآن فقط:\n${login.password}` : "أُضيف المكتب. أدخل عقاراته من صفحة العقارات." };
  });
}
async function newLogin(email: string, name: string) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserError("البريد غير صحيح.");
  if (await db.user.findUnique({ where: { email } })) throw new UserError("البريد مستخدم في حساب آخر.");
  const password = randomBytes(9).toString("base64url");
  return { password, user: { email, name, role: "partner" as const, passwordHash: await hashPassword(password) } };
}
/** لمكتب أُضيف والبوابة معطلة */
export async function createOfficeLogin(id: string, fd: FormData): Promise<Result> {
  const s = await admin();
  return guard(async () => {
    const o = await db.office.findUniqueOrThrow({ where: { id }, include: { users: { select: { id: true } } } });
    if (o.users.length) throw new UserError("لهذا المكتب حساب دخول.");
    const login = await newLogin(str(fd, "email").toLowerCase(), o.contactName);
    await db.user.create({ data: { ...login.user, officeId: id } });
    await audit(s.userId, "office.login_create", "office", id);
    return { ok: true, message: `أُنشئ الحساب. كلمة المرور تظهر الآن فقط:\n${login.password}` };
  });
}
export async function toggleOffice(id: string): Promise<Result> {
  const s = await admin();
  return guard(async () => {
    const o = await db.office.findUniqueOrThrow({ where: { id } });
    await db.office.update({ where: { id }, data: { active: !o.active } });
    if (o.active) await db.session.deleteMany({ where: { user: { officeId: id } } });
    await audit(s.userId, o.active ? "office.suspend" : "office.activate", "office", id);
    return { ok: true };
  });
}
export async function resetOfficePassword(id: string): Promise<Result> {
  const s = await admin();
  return guard(async () => {
    const u = await db.user.findFirstOrThrow({ where: { officeId: id } });
    const password = randomBytes(9).toString("base64url");
    await db.user.update({ where: { id: u.id }, data: { passwordHash: await hashPassword(password), lockedUntil: null, failedAttempts: 0 } });
    await db.session.deleteMany({ where: { userId: u.id } });
    await audit(s.userId, "office.password_reset", "office", id);
    return { ok: true, message: `كلمة المرور الجديدة تظهر الآن فقط:\n${password}` };
  });
}

// ───── المالية ─────
export async function addEntry(input: { date: string; description: string; currency: string; lines: { accountId: string; debit: string; credit: string }[] }): Promise<Result> {
  const s = await admin();
  return guard(async () => {
    const lines = input.lines
      .filter((l) => l.accountId || l.debit || l.credit)
      .map((l) => ({ accountId: String(l.accountId), currency: String(input.currency), ...(l.debit ? { debit: acc.parseAmount(l.debit) } : {}), ...(l.credit ? { credit: acc.parseAmount(l.credit) } : {}) }));
    const e = await acc.manualEntry(s.userId, { date: String(input.date), description: String(input.description), lines });
    return { ok: true, message: `رُحّل القيد رقم ${e.number}.` };
  });
}
export async function undoEntry(id: string): Promise<Result> {
  const s = await admin();
  return guard(async () => ({ ok: true as const, message: `رُحّل القيد العكسي رقم ${(await acc.reverseEntry(s.userId, id)).number}.` }));
}
export async function addInvoice(requestId: string, type: "search_fee" | "commission", fd: FormData): Promise<Result> {
  const s = await admin();
  return guard(async () => {
    const currency = str(fd, "currency");
    if (type !== "commission") {
      if (!fd.get("agreement")) throw new UserError("رسوم البحث للطلبات ذات الاتفاق المكتوب فقط. أكّد وجود الاتفاق أولاً.");
      const i = await acc.issueInvoice(s.userId, { type: "search_fee", requestId, currency, amount: str(fd, "amount"), deductFromCommission: str(fd, "plan") !== "revenue" });
      await audit(s.userId, "search_fee.written_agreement", "invoice", i.id);
      return { ok: true, message: `صدرت الفاتورة رقم ${i.number} بمبلغ ${money(String(i.amount), i.currency)}.` };
    }
    const i = await acc.issueInvoice(s.userId, { type, requestId, currency, dealAmount: str(fd, "dealAmount"), pct: str(fd, "pct"), months: str(fd, "months"), partnerShare: str(fd, "partnerShare"), partnerOfficeId: str(fd, "partnerOfficeId") });
    const held = await db.invoice.count({ where: { requestId, type: "search_fee", feeState: "held", deductFromCommission: true, status: { not: "void" } } });
    return {
      ok: true,
      message: [
        `صدرت الفاتورة رقم ${i.number} بمبلغ ${money(String(i.amount), i.currency)}.`,
        i.paid.gt(0) && `خُصمت أمانة العميل ${money(String(i.paid), i.currency)}، والمتبقي ${money(String(i.amount.sub(i.paid)), i.currency)}.`,
        held > 0 && "بقيت رسوم بحث لم تُخصم، لأنها غير محصّلة كاملة أو بعملة أخرى أو أكبر من العمولة. سوّها من صفحة الفواتير.",
      ]
        .filter(Boolean)
        .join("\n"),
    };
  });
}
export async function payInvoice(invoiceId: string, fd: FormData): Promise<Result> {
  const s = await admin();
  return guard(async () => {
    const v = await acc.receiveInvoice(s.userId, { invoiceId, amount: str(fd, "amount"), cashAccountId: str(fd, "cashAccountId"), date: str(fd, "date") });
    return { ok: true, message: `صدر إيصال القبض رقم ${v.number}.` };
  });
}
export async function settleFee(invoiceId: string, fd: FormData): Promise<Result> {
  const s = await admin();
  return guard(async () => {
    const action = str(fd, "action");
    if (action !== "deducted" && action !== "refunded" && action !== "recognized") throw new UserError("اختر طريقة التسوية.");
    await acc.settleSearchFee(s.userId, { invoiceId, action, cashAccountId: str(fd, "cashAccountId") });
    return { ok: true, message: "سُوّيت الرسوم." };
  });
}
export async function addVoucher(fd: FormData): Promise<Result> {
  const s = await admin();
  return guard(async () => {
    const f = Object.fromEntries(["date", "party", "description", "amount", "currency", "cashAccountId", "counterAccountId"].map((k) => [k, str(fd, k)])) as Record<"date" | "party" | "description" | "amount" | "currency" | "cashAccountId" | "counterAccountId", string>;
    if (!f.counterAccountId) throw new UserError("اختر الحساب المقابل.");
    const v = await acc.createVoucher(s.userId, { ...f, kind: str(fd, "kind") === "receipt" ? "receipt" : "payment" });
    return { ok: true, message: `صدر الإيصال رقم ${v.number}.` };
  });
}
export async function addAccount(fd: FormData): Promise<Result> {
  const s = await admin();
  return guard(async () => {
    const [code, name, parentId] = ["code", "name", "parentId"].map((k) => str(fd, k));
    if (!/^\d{4,6}$/.test(code) || !name) throw new UserError("اكتب كوداً من 4 إلى 6 أرقام واسماً.");
    const parent = await db.account.findUnique({ where: { id: parentId } });
    if (!parent || parent.postable) throw new UserError("اختر مجموعة رئيسية.");
    if (code[0] !== parent.code[0]) throw new UserError(`كود هذه المجموعة يبدأ بالرقم ${parent.code[0]}.`);
    if (await db.account.findUnique({ where: { code } })) throw new UserError("الكود مستخدم.");
    const a = await db.account.create({ data: { code, name, type: parent.type, parentId, isCash: parent.code === "1100" } });
    await audit(s.userId, "account.create", "account", a.id);
    return { ok: true, message: "أُضيف الحساب." };
  });
}
export async function toggleAccount(id: string): Promise<Result> {
  await admin();
  return guard(async () => {
    const a = await db.account.findUniqueOrThrow({ where: { id } });
    if (a.system) throw new UserError("حساب أساسي يعتمد عليه النظام.");
    await db.account.update({ where: { id }, data: { active: !a.active } });
    return { ok: true };
  });
}
export async function runSettlement(periodEnd: string, fd: FormData): Promise<Result> {
  const s = await admin();
  return guard(async () => {
    const closing = await feature("periodClosing");
    const r = await acc.settle(s.userId, closing ? periodEnd : tripoliToday(), str(fd, "amount"));
    return { ok: true, message: `${r.distributedBase.lt(0) ? "حُمّلت الخسارة على الشريكين" : `وُزّع ${money(String(r.distributedBase))}`}${closing ? " وأُقفلت الفترة" : ""}.` };
  });
}

// ───── الإعدادات ─────
export async function saveRate(fd: FormData): Promise<Result> {
  const s = await admin();
  return guard(async () => {
    const code = str(fd, "code").toUpperCase();
    if (!/^[A-Z]{3}$/.test(code) || code === "LYD") throw new UserError("رمز العملة ثلاثة أحرف إنجليزية، مثل USD.");
    let rate: InstanceType<typeof D>;
    try {
      rate = new D(str(fd, "rate"));
    } catch {
      throw new UserError("أدخل سعر صرف صحيحاً.");
    }
    if (rate.lte(0) || rate.gt(1e6) || rate.decimalPlaces() > 6) throw new UserError("أدخل سعر صرف صحيحاً.");
    const name = str(fd, "name");
    const existing = await db.currency.findUnique({ where: { code } });
    if (!existing && !name) throw new UserError("اكتب اسم العملة الجديدة.");
    await db.$transaction([
      db.currency.upsert({ where: { code }, create: { code, name, symbol: code, rateToBase: rate }, update: { rateToBase: rate, active: true } }),
      db.fxRate.create({ data: { currency: code, rate, setBy: s.name } }),
    ]);
    await audit(s.userId, "fx.update", "currency", code, { rate: rate.toString() });
    return { ok: true, message: `سعر ${code} الآن ${rate} د.ل. السجلات السابقة لم تتغير.` };
  });
}
export async function addCity(fd: FormData): Promise<Result> {
  await admin();
  return guard(async () => {
    const name = str(fd, "name");
    const regionId = str(fd, "regionId");
    if (!name) throw new UserError("اكتب اسم المدينة.");
    if (!(await db.region.findUnique({ where: { id: regionId } }))) throw new UserError("اختر المنطقة التي تتبعها المدينة.");
    if (await db.city.findUnique({ where: { name } })) throw new UserError("المدينة موجودة.");
    await db.city.create({ data: { name, regionId, sort: await db.city.count() } });
    return { ok: true, message: "أُضيفت المدينة. أضف مناطقها." };
  });
}
export async function addAreas(cityId: string, fd: FormData): Promise<Result> {
  await admin();
  return guard(async () => {
    const names = [...new Set(str(fd, "names").split(/[\n،,]/).map((x) => x.trim()).filter(Boolean))];
    if (!names.length) throw new UserError("اكتب اسم منطقة.");
    const old = new Set((await db.area.findMany({ where: { cityId }, select: { name: true } })).map((a) => a.name));
    const r = await db.area.createMany({ data: names.filter((n) => !old.has(n)).map((name) => ({ cityId, name })) });
    return { ok: true, message: `أُضيفت ${r.count} منطقة.` };
  });
}
export async function toggleArea(id: string): Promise<Result> {
  await admin();
  return guard(async () => {
    const a = await db.area.findUniqueOrThrow({ where: { id } });
    await db.area.update({ where: { id }, data: { active: !a.active } });
    return { ok: true };
  });
}
export async function toggleCity(id: string): Promise<Result> {
  await admin();
  return guard(async () => {
    const c = await db.city.findUniqueOrThrow({ where: { id } });
    await db.city.update({ where: { id }, data: { active: !c.active } });
    return { ok: true };
  });
}
export async function saveNumbers(key: "sla" | "matching", fd: FormData): Promise<Result> {
  const s = await admin();
  return guard(async () => {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(key === "sla" ? DEFAULTS.sla : DEFAULTS.matching)) {
      if (typeof v !== "number") continue;
      const n = Number(str(fd, k));
      if (!Number.isFinite(n) || n < 0 || n > 1000) throw new UserError("أدخل أرقاماً صحيحة.");
      out[k] = n;
    }
    if (key === "sla" && !(out.dayStart < out.dayEnd && out.dayEnd <= 24)) throw new UserError("نهاية الدوام يجب أن تكون بعد بدايته.");
    if (key === "matching" && (out.price + out.area + out.size + out.amenities + out.floor <= 0 || !out.budgetOver || !out.sizeTolerance)) throw new UserError("الأوزان والحدود يجب أن تكون أكبر من صفر.");
    await setSetting(key === "sla" ? "sla" : "matching", out);
    await audit(s.userId, `settings.${key}`, "setting", key, out);
    return { ok: true, message: "حُفظت الإعدادات." };
  });
}
export async function saveFeatures(fd: FormData): Promise<Result> {
  const s = await admin();
  return guard(async () => {
    const out = Object.fromEntries(Object.keys(DEFAULTS.features).map((k) => [k, fd.get(k) === "on"])) as Features;
    await setSetting("features", out);
    await audit(s.userId, "settings.features", "setting", "features", out);
    return { ok: true, message: "حُفظت الميزات." };
  });
}
export async function saveCommission(fd: FormData): Promise<Result> {
  const s = await admin();
  return guard(async () => {
    const pct = (k: string, min: number, max: number, error: string) => {
      const v = toLatinDigits(str(fd, k));
      if (!/^\d{1,3}(\.\d{1,2})?$/.test(v) || Number(v) < min || Number(v) > max) throw new UserError(error);
      return String(new D(v));
    };
    const salePct = pct("salePct", 1, 3, "عمولة البيع بين 1% و3%.");
    const reservePct = pct("reservePct", 0, 90, "نسبة الاحتياطي بين 0% و90%.");
    const [rentMonths, rentPayer] = [str(fd, "rentMonths"), str(fd, "rentPayer")];
    if (!(rentMonths in RENT_MONTHS) || !(rentPayer in RENT_PAYER)) throw new UserError("اختر عمولة الإيجار ومن يدفعها.");
    await setSetting("commission", { salePct, rentMonths, rentPayer: rentPayer as RentPayer });
    await setSetting("finance", { reservePct });
    await audit(s.userId, "settings.commission", "setting", "commission", { salePct, rentMonths, rentPayer, reservePct });
    return { ok: true, message: "حُفظت. الصياغة في الموقع تغيرت، والفواتير السابقة كما هي." };
  });
}
export async function saveContact(fd: FormData): Promise<Result> {
  await admin();
  return guard(async () => {
    const whatsapp = normalizePhone(str(fd, "whatsapp"));
    if (!whatsapp) throw new UserError("رقم واتساب غير صحيح.");
    await setSetting("brand", { whatsapp });
    return { ok: true, message: "حُفظ الرقم." };
  });
}
export async function saveMeta(fd: FormData): Promise<Result> {
  const s = await admin();
  return guard(async () => {
    const pixelId = str(fd, "pixelId");
    if (pixelId && !/^\d{5,25}$/.test(pixelId)) throw new UserError("Pixel ID أرقام فقط.");
    const [capi, page] = [str(fd, "capiToken"), str(fd, "pageToken")];
    // خانة الرمز الفارغة تعني الإبقاء على المحفوظ
    await setSetting("meta", { pixelId, testEventCode: str(fd, "testEventCode"), ...(capi && { capiToken: encryptSetting(capi) }), ...(page && { pageToken: encryptSetting(page) }) });
    await audit(s.userId, "settings.meta", "setting", "meta");
    return { ok: true, message: "حُفظت إعدادات Meta، والرموز مشفّرة." };
  });
}
export async function changePassword(fd: FormData): Promise<Result> {
  const s = await admin();
  return guard(async () => {
    const next = String(fd.get("next") ?? "");
    if (next.length < 10) throw new UserError("كلمة المرور 10 خانات على الأقل.");
    const { verifyPassword } = await import("@/server/crypto");
    const u = await db.user.findUniqueOrThrow({ where: { id: s.userId } });
    if (!(await verifyPassword(String(fd.get("current") ?? ""), u.passwordHash))) throw new UserError("كلمة المرور الحالية غير صحيحة.");
    await db.user.update({ where: { id: u.id }, data: { passwordHash: await hashPassword(next) } });
    await audit(s.userId, "user.password", "user", u.id);
    return { ok: true, message: "تغيرت كلمة المرور." };
  });
}

// ───── الإشعارات ─────
export async function readNotification(fd: FormData) {
  await admin();
  const id = str(fd, "id");
  const n = await db.notification.update({ where: { id }, data: { readAt: new Date() } });
  redirect(n.href.startsWith("/admin") ? n.href : "/admin");
}
export async function readAll(): Promise<Result> {
  await admin();
  return guard(async () => {
    await db.notification.updateMany({ where: { readAt: null }, data: { readAt: new Date() } });
    return { ok: true };
  });
}
export async function checkSlaNow(): Promise<Result> {
  await admin();
  return guard(async () => {
    const r = await runSlaCheck();
    return { ok: true, message: `المتأخر الآن: ${r.overdue}. تنبيهات جديدة: ${r.created}.` };
  });
}
