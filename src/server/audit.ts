import "server-only";
import { db, type Prisma, type Tx } from "./db";

export const audit = (userId: string | null, action: string, entity: string, entityId?: string, data?: Prisma.InputJsonValue, tx: Tx = db) =>
  tx.auditLog.create({ data: { userId, action, entity, entityId, data } });

export async function notify(n: { type: string; title: string; body: string; href: string; urgent?: boolean; dedupeKey?: string }, tx: Tx = db) {
  // skipDuplicates: التنبيه نفسه لا يتكرر مع كل فحص
  return (await tx.notification.createMany({ data: [n], skipDuplicates: true })).count;
}
