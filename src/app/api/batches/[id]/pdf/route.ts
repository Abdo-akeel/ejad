import { batchPdf } from "@/server/access";
import { get } from "@/server/storage";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const b = await batchPdf((await params).id);
  const file = b && (await get(b.key).catch(() => null));
  if (!b || !file) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(file), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="ejad-${b.code}.pdf"`, "Cache-Control": "private, no-store" } });
}
