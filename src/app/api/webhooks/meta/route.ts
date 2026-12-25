import { notify } from "@/server/audit";
import { fetchLead, importLead } from "@/server/meta";
import { handshake, signedBody } from "@/server/webhook";

type Body = { object?: string; entry?: { changes?: { field?: string; value?: { leadgen_id?: string } }[] }[] };

export const GET = handshake;
export async function POST(req: Request) {
  const body = await signedBody<Body>(req);
  if (!body) return new Response(null, { status: 401 });
  const ids = (body.entry ?? []).flatMap((e) => e.changes ?? []).filter((c) => c.field === "leadgen").map((c) => String(c.value?.leadgen_id ?? "")).filter((id) => /^\d+$/.test(id));
  let failed = false;
  for (const id of ids) {
    try {
      await importLead(id, await fetchLead(id));
    } catch (e) {
      failed = true;
      console.error("lead", id, e);
      await notify({ type: "meta", title: "تعذر جلب عميل من إعلان Meta", body: `المعرّف ${id}. ستعيد Meta المحاولة تلقائياً، وتأكد من رمز الصفحة في التكاملات.`, href: "/admin/integrations", urgent: true, dedupeKey: `lead-fail:${id}` });
    }
  }
  // 500 تجعل Meta تعيد الإرسال، والاستيراد لا يتكرر للعميل نفسه
  return new Response(null, { status: failed ? 500 : 200 });
}
