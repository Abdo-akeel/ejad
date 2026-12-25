import "server-only";
import { db, D, UserError, type Tx } from "./db";
import { decrypt, encrypt } from "./crypto";

export const DEFAULTS = {
  sla: { firstContactHours: 4, firstOfferHours: 48, followUpDays: 3, confirmDays: 14, dayStart: 9, dayEnd: 18, daysOff: [5] },
  matching: { price: 35, area: 30, size: 15, amenities: 12, floor: 8, budgetOver: 10, sizeTolerance: 20 },
  brand: { whatsapp: "" },
  meta: { pixelId: "", capiToken: "", pageToken: "", testEventCode: "" },
};
type Settings = typeof DEFAULTS;

export async function getSetting<K extends keyof Settings>(key: K, tx: Tx = db): Promise<Settings[K]> {
  const row = await tx.setting.findUnique({ where: { key } });
  return { ...DEFAULTS[key], ...((row?.value as object) ?? {}) };
}
export async function setSetting<K extends keyof Settings>(key: K, patch: Partial<Settings[K]>) {
  const value = { ...(await getSetting(key)), ...patch };
  await db.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
}
/** أسرار Meta تُحفظ مشفّرة وتُفك هنا فقط */
export async function getMetaSecrets() {
  const m = await getSetting("meta");
  return { pixelId: m.pixelId, testEventCode: m.testEventCode, capiToken: m.capiToken && decrypt(m.capiToken), pageToken: m.pageToken && decrypt(m.pageToken) };
}
export const encryptSetting = (v: string) => encrypt(v.trim());

/** سعر الصرف الحالي إلى الدينار */
export async function rateOf(code: string, tx: Tx = db) {
  const c = await tx.currency.findUnique({ where: { code } });
  if (!c || !c.active) throw new UserError("أدخل سعر صرف هذه العملة من الإعدادات أولاً.");
  return c.isBase ? new D(1) : c.rateToBase;
}
export async function rateMap(tx: Tx = db) {
  return Object.fromEntries((await tx.currency.findMany({ where: { active: true } })).map((c) => [c.code, c.isBase ? 1 : Number(c.rateToBase)])) as Record<string, number>;
}
