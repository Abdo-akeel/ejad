import { beforeAll, expect, test } from "vitest";
import { createHmac } from "node:crypto";
import { match, type MatchProperty, type MatchRequest } from "@/server/matching";
import { DEFAULTS } from "@/server/settings";
import { decrypt, encrypt, verifyMetaSignature } from "@/server/crypto";
import { runSlaCheck, workHoursBetween } from "@/server/sla";
import { importLead } from "@/server/meta";
import { sendTemplate } from "@/server/whatsapp";
import sharp from "sharp";
import { publicListings, roughBudget } from "@/server/dto";
import { get, processImage, smallKey } from "@/server/storage";
import { refs } from "@/server/refs";
import { budgetText, matchText } from "@/lib/labels";
import { db } from "@/server/db";
import { matchesFor } from "@/server/dto";
import { createProperty, propertySchema, storePhoto, updateProperty } from "@/server/properties";
import { requestSchema, updateRequest } from "@/server/requests";
import { normalizePhone, toLatinDigits } from "@/lib/format";
import { addProperty, addRequest, reset, world, type World } from "./fixtures";

const R: MatchRequest = { purpose: "sale", type: "apartment", altTypes: [], furnished: null, rentPayment: null, leaseMonths: null, cityId: "t", areaId: "a", altAreaIds: ["b"], budgetMax: 100000, currency: "LYD", sizeMin: 100, sizeMax: 150, floorMin: null, floorMax: null, legalStatus: null, legalLevel: null, amenities: [] };
const P: MatchProperty = { purpose: "sale", type: "apartment", furnished: null, rentPayment: null, leaseMonths: null, cityId: "t", areaId: "a", price: 95000, currency: "LYD", size: 120, floor: 1, legalStatus: null, amenities: ["elevator"] };
const go = (r: Partial<MatchRequest>, p: Partial<MatchProperty> = {}) => match({ ...R, ...r }, { ...P, ...p }, { LYD: 1, USD: 5 }, DEFAULTS.matching);

test("المطابقة: الإلزامي يستبعد والمفضّل ينقص النسبة", () => {
  expect(go({})).toMatchObject({ eligible: true, score: 100 });
  expect(go({ amenities: [{ key: "well", level: "mandatory" }] })).toMatchObject({ eligible: false, score: 0 });
  expect(go({ amenities: [{ key: "well", level: "preferred" }] })).toMatchObject({ eligible: true, score: 88 });
  expect(go({}, { areaId: "b" }).score).toBe(90);
  expect(go({}, { areaId: "z" }).score).toBe(70);
});
test("المطابقة: تحويل العملات وحد تجاوز الميزانية", () => {
  expect(go({}, { price: 20000, currency: "USD" }).score).toBe(100);
  expect(go({}, { price: 20800, currency: "USD" }).score).toBe(86);
  expect(go({}, { price: 23000, currency: "USD" }).eligible).toBe(false);
  expect(go({}, { price: 1, currency: "EUR" }).blockers).toContain("سعر الصرف غير محدد");
});
test("ساعات العمل تتخطى الليل والجمعة", () => {
  const h = DEFAULTS.sla;
  // الخميس 17:00 بتوقيت طرابلس إلى السبت 10:00 = ساعة + ساعة
  expect(workHoursBetween(new Date("2026-12-24T15:00:00Z"), new Date("2026-12-26T08:00:00Z"), h)).toBe(2);
  expect(workHoursBetween(new Date("2026-12-25T08:00:00Z"), new Date("2026-12-25T15:00:00Z"), h)).toBe(0);
});
test("الهاتف والميزانية التقريبية", () => {
  for (const p of ["0912345678", "912345678", "+218 91 234 5678", "00218912345678", "٠٩١٢٣٤٥٦٧٨"]) expect(normalizePhone(p)).toBe("218912345678");
  expect(normalizePhone("12345")).toBeNull();
  expect(normalizePhone("+20 100 123 4567")).toBe("201001234567");
  expect(roughBudget(317250)).toBe(350000);
});
test("التشفير وتوقيع Meta", () => {
  const c = encrypt("EAAB-secret");
  expect(c).not.toContain("secret");
  expect(decrypt(c)).toBe("EAAB-secret");
  expect(() => decrypt(c.slice(0, -4) + "AAAA")).toThrow();
  const sig = `sha256=${createHmac("sha256", "s").update("{}").digest("hex")}`;
  expect(verifyMetaSignature("{}", sig, "s")).toBe(true);
  expect(verifyMetaSignature("{ }", sig, "s")).toBe(false);
  expect(verifyMetaSignature("{}", sig, undefined)).toBe(false);
});

let w: World;
beforeAll(async () => {
  await reset();
  w = await world();
});
test("Lead Ads: طلب واحد لكل lead مع ترك الناقص للمدير", async () => {
  await db.city.update({ where: { name: "مصراتة" }, data: { active: true } });
  const f = [{ name: "full_name", values: ["سالم"] }, { name: "phone_number", values: ["+218911234567"] }, { name: "المدينة", values: ["مصراتة"] }, { name: "الميزانية", values: ["٢٥٠,٠٠٠ دينار"] }, { name: "نوع_العقار", values: ["حوش"] }, { name: "الغرض", values: ["إيجار"] }];
  expect((await importLead("L1", f)).status).toBe("created");
  expect((await importLead("L1", f)).status).toBe("duplicate");
  const r = await db.buyerRequest.findUniqueOrThrow({ where: { metaLeadId: "L1" }, include: { city: true } });
  expect(r).toMatchObject({ source: "meta_lead_ads", type: "house", purpose: "rent", areaId: null });
  expect(r.city?.name).toBe("مصراتة");
  expect(Number(r.budgetMax)).toBe(250000);
  expect((await importLead("L2", [{ name: "phone_number", values: ["123"] }])).status).toBe("invalid_phone");
});
test("Lead Ads: «شقة مكتبية» لا تُقرأ شقة، و«منزل» و«حوش» نوع واحد", async () => {
  const lead = async (id: string, phone: string, type: string) => {
    expect((await importLead(id, [{ name: "phone_number", values: [phone] }, { name: "نوع_العقار", values: [type] }])).status).toBe("created");
    return db.buyerRequest.findUniqueOrThrow({ where: { metaLeadId: id } });
  };
  expect(await lead("T1", "0917770001", "شقة مكتبية")).toMatchObject({ type: "office_apartment", category: "commercial" });
  expect(await lead("T2", "0917770002", "شقة")).toMatchObject({ type: "apartment", category: "residential" });
  expect(await lead("T3", "0917770003", "مكتب")).toMatchObject({ type: "office", category: "commercial" });
  expect(await lead("T4", "0917770004", "منزل")).toMatchObject({ type: "house" });
  expect(await lead("T5", "0917770005", "حوش")).toMatchObject({ type: "house" });
});
test("شقة مكتبية: طلب يطابق عقاراً من نوعه في البيع والإيجار", async () => {
  for (const [i, purpose] of (["sale", "rent"] as const).entries()) {
    const r = await addRequest(w, { phone: `091888000${i}`, purpose, category: "commercial", type: "office_apartment" });
    expect(await db.buyerRequest.findUniqueOrThrow({ where: { id: r.id } })).toMatchObject({ purpose, type: "office_apartment" });
    expect(go({ purpose, type: "office_apartment" }, { purpose, type: "office_apartment" }).eligible).toBe(true);
    expect(go({ purpose, type: "office_apartment" }, { purpose, type: "apartment" }).eligible).toBe(false);
  }
});
test("النوع القريب يظهر بنسبة أقل، والأنواع الإضافية بنسبتها كاملة", async () => {
  expect(go({ type: "office" }, { type: "office" }).score).toBe(100);
  expect(go({ type: "office" }, { type: "office_apartment" })).toMatchObject({ eligible: true, score: 85 });
  expect(go({ type: "office_apartment" }, { type: "office" })).toMatchObject({ eligible: true, score: 85 });
  expect(go({ type: "house", altTypes: ["villa"] }, { type: "villa" })).toMatchObject({ eligible: true, score: 100 });
  expect(go({ type: "house", altTypes: ["villa"] }, { type: "apartment" }).eligible).toBe(false);

  const o = { category: "commercial", purpose: "rent", price: "3000" } as const;
  const near = await addProperty(w, null, w.admin.id, { ...o, type: "office_apartment" });
  const exact = await addProperty(w, null, w.admin.id, { ...o, type: "office" });
  const shop = await addProperty(w, null, w.admin.id, { ...o, type: "shop" });
  const ids = async (q: Parameters<typeof addRequest>[1]) => (await matchesFor((await addRequest(w, { category: "commercial", purpose: "rent", budgetMax: "3000", ...q })).id)).map((m) => m.property.id);
  expect(await ids({ phone: "0919990001", type: "office" })).toEqual([exact.id, near.id]);
  expect((await ids({ phone: "0919990002", type: "shop", altTypes: ["office"] })).sort()).toEqual([exact.id, near.id, shop.id].sort());
});
test("شروط الإيجار: تفضيل يغيّر النسبة ولا يستبعد، ولا أثر لها في البيع", () => {
  const rent = { purpose: "rent", furnished: true, rentPayment: "quarterly", leaseMonths: 12 } as const;
  expect(go(rent, { purpose: "rent", furnished: true, rentPayment: "monthly", leaseMonths: 6 }).score).toBe(100);
  const bad = go(rent, { purpose: "rent", furnished: false, rentPayment: "annual", leaseMonths: 24 });
  expect(bad.eligible).toBe(true);
  expect(bad.score).toBeLessThan(100);
  expect(bad.notes.map((n) => n.text)).toEqual(expect.arrayContaining(["غير مفروش", "يطلب مقدّماً أكبر", "يطلب مدة عقد أطول"]));
  expect(go({ ...rent, purpose: "sale" }).score).toBe(100);
});
test("ما لا معنى له في النوع أو الغرض لا يُحفظ", async () => {
  const terms = { furnished: true, rentPayment: "annual", leaseMonths: 12 } as const;
  const land = await addProperty(w, null, w.admin.id, { category: "investment", type: "land", rooms: 3, bathrooms: 1, floor: 2, ...terms });
  expect(land).toMatchObject({ rooms: null, bathrooms: null, floor: null, furnished: null, rentPayment: null, leaseMonths: null });
  const flat = await addProperty(w, null, w.admin.id, { purpose: "rent", rooms: 3, ...terms });
  expect(flat).toMatchObject({ rooms: 3, floor: 2, ...terms });
  await updateProperty(w.admin.id, flat.id, { price: "1000", currency: "LYD", rentPayment: "monthly" });
  expect(await db.property.findUniqueOrThrow({ where: { id: flat.id } })).toMatchObject({ furnished: null, rentPayment: "monthly", leaseMonths: null });
  await expect(db.property.update({ where: { id: land.id }, data: { leaseMonths: 6 } })).rejects.toThrow(/properties_rent_terms/);

  const base = { purpose: "rent", category: "residential", type: "house", altTypes: ["villa", "house", "villa"], cityId: w.city.id, areaId: w.areaA.id, budgetMax: "2000", currency: "LYD", name: "سالم", phone: "0919990003", furnished: "no", rentPayment: "", leaseMonths: "6", floorMin: "1" };
  const r = await addRequest(w, requestSchema.parse(base));
  expect(await db.buyerRequest.findUniqueOrThrow({ where: { id: r.id } })).toMatchObject({ type: "house", altTypes: ["villa"], furnished: false, rentPayment: null, leaseMonths: 6, floorMin: null });
  await updateRequest(w.admin.id, r.id, requestSchema.parse({ ...base, purpose: "sale", altTypes: [] }));
  expect(await db.buyerRequest.findUniqueOrThrow({ where: { id: r.id } })).toMatchObject({ altTypes: [], furnished: null, leaseMonths: null });
  expect(requestSchema.safeParse({ ...base, altTypes: ["villa", "floor", "apartment", "rest_house"] }).success).toBe(false);
  expect(requestSchema.safeParse({ ...base, leaseMonths: "7" }).success).toBe(false);
  expect(propertySchema.shape.furnished.parse("")).toBeUndefined();
});
test("الإطلاق على طرابلس وحدها، والطلب القديم في مدينة موقوفة يبقى قابلاً للتعديل", async () => {
  await db.city.updateMany({ where: { name: { not: "طرابلس" } }, data: { active: false } });
  expect((await refs()).cities.map((c) => c.name)).toEqual(["طرابلس"]);
  expect(await db.city.count()).toBeGreaterThan(80);
  const sabha = await db.area.findFirstOrThrow({ where: { city: { name: "سبها" } } });
  const at = { cityId: sabha.cityId, areaId: sabha.id };
  await expect(addRequest(w, { phone: "0927770010", ...at })).rejects.toThrow("المدينة");
  const old = await addRequest(w, { phone: "0927770011" });
  await db.buyerRequest.update({ where: { id: old.id }, data: at });
  const input = requestSchema.parse({ purpose: "sale", category: "residential", type: "house", ...at, budgetMax: "5", currency: "LYD", name: "سالم", phone: "0927770011" });
  await updateRequest(w.admin.id, old.id, input);
  expect((await refs(sabha.cityId)).cities.map((c) => c.name)).toContain("سبها");
  const p = await addProperty(w, null, w.admin.id);
  await db.property.update({ where: { id: p.id }, data: { status: "public", ...at } });
  expect((await publicListings()).map((x) => x.id)).not.toContain(p.id);
});
test("الميزانية السنوية تُقارن بالإيجار الشهري", async () => {
  const rent = { purpose: "rent", budgetPeriod: "annual", budgetMax: 24000 } as const;
  expect(go(rent, { purpose: "rent", price: 2000 }).notes).toContainEqual({ ok: true, text: "ضمن الميزانية" });
  expect(go(rent, { purpose: "rent", price: 2300 }).eligible).toBe(false);
  expect(budgetText({ ...rent, currency: "LYD" })).toBe("24,000 د.ل سنوياً");
  const r = await addRequest(w, { phone: "0927770012", purpose: "rent", budgetPeriod: "annual", budgetMax: "24000" });
  expect((await db.buyerRequest.findUniqueOrThrow({ where: { id: r.id } })).budgetPeriod).toBe("annual");
});
test("العميل يقرأ الفرق نصاً بدل النسبة", () => {
  const names = { elevator: "مصعد (أصنصير)" };
  const m = match({ ...R, amenities: [{ key: "elevator", level: "preferred" }] }, { ...P, amenities: [] }, { LYD: 1 }, DEFAULTS.matching, names);
  expect(matchText(m.diff, m.score)).toBe("مطابق — بدون مصعد");
  expect(matchText([], 100)).toBe("مطابق لكل ما طلبته");
  expect(matchText(null, 78)).not.toContain("78");
});
test("الصور المحفوظة بلا EXIF ولا GPS، والاتجاه محفوظ", async () => {
  const input = await sharp({ create: { width: 1200, height: 800, channels: 3, background: "#888" } })
    .jpeg()
    .withExif({ IFD0: { Make: "PhoneMaker", Copyright: "Owner" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "32/1 53/1 0/1", GPSLongitudeRef: "E", GPSLongitude: "13/1 11/1 0/1" } })
    .withMetadata({ orientation: 6 })
    .toBuffer();
  expect((await sharp(input).metadata()).exif?.toString("latin1")).toContain("PhoneMaker");
  const out = await processImage(input);
  for (const key of [out.original, out.watermarked, smallKey(out.watermarked)]) {
    const file = await get(key);
    const m = await sharp(file).metadata();
    expect([m.exif, m.xmp, m.iptc, m.orientation], key).toEqual([undefined, undefined, undefined, undefined]);
    expect(file.includes("PhoneMaker")).toBe(false);
    expect([m.width, m.height]).toEqual(key.startsWith("small/") ? [667, 1000] : [800, 1200]);
  }
});
test("الصورة لا تُنسب إلا إلى عقار رافعها", async () => {
  const photo = await storePhoto(w.o1.userId, await sharp({ create: { width: 60, height: 60, channels: 3, background: "#888" } }).png().toBuffer());
  const add = (o: { id: string; userId: string }, p: string) => createProperty({ userId: o.userId, officeId: o.id }, { purpose: "sale", category: "residential", type: "apartment", price: "1000", currency: "LYD", cityId: w.city.id, areaId: w.areaA.id, size: 100, amenities: [] }, [p]);
  await expect(add(w.o2, photo)).rejects.toThrow(/التحقق من إحدى الصور/);
  await expect(add(w.o1, "original/x.jpg")).rejects.toThrow(/التحقق من إحدى الصور/);
  expect(await db.propertyImage.count({ where: { propertyId: (await add(w.o1, photo)).id } })).toBe(1);
});
test("ملف ليس صورة، أو أكبر من ذاكرة الخادم، يُرفض برسالة", async () => {
  await expect(processImage(Buffer.from("<svg>".repeat(20)))).rejects.toThrow(/تعذرت قراءة/);
  await expect(processImage(await sharp({ create: { width: 4000, height: 3000, channels: 3, background: "#888" } }).png().toBuffer())).rejects.toThrow(/تعذر تصغير/);
});
test("SLA: تنبيه واحد لكل تأخير", async () => {
  const r = await addRequest(w, { phone: "0927770001" });
  await db.buyerRequest.update({ where: { id: r.id }, data: { searchingAt: new Date(Date.now() - 72 * 3600e3) } });
  const a = await runSlaCheck();
  expect(a.created).toBeGreaterThanOrEqual(1);
  expect((await runSlaCheck()).created).toBe(0);
});
test("واتساب بلا إعدادات يعيد رابط wa.me ويسجل", async () => {
  const s = await sendTemplate("ejad_request_received", "218911234567", ["سالم", "EJ-1", "tok"]);
  expect(s.sent).toBe(false);
  expect(s.link).toContain("https://wa.me/218911234567?text=");
  expect((await db.whatsappMessage.findFirstOrThrow()).status).toBe("fallback");
});
test("ليبيا كلها مقسمة، وقاعدة البيانات تحرس الجغرافيا والعملة", async () => {
  const regions = await db.region.findMany({ orderBy: { sort: "asc" }, include: { cities: { include: { _count: { select: { areas: true } } } } } });
  expect(regions.map((r) => r.name)).toEqual(["المنطقة الغربية", "الجبل الغربي", "المنطقة الوسطى", "المنطقة الشرقية", "المنطقة الجنوبية"]);
  for (const r of regions) {
    expect(r.cities.length, r.name).toBeGreaterThan(5);
    for (const c of r.cities) expect(c._count.areas, c.name).toBeGreaterThan(1);
  }
  const r = await addRequest(w, { phone: "0927770002" });
  const sabha = await db.city.findUniqueOrThrow({ where: { name: "سبها" } });
  await expect(db.buyerRequest.update({ where: { id: r.id }, data: { cityId: sabha.id } })).rejects.toThrow(/AREA_NOT_IN_CITY/);
  await expect(db.buyerRequest.update({ where: { id: r.id }, data: { currency: "XXX" } })).rejects.toThrow(/UNKNOWN_CURRENCY/);
  await expect(db.currency.update({ where: { code: "LYD" }, data: { rateToBase: 2 } })).rejects.toThrow(/currencies_lyd_base/);
});

test("عقار لم يُؤكد توفره: تنبيه واحد في اليوم", async () => {
  const p = await addProperty(w, w.o1.id, w.o1.userId);
  await runSlaCheck();
  const count = () => db.notification.count({ where: { type: "stale" } });
  const before = await count();
  await db.property.update({ where: { id: p.id }, data: { lastAvailabilityConfirmedAt: new Date(Date.now() - 15 * 86400e3) } });
  await runSlaCheck();
  await runSlaCheck();
  expect(await count()).toBe(before + 1);
});

test("أرقام وفواصل لوحة المفاتيح العربية", () => {
  expect(toLatinDigits("٤٠٠٬٠٠٠٫٥")).toBe("400000.5");
});
