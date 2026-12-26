import { db } from "@/server/db";
import { host } from "@/server/runtime";
import { seed } from "@/server/seed";
import { createProperty, type PropertyInput } from "@/server/properties";
import { createRequest, setStatus, type RequestInput } from "@/server/requests";

/** يفرغ كل الجداول ثم يؤسسها. المشغّلات تمنع الحذف، فتُرفع لحظة التفريغ وتُعاد كما كانت */
export async function reset() {
  const { exec } = host().sql;
  const triggers = exec("SELECT name, sql FROM sqlite_master WHERE type = 'trigger'", []).rows as [string, string][];
  exec("PRAGMA foreign_keys = OFF", []);
  for (const [name] of triggers) exec(`DROP TRIGGER "${name}"`, []);
  for (const [t] of exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite%' AND name <> '_migrations'", []).rows) exec(`DELETE FROM "${t}"`, []);
  for (const [, sql] of triggers) exec(sql, []);
  exec("PRAGMA foreign_keys = ON", []);
  await seed();
  await db.currency.update({ where: { code: "USD" }, data: { rateToBase: 6, active: true } });
}

export async function world() {
  const admin = await db.user.findFirstOrThrow({ where: { role: "admin" } });
  const city = await db.city.findFirstOrThrow({ where: { name: "طرابلس" } });
  const [areaA, areaB] = await db.area.findMany({ where: { cityId: city.id }, take: 2, orderBy: { name: "asc" } });
  const office = async (name: string, areaId: string) => {
    const o = await db.office.create({ data: { name, contactName: `مسؤول ${name}`, phone: "218911111111", cityId: city.id, areas: { create: { areaId } } } });
    const u = await db.user.create({ data: { email: `${o.id}@t.local`, name, passwordHash: "x.x", role: "partner", officeId: o.id } });
    return { id: o.id, userId: u.id };
  };
  const [o1, o2] = [await office("مكتب الأول", areaA.id), await office("مكتب الثاني", areaB.id)];
  return { admin, city, areaA, areaB, o1, o2 };
}
export type World = Awaited<ReturnType<typeof world>>;

export const SECRET_ADDRESS = "شارع سري رقم 77";
export const SECRET_OWNER = "المالك السري 0919998877";

export const addProperty = (w: World, officeId: string | null, userId: string, o: Partial<PropertyInput> = {}) =>
  createProperty(
    { userId, officeId },
    { purpose: "sale", category: "residential", type: "apartment", cityId: w.city.id, areaId: w.areaA.id, price: "300000", currency: "LYD", size: 150, floor: 2, amenities: ["elevator"], exactAddressSecret: SECRET_ADDRESS, ownerContactSecret: SECRET_OWNER, ...o },
    [],
  );

export async function addRequest(w: World, o: Partial<RequestInput> = {}, searching = true) {
  const r = await createRequest(
    { purpose: "sale", category: "residential", type: "apartment", cityId: w.city.id, areaId: w.areaA.id, altTypes: [], altAreaIds: [], budgetMax: "320000", currency: "LYD", amenities: [], name: "زبون سري", phone: "0921234567", ...o },
    "web",
  );
  if (searching) await setStatus(w.admin.id, r.id, "searching");
  return r;
}
