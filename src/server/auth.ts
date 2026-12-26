import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { db, UserError } from "./db";
import { hashPassword, isTrackingToken, newToken, sha256, verifyPassword } from "./crypto";
import { feature } from "./settings";
import { toLatinDigits } from "@/lib/format";
import type { Role } from "@/generated/prisma/enums";

const COOKIE = { staff: "ejad_session", client: "ejad_track" } as const;
const STAFF_HOURS = 12;
const CLIENT_DAYS = 30;

export type AdminSession = { role: "admin"; userId: string; name: string };
export type PartnerSession = { role: "partner"; userId: string; name: string; officeId: string };
export type ClientSession = { role: "client"; requestId: string };
type SessionOf<R extends Role> = R extends "admin" ? AdminSession : R extends "partner" ? PartnerSession : ClientSession;

/** يحوّل رمز الجلسة إلى هوية موثوقة من قاعدة البيانات. لا يُعتمد على أي دور يأتي من المتصفح */
export async function resolveSession(token: string | undefined): Promise<AdminSession | PartnerSession | ClientSession | null> {
  if (!token) return null;
  const s = await db.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: { select: { id: true, name: true, role: true, active: true, officeId: true, office: { select: { active: true } } } } },
  });
  if (!s || s.expiresAt < new Date()) return null;
  if (s.role === "client") return s.requestId ? { role: "client", requestId: s.requestId } : null;
  const u = s.user;
  if (!u?.active || u.role !== s.role) return null;
  if (u.role === "admin") return { role: "admin", userId: u.id, name: u.name };
  // بوابة المكاتب معطلة: الجلسة نفسها لا تُقبل، فتُغلق كل صفحة وصورة وإجراء معها
  if (u.role === "partner" && u.officeId && u.office?.active && (await feature("partnerPortal"))) return { role: "partner", userId: u.id, name: u.name, officeId: u.officeId };
  return null;
}

export const getStaff = cache(async () => {
  const s = await resolveSession((await cookies()).get(COOKIE.staff)?.value);
  return s && s.role !== "client" ? s : null;
});
export const getClient = cache(async () => {
  const s = await resolveSession((await cookies()).get(COOKIE.client)?.value);
  return s?.role === "client" ? s : null;
});

export async function getRole<R extends Role>(role: R): Promise<SessionOf<R> | null> {
  const s = role === "client" ? await getClient() : await getStaff();
  return s?.role === role ? (s as SessionOf<R>) : null;
}
/** للصفحات وServer Actions: يحوّل غير المخوّل إلى صفحة الدخول المناسبة */
export async function requireRole<R extends Role>(role: R): Promise<SessionOf<R>> {
  const s = await getRole(role);
  if (!s) redirect(role === "client" ? "/track" : "/login");
  return s;
}

async function open(kind: keyof typeof COOKIE, data: { role: Role; userId?: string; requestId?: string }) {
  const token = newToken();
  const expiresAt = new Date(Date.now() + (kind === "staff" ? STAFF_HOURS * 3600e3 : CLIENT_DAYS * 86400e3));
  await db.session.create({ data: { ...data, tokenHash: sha256(token), expiresAt } });
  (await cookies()).set(COOKIE[kind], token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.APP_URL?.startsWith("https://") ?? false,
    path: "/",
    expires: expiresAt,
  });
}

export async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "local";
}
/** عدّاد محاولات في قاعدة البيانات، يعمل مع أكثر من خادم */
export async function rateLimit(key: string, max: number, minutes: number) {
  const now = new Date();
  const rows = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO rate_limits(key, count, reset_at) VALUES (${key}, 1, ${new Date(now.getTime() + minutes * 60e3)})
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN rate_limits.reset_at < ${now} THEN 1 ELSE rate_limits.count + 1 END,
      reset_at = CASE WHEN rate_limits.reset_at < ${now} THEN EXCLUDED.reset_at ELSE rate_limits.reset_at END
    RETURNING count`;
  if (rows[0].count > max) throw new UserError("محاولات كثيرة. انتظر قليلاً ثم حاول مرة أخرى.");
}

const DUMMY = hashPassword("ejad-timing-pad");
export async function login(email: string, password: string) {
  const mail = email.trim().toLowerCase();
  await rateLimit(`login:${await clientIp()}`, 30, 15);
  const u = await db.user.findUnique({ where: { email: mail } });
  const ok = await verifyPassword(password, u?.passwordHash ?? (await DUMMY));
  if (u?.lockedUntil && u.lockedUntil > new Date()) throw new UserError("الحساب موقوف مؤقتاً بسبب محاولات خاطئة. حاول بعد 15 دقيقة.");
  if (!u || !ok || !u.active) {
    if (u) {
      const r = await db.user.update({ where: { id: u.id }, data: { failedAttempts: { increment: 1 } } });
      if (r.failedAttempts >= 5) await db.user.update({ where: { id: u.id }, data: { failedAttempts: 0, lockedUntil: new Date(Date.now() + 15 * 60e3) } });
    }
    throw new UserError("البريد أو كلمة المرور غير صحيحة.");
  }
  if (u.role === "partner" && !(await feature("partnerPortal"))) throw new UserError("بوابة المكاتب غير متاحة حالياً. تواصل مع إيجاد لإضافة عقاراتك.");
  await db.user.update({ where: { id: u.id }, data: { failedAttempts: 0, lockedUntil: null } });
  await open("staff", { role: u.role, userId: u.id });
  return u.role;
}

export async function openTracking(code: string, last4: string) {
  const c = code.trim().toUpperCase();
  const ip = await clientIp();
  await rateLimit(`track:${ip}`, 20, 15);
  await rateLimit(`track-code:${c.slice(0, 20)}`, 10, 15);
  const r = await db.buyerRequest.findUnique({ where: { trackingCode: c }, select: { id: true, buyer: { select: { phone: true } } } });
  if (!r || r.buyer.phone.slice(-4) !== toLatinDigits(last4).trim()) throw new UserError("رمز التتبع أو أرقام الهاتف غير صحيحة.");
  await open("client", { role: "client", requestId: r.id });
}
/** الرابط الخاص الذي يصل العميل. الحد يُحسب قبل البحث، فلا يصلح لتجربة الرموز */
export async function openTrackingToken(token: string) {
  await rateLimit(`track-token:${await clientIp()}`, 30, 15);
  const r = isTrackingToken(token) ? await db.buyerRequest.findUnique({ where: { trackingToken: token }, select: { id: true } }) : null;
  if (!r) throw new UserError("رابط المتابعة غير صحيح.");
  await open("client", { role: "client", requestId: r.id });
}
export const openClientSession = (requestId: string) => open("client", { role: "client", requestId });

export async function logout(kind: keyof typeof COOKIE) {
  const jar = await cookies();
  const t = jar.get(COOKIE[kind])?.value;
  if (t) await db.session.deleteMany({ where: { tokenHash: sha256(t) } });
  jar.delete(COOKIE[kind]);
}
