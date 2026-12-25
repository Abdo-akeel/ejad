import { imageKey } from "@/server/access";
import { get } from "@/server/storage";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const key = await imageKey((await params).id, new URL(req.url).searchParams.has("original"));
  const file = key && (await get(key).catch(() => null));
  // 404 في الحالتين: لا نكشف وجود صورة لمن لا يملك رؤيتها
  if (!file) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(file), { headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=3600", Vary: "Cookie" } });
}
