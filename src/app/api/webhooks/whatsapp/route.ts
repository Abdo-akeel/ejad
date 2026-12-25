import { applyStatus } from "@/server/whatsapp";
import { handshake, signedBody } from "@/server/webhook";

type Status = { id?: string; status?: string; errors?: { title?: string }[] };
type Body = { entry?: { changes?: { value?: { statuses?: Status[] } }[] }[] };

export const GET = handshake;
export async function POST(req: Request) {
  const body = await signedBody<Body>(req);
  if (!body) return new Response(null, { status: 401 });
  for (const s of (body.entry ?? []).flatMap((e) => e.changes ?? []).flatMap((c) => c.value?.statuses ?? [])) {
    if (s.id && s.status) await applyStatus(String(s.id), String(s.status), s.errors?.[0]?.title?.slice(0, 500));
  }
  return new Response(null, { status: 200 });
}
