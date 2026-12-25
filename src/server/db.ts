import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "@/generated/prisma/client";

const g = globalThis as unknown as { ejadDb?: PrismaClient };

function create() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL غير مضبوط");
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}
/** ينشأ عند أول استخدام حتى لا يحتاج البناء إلى قاعدة بيانات */
export const db: PrismaClient = new Proxy({} as PrismaClient, {
  get(_t, key) {
    const c = (g.ejadDb ??= create());
    const v = Reflect.get(c, key);
    return typeof v === "function" ? v.bind(c) : v;
  },
});

export type Tx = Prisma.TransactionClient;
export { Prisma };
export const D = Prisma.Decimal;
export type Dec = Prisma.Decimal;

/** خطأ متوقع تُعرض رسالته للمستخدم */
export class UserError extends Error {}
