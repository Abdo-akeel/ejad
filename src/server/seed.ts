import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "./db";
import { hashPassword } from "./crypto";
import { COMMON, LIBYA } from "../../prisma/libya";

const AMENITIES = [
  ["elevator", "مصعد (أصنصير)"],
  ["generator", "مولد كهرباء"],
  ["solar", "طاقة شمسية"],
  ["well", "بئر مياه"],
  ["parkeggio", "بركيدجو"],
  ["private_parking", "موقف خاص"],
  ["paved_road", "شارع معبّد"],
];
type A = [code: string, name: string, type: "asset" | "liability" | "equity" | "revenue" | "expense", o?: { group?: boolean; cash?: boolean; system?: boolean }];
const ACCOUNTS: A[] = [
  ["1000", "الأصول", "asset", { group: true }],
  ["1100", "النقدية", "asset", { group: true }],
  ["1110", "الخزينة", "asset", { cash: true, system: true }],
  ["1120", "المصرف", "asset", { cash: true, system: true }],
  ["1200", "ذمم العملاء", "asset", { system: true }],
  ["1500", "أصول ثابتة ومعدات", "asset"],
  ["2000", "الالتزامات", "liability", { group: true }],
  ["2100", "أمانات العملاء (رسوم البحث)", "liability", { system: true }],
  ["2200", "مستحقات المكاتب الشريكة", "liability", { system: true }],
  ["2300", "مصروفات مستحقة", "liability"],
  ["3000", "حقوق الشركاء", "equity", { group: true }],
  ["3110", "رأس مال عبدالرحمن", "equity"],
  ["3120", "رأس مال هيثم", "equity"],
  ["3210", "جاري الشريك عبدالرحمن", "equity", { system: true }],
  ["3220", "جاري الشريك هيثم", "equity", { system: true }],
  ["3800", "أرباح غير موزعة", "equity", { system: true }],
  ["3900", "احتياطي التشغيل والإعلانات", "equity", { system: true }],
  ["4000", "الإيرادات", "revenue", { group: true }],
  ["4100", "إيراد العمولات", "revenue", { system: true }],
  ["4200", "إيراد رسوم البحث", "revenue", { system: true }],
  ["4800", "إيرادات أخرى", "revenue"],
  ["4900", "أرباح فروق العملة", "revenue", { system: true }],
  ["5000", "المصروفات", "expense", { group: true }],
  ["5100", "حصة المكاتب الشريكة من العمولة", "expense", { system: true }],
  ["5200", "إعلانات وتسويق", "expense"],
  ["5300", "رواتب ومكافآت", "expense"],
  ["5400", "إيجار المكتب", "expense"],
  ["5500", "اتصالات وإنترنت", "expense"],
  ["5600", "استضافة وبرمجيات", "expense"],
  ["5700", "تنقلات ومعاينات", "expense"],
  ["5800", "مصروفات أخرى", "expense"],
  ["5900", "خسائر فروق العملة", "expense", { system: true }],
];

/** بيانات التأسيس: مناطق ليبيا ومدنها وأحياؤها، والعملات والمرافق وشجرة الحسابات والشريكان. آمن لإعادة التشغيل */
export async function seed() {
  const regionNames = Object.keys(LIBYA);
  const regionsHad = new Set((await db.region.findMany()).map((r) => r.name));
  await db.region.createMany({ data: regionNames.map((name, sort) => ({ name, sort })).filter((r) => !regionsHad.has(r.name)) });
  const regionId = Object.fromEntries((await db.region.findMany()).map((r) => [r.name, r.id]));
  const cities = Object.entries(LIBYA).flatMap(([region, c]) => Object.entries(c).map(([name, areas]) => ({ region, name, areas })));
  // الإطلاق الأول في طرابلس. بقية المدن تُؤسس موقوفة وتُفعّل من /admin/settings، وإعادة التشغيل لا تغيّر ما فعّلته الإدارة
  const LAUNCH_CITY = "طرابلس";
  const citiesHad = new Set((await db.city.findMany()).map((c) => c.name));
  await db.city.createMany({ data: cities.map((c, sort) => ({ name: c.name, regionId: regionId[c.region], sort, active: c.name === LAUNCH_CITY })).filter((c) => !citiesHad.has(c.name)) });
  const cityId = Object.fromEntries((await db.city.findMany()).map((c) => [c.name, c.id]));
  const areasHad = new Set((await db.area.findMany()).map((a) => `${a.cityId}/${a.name}`));
  await db.area.createMany({ data: cities.flatMap((c) => [...new Set([...COMMON, ...c.areas])].map((name) => ({ cityId: cityId[c.name], name }))).filter((a) => !areasHad.has(`${a.cityId}/${a.name}`)) });

  // USD وEUR معطلتان حتى تُدخل الإدارة سعر الصرف الفعلي، فلا تُحسب أي مطابقة أو قيد بسعر وهمي
  for (const c of [
    { code: "LYD", name: "دينار ليبي", symbol: "د.ل", isBase: true, rateToBase: 1 },
    { code: "USD", name: "دولار أمريكي", symbol: "$", rateToBase: 1, active: false },
    { code: "EUR", name: "يورو", symbol: "€", rateToBase: 1, active: false },
  ]) await db.currency.upsert({ where: { code: c.code }, create: c, update: {} });
  for (const [i, [key, name]] of AMENITIES.entries()) await db.amenity.upsert({ where: { key }, create: { key, name, sort: i }, update: {} });

  for (const [code, name, type, o = {}] of ACCOUNTS) {
    const parentCode = code.startsWith("111") || code.startsWith("112") ? "1100" : code.endsWith("000") ? null : `${code[0]}000`;
    const parent = parentCode ? await db.account.findUnique({ where: { code: parentCode } }) : null;
    await db.account.upsert({ where: { code }, create: { code, name, type, postable: !o.group, isCash: !!o.cash, system: !!(o.system || o.group), parentId: parent?.id }, update: {} });
  }

  for (const [name, env, code] of [
    ["عبدالرحمن", "ABDULRAHMAN", "3210"],
    ["هيثم", "HAITHAM", "3220"],
  ]) {
    const email = (process.env[`SEED_${env}_EMAIL`] || `${env.toLowerCase()}@ejad.local`).toLowerCase();
    let user = await db.user.findUnique({ where: { email } });
    if (!user) {
      const password = process.env[`SEED_${env}_PASSWORD`] || randomBytes(9).toString("base64url");
      user = await db.user.create({ data: { email, name, role: "admin", passwordHash: await hashPassword(password) } });
      console.log(`حساب ${name}: ${email}${process.env[`SEED_${env}_PASSWORD`] ? "" : ` | كلمة المرور (تظهر مرة واحدة): ${password}`}`);
    }
    const account = await db.account.findUniqueOrThrow({ where: { code } });
    await db.partner.upsert({ where: { name }, create: { name, sharePercent: 50, userId: user.id, accountId: account.id }, update: {} });
  }
}
