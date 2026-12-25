import { after } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { clientIp, rateLimit } from "@/server/auth";
import { UserError } from "@/server/db";
import { sendCapi } from "@/server/meta";

/** PageView فقط. حدثا Lead وSchedule يصدران من الخادم بعد فعل حقيقي، فلا يزوّرهما أحد من المتصفح */
const schema = z.object({ name: z.literal("PageView"), eventId: z.uuid(), path: z.string().max(200).regex(/^\/[\w/-]*$/) });

export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  const ip = await clientIp();
  try {
    await rateLimit(`event:${ip}`, 60, 1);
  } catch (e) {
    if (e instanceof UserError) return new Response(null, { status: 429 });
    throw e;
  }
  const c = await cookies();
  const { eventId, path } = parsed.data;
  const ctx = { ip, userAgent: req.headers.get("user-agent") ?? undefined, fbp: c.get("_fbp")?.value, fbc: c.get("_fbc")?.value, url: `${process.env.APP_URL ?? ""}${path}` };
  after(() => sendCapi("PageView", eventId, ctx));
  return new Response(null, { status: 204 });
}
