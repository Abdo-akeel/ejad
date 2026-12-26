import { openTrackingToken } from "@/server/auth";
import { UserError } from "@/server/db";

/** الرابط الخاص: يفتح جلسة العميل ثم ينقله إلى /track، فلا يبقى الرمز في شريط العنوان */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  let to = "/track";
  try {
    await openTrackingToken((await params).token);
  } catch (e) {
    if (!(e instanceof UserError)) throw e;
    to = "/track?link=invalid";
  }
  return new Response(null, { status: 303, headers: { Location: to, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" } });
}
