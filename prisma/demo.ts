// بيانات تجريبية للعرض والاختبار اليدوي. لا يعمل على قاعدة فيها طلبات أو عقارات.
import "dotenv/config";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { issueInvoice, receiveInvoice, createVoucher } from "../src/server/accounting";
import { db } from "../src/server/db";
import { hashPassword } from "../src/server/crypto";
import { dispatch, respond } from "../src/server/dispatch";
import { matchesFor } from "../src/server/dto";
import { createProperty, type PropertyInput } from "../src/server/properties";
import { createRequest, setStatus, type RequestInput } from "../src/server/requests";
import { tripoliToday } from "../src/lib/format";

if ((await db.buyerRequest.count()) || (await db.property.count())) {
  console.error("القاعدة فيها بيانات، ولم يُضف شيء. استخدم قاعدة جديدة للتجربة.");
  process.exit(1);
}
const admin = await db.user.findFirst({ where: { role: "admin" } });
if (!admin) throw new Error("شغّل npm run db:seed أولاً");
const PASSWORD = process.env.DEMO_OFFICE_PASSWORD || "demo-office-2026";

const area = async (city: string, name: string) => {
  const a = await db.area.findFirstOrThrow({ where: { name, city: { name: city } } });
  return { cityId: a.cityId, areaId: a.id };
};
const office = async (name: string, contactName: string, phone: string, email: string, places: [string, string][]) => {
  const areas = await Promise.all(places.map(([c, a]) => area(c, a)));
  const o = await db.office.create({ data: { name, contactName, phone, cityId: areas[0].cityId, areas: { create: areas.map(({ areaId }) => ({ areaId })) }, users: { create: { email, name: contactName, role: "partner", passwordHash: await hashPassword(PASSWORD) } } }, include: { users: true } });
  return { userId: o.users[0].id, officeId: o.id };
};
const tripoli = await office("مكتب تجريبي طرابلس", "مسؤول طرابلس", "218910000001", "tripoli@demo.ejad", [["طرابلس", "حي الأندلس"], ["طرابلس", "السراج"], ["طرابلس", "بن عاشور"]]);
const janzour = await office("مكتب تجريبي جنزور", "مسؤول جنزور", "218920000002", "janzour@demo.ejad", [["طرابلس", "جنزور"], ["طرابلس", "السياحية"]]);
const stock = { userId: admin.id, officeId: null };

const hero = await readFile("public/brand/hero.webp");
const crops = [[0, 0, 780, 585], [150, 60, 520, 390], [180, 360, 480, 340], [420, 200, 360, 420]];
const photos = async (n: number) =>
  Promise.all(crops.slice(0, n).map(async ([left, top, width, height], i) => new File([new Uint8Array(await sharp(hero).extract({ left, top, width, height }).jpeg().toBuffer())], `${i}.jpg`, { type: "image/jpeg" })));

type P = Omit<PropertyInput, "cityId" | "areaId" | "currency" | "category"> & { at: [string, string]; category?: PropertyInput["category"]; by: typeof stock | typeof tripoli; photos: number; show?: boolean; raw?: boolean };
const add = async ({ at, by, photos: n, show, raw, ...p }: P) => {
  const row = await createProperty(by, { category: "residential", ...p, currency: "LYD", ...(await area(...at)) }, await photos(n));
  if (!raw) await db.property.update({ where: { id: row.id }, data: { reviewedAt: new Date(), ...(show && { status: "public" as const }) } });
  return row;
};
const secret = { exactAddressSecret: "عنوان تجريبي سري", ownerContactSecret: "مالك تجريبي" };
await add({ at: ["طرابلس", "حي الأندلس"], by: tripoli, photos: 4, purpose: "sale", type: "apartment", price: "420000", size: 160, rooms: 3, bathrooms: 2, floor: 3, legalStatus: "real_estate_certificate", amenities: ["elevator", "generator", "private_parking"], highlights: "تشطيب حديث وقريبة من البحر", description: "صالون وثلاث غرف نوم ومطبخ منفصل.", ...secret });
await add({ at: ["طرابلس", "السراج"], by: tripoli, photos: 3, purpose: "sale", type: "apartment", price: "385000", size: 145, rooms: 3, bathrooms: 2, floor: 1, amenities: ["generator", "paved_road"], ...secret });
await add({ at: ["طرابلس", "بن عاشور"], by: stock, photos: 2, purpose: "sale", type: "apartment", price: "470000", size: 180, rooms: 4, bathrooms: 2, floor: 5, amenities: ["elevator"], ...secret });
await add({ at: ["طرابلس", "حي الأندلس"], by: stock, photos: 1, purpose: "sale", type: "apartment", price: "650000", size: 210, rooms: 4, bathrooms: 3, floor: 2, amenities: ["elevator", "solar"], show: true, ...secret });
await add({ at: ["طرابلس", "جنزور"], by: janzour, photos: 3, purpose: "rent", type: "villa", price: "4500", size: 380, rooms: 5, bathrooms: 4, amenities: ["well", "private_parking", "generator"], ...secret });
await add({ at: ["طرابلس", "السياحية"], by: janzour, photos: 0, purpose: "rent", type: "apartment", price: "1800", size: 130, rooms: 3, bathrooms: 1, floor: 2, amenities: [], raw: true, ...secret });
await add({ at: ["طرابلس", "سوق الجمعة"], by: stock, photos: 2, purpose: "sale", type: "shop", category: "commercial", price: "290000", size: 90, floor: 0, amenities: ["paved_road"], show: true, ...secret });
await add({ at: ["طرابلس", "عين زارة"], by: stock, photos: 1, purpose: "sale", type: "house", price: "210000", size: 300, rooms: 5, bathrooms: 2, amenities: ["well"], show: true, ...secret });

await add({ at: ["طرابلس", "حي الأندلس"], by: tripoli, photos: 2, purpose: "rent", type: "office_apartment", category: "commercial", price: "2500", size: 140, rooms: 4, bathrooms: 2, floor: 2, furnished: true, rentPayment: "semiannual", leaseMonths: 12, amenities: ["elevator"], show: true, ...secret });

type R = Partial<RequestInput> & { at: [string, string]; name: string; phone: string; budgetMax: string };
const ask = async ({ at, ...r }: R) => createRequest({ purpose: "sale", category: "residential", type: "apartment", currency: "LYD", altTypes: [], altAreaIds: [], amenities: [], ...(await area(...at)), ...r }, "web");
const r1 = await ask({ at: ["طرابلس", "حي الأندلس"], name: "عميل تجريبي أول", phone: "0911000001", budgetMax: "450000", sizeMin: 140, sizeMax: 200, amenities: [{ key: "generator", level: "mandatory" }, { key: "elevator", level: "preferred" }], altAreaIds: [(await area("طرابلس", "السراج")).areaId], notes: "يفضّل الأدوار الوسطى." });
const r2 = await ask({ at: ["طرابلس", "جنزور"], name: "عميل تجريبي ثانٍ", phone: "0921000002", purpose: "rent", type: "villa", budgetMax: "5000" });
await ask({ at: ["طرابلس", "عين زارة"], name: "عميل تجريبي ثالث", phone: "0941000003", type: "house", budgetMax: "200000" });
await ask({ at: ["طرابلس", "تاجوراء"], name: "عميل تجريبي رابع", phone: "0921000004", type: "house", budgetMax: "260000" });
await setStatus(admin.id, r1.id, "searching");
await setStatus(admin.id, r2.id, "searching");

const best = (await matchesFor(r1.id)).filter((m) => m.result.eligible && m.property.reviewed).slice(0, 2);
const sent = await dispatch(admin.id, { requestId: r1.id, propertyIds: best.map((m) => m.property.id), note: "اخترنا لك الأقرب إلى طلبك." });
const item = await db.dispatchItem.findFirstOrThrow({ where: { requestId: r1.id }, orderBy: { matchScore: "desc" } });
await respond(r1.id, item.id, "viewing_requested");

const cash = await db.account.findUniqueOrThrow({ where: { code: "1110" } });
const ads = await db.account.findUniqueOrThrow({ where: { code: "5200" } });
const today = tripoliToday();
const fee = await issueInvoice(admin.id, { type: "search_fee", requestId: r1.id, amount: "200", currency: "LYD" });
await receiveInvoice(admin.id, { invoiceId: fee.id, amount: "200", cashAccountId: cash.id, date: today });
const commission = await issueInvoice(admin.id, { type: "commission", requestId: r1.id, dealAmount: "420000", pct: "2", currency: "LYD" });
await receiveInvoice(admin.id, { invoiceId: commission.id, amount: "5000", cashAccountId: cash.id, date: today });
await createVoucher(admin.id, { kind: "payment", date: today, party: "ممول إعلانات", description: "إعلان تجريبي", amount: "750", currency: "LYD", cashAccountId: cash.id, counterAccountId: ads.id });

console.log(`جاهز. المكاتب: tripoli@demo.ejad وjanzour@demo.ejad (بعد تفعيل بوابة المكاتب من الإعدادات)، كلمة المرور ${PASSWORD}
متابعة العميل: ${r1.trackingCode} مع 0001${sent.ok && !sent.pdf ? "\nتنبيه: لم يُولّد PDF، راجع CHROME_PATH" : ""}`);
process.exit(0);
