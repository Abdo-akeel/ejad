import { safeEqual } from "@/server/crypto";
import { runSlaCheck } from "@/server/sla";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) return new Response(null, { status: 401 });
  return Response.json(await runSlaCheck());
}
export const POST = GET;
