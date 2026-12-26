import "server-only";
import { db } from "./db";
import { feature } from "./settings";
import { get } from "./storage";
import { waLink } from "@/lib/format";

export const graph = (p: string) => `https://graph.facebook.com/${process.env.META_GRAPH_VERSION || "v26.0"}/${p}`;
export const waConfigured = () => !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
/** الإرسال الآلي يحتاج المفاتيح وتفعيل الميزة معاً. بدونهما يعمل زر wa.me */
export const waReady = async () => waConfigured() && (await feature("whatsappApi"));
const site = () => process.env.APP_URL || "http://localhost:3000";

/** القوالب المطلوب اعتمادها في WhatsApp Manager بالاسم واللغة ar وعدد المتغيرات نفسه (انظر README) */
export const TEMPLATES = {
  ejad_request_received: (name: string, code: string, token: string) => `أهلاً ${name}، استلمنا طلبك في إيجاد للوساطة العقارية. رمز المتابعة: ${code}. تابع العروض من رابطك الخاص: ${site()}/t/${token}`,
  ejad_offers_ready: (name: string, count: string, code: string, token: string) => `أهلاً ${name}، جهزنا لك ${count} من العروض المطابقة لطلبك ${code}. التفاصيل والرد من رابطك الخاص: ${site()}/t/${token}`,
  ejad_viewing_confirmed: (name: string, property: string, when: string) => `أهلاً ${name}، تأكد موعد معاينة العقار ${property}: ${when}. إيجاد للوساطة العقارية.`,
  ejad_office_approval: (office: string, property: string, when: string) => `السادة ${office}، لدينا عميل يرغب في معاينة العقار ${property} يوم ${when}. هل يوافق المالك على الموعد؟ إيجاد للوساطة العقارية.`,
  ejad_office_viewing: (office: string, property: string, when: string) => `السادة ${office}، لديكم موعد معاينة مؤكد للعقار ${property}: ${when}. إيجاد للوساطة العقارية.`,
} as const;
type T = keyof typeof TEMPLATES;

async function call(path: string, init: RequestInit) {
  const res = await fetch(graph(path), { ...init, headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, ...init.headers }, signal: AbortSignal.timeout(20000) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error?.message ?? `HTTP ${res.status}`);
  return body;
}

/**
 * يرسل قالباً معتمداً ويسجله. عند غياب الإعدادات أو الفشل يعيد رابط wa.me بالنص نفسه،
 * فلا تتوقف المتابعة على توفر الـ API.
 */
export async function sendTemplate<K extends T>(template: K, phone: string, args: Parameters<(typeof TEMPLATES)[K]>, o: { requestId?: string; pdfPath?: string | null } = {}) {
  const body = (TEMPLATES[template] as (...a: string[]) => string)(...args);
  const link = waLink(phone, body);
  const api = await waReady();
  // التسجيل يسبق فتح الرابط، فلا تخرج رسالة بلا أثر في السجل
  const log = await db.whatsappMessage.create({ data: { phone, template, body, requestId: o.requestId, status: api ? "queued" : "fallback" } });
  if (!api) return { sent: false as const, link, error: null };
  try {
    const components: object[] = [{ type: "body", parameters: args.map((text) => ({ type: "text", text })) }];
    if (o.pdfPath) {
      const form = new FormData();
      form.set("messaging_product", "whatsapp");
      form.set("file", new Blob([new Uint8Array(await get(o.pdfPath))], { type: "application/pdf" }), "ejad-offers.pdf");
      const media = await call(`${process.env.WHATSAPP_PHONE_NUMBER_ID}/media`, { method: "POST", body: form });
      components.unshift({ type: "header", parameters: [{ type: "document", document: { id: media.id, filename: "عروض إيجاد.pdf" } }] });
    }
    const r = await call(`${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: phone, type: "template", template: { name: template, language: { code: "ar" }, components } }),
    });
    await db.whatsappMessage.update({ where: { id: log.id }, data: { status: "sent", waMessageId: r.messages?.[0]?.id } });
    return { sent: true as const, link, error: null };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await db.whatsappMessage.update({ where: { id: log.id }, data: { status: "failed", error: error.slice(0, 500) } });
    return { sent: false as const, link, error };
  }
}

const RANK = { queued: 0, sent: 1, delivered: 2, read: 3 } as const;
/** تحديثات الحالة من Meta. قد تصل بلا ترتيب، فلا نرجع من «قُرئت» إلى «وصلت» */
export async function applyStatus(waMessageId: string, status: string, error?: string) {
  const m = await db.whatsappMessage.findUnique({ where: { waMessageId } });
  if (!m) return;
  if (status === "failed") await db.whatsappMessage.update({ where: { id: m.id }, data: { status: "failed", error } });
  else if (status in RANK && RANK[status as keyof typeof RANK] > (RANK[m.status as keyof typeof RANK] ?? -1)) await db.whatsappMessage.update({ where: { id: m.id }, data: { status: status as keyof typeof RANK } });
}
