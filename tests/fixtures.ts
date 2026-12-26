import { execSync } from "node:child_process";
import { db } from "@/server/db";
import { createProperty, type PropertyInput } from "@/server/properties";
import { createRequest, setStatus, type RequestInput } from "@/server/requests";

export async function reset() {
  const t = await db.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await db.$executeRawUnsafe(`TRUNCATE ${t.map((x) => `"${x.tablename}"`).join(",")} RESTART IDENTITY CASCADE`);
  execSync("npm run -s db:seed", { env: { ...process.env }, stdio: "pipe" });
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
