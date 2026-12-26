import { safeEqual } from "@/server/crypto";
import { seed } from "@/server/seed";

/** بيانات التأسيس. يستدعيها cloudflare/worker.ts مرة واحدة عند أول تشغيل */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) return new Response(null, { status: 401 });
  await seed();
  return new Response(null, { status: 204 });
}
