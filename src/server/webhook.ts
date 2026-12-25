import "server-only";
import { safeEqual, verifyMetaSignature } from "./crypto";

/** تحقق الاشتراك الذي تجريه Meta مرة واحدة عند ربط الرابط */
export function handshake(req: Request) {
  const q = new URL(req.url).searchParams;
  const token = process.env.META_VERIFY_TOKEN;
  if (!token || q.get("hub.mode") !== "subscribe" || !safeEqual(q.get("hub.verify_token") ?? "", token)) return new Response(null, { status: 403 });
  return new Response(q.get("hub.challenge") ?? "", { headers: { "Content-Type": "text/plain" } });
}
/** يعيد جسم الطلب بعد التحقق من توقيعه على النص الخام، أو null */
export async function signedBody<T>(req: Request): Promise<T | null> {
  const raw = await req.text();
  if (!verifyMetaSignature(raw, req.headers.get("x-hub-signature-256"), process.env.META_APP_SECRET)) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}
