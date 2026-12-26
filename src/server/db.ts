import "server-only";
import { Prisma, PrismaClient } from "@/generated/prisma/client";
import { host } from "./runtime";
import { adapterFactory } from "./runtime/sqlite";

const g = globalThis as unknown as { ejadDb?: PrismaClient };
/** ينشأ عند أول استخدام حتى لا يحتاج البناء إلى قاعدة بيانات */
export const db: PrismaClient = new Proxy({} as PrismaClient, {
  get(_t, key) {
    const c = (g.ejadDb ??= new PrismaClient({ adapter: adapterFactory(host().sql) }));
    const v = Reflect.get(c, key);
    return typeof v === "function" ? v.bind(c) : v;
  },
});

export type Tx = Prisma.TransactionClient;
export { Prisma };
export const D = Prisma.Decimal;
export type Dec = Prisma.Decimal;
export { UserError } from "./error";

/** ترقيم متتابع بلا فجوات. داخل المعاملة فقط، فيرجع الرقم إن أُلغيت */
export async function nextNumber(tx: Tx, prefix: string) {
  return (await tx.codeSequence.upsert({ where: { prefix }, create: { prefix, last: 1 }, update: { last: { increment: 1 } } })).last;
}
/** حد Cloudflare لنص البحث في LIKE ‏50 بايت مع علامتي %، والحرف العربي بايتان */
export function searchText(s: string) {
  let out = "";
  for (const c of s) {
    if (Buffer.byteLength(out + c) > 48) break;
    out += c;
  }
  return out;
}
