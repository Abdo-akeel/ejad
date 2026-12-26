import "server-only";
import { randomUUID } from "node:crypto";
import { Prisma, db } from "./db";
import { newTrackingCode, newTrackingToken, sha256 } from "./crypto";
import { feature, getMetaSecrets, rateOf } from "./settings";
import { graph } from "./whatsapp";
import { upsertBuyer } from "./requests";
import { notify } from "./audit";
import { PURPOSE, TYPE, TYPES_BY_CATEGORY } from "@/lib/labels";
import { normalizePhone, toLatinDigits } from "@/lib/format";
import type { PropertyType, Purpose } from "@/generated/prisma/enums";

export type MetaEventName = "PageView" | "Lead" | "Schedule";
type Ctx = { ip?: string; userAgent?: string; fbp?: string; fbc?: string; url?: string; phone?: string; externalId?: string };

/** يرسل الحدث من الخادم بالمعرّف نفسه الذي يستخدمه Pixel، فتحسبه Meta مرة واحدة */
export async function sendCapi(name: MetaEventName, eventId: string, c: Ctx) {
  if (!(await feature("metaPixel"))) return { status: "skipped" as const };
  const m = await getMetaSecrets();
  if (!m.pixelId || !m.capiToken) return { status: "skipped" as const };
  try {
    await db.metaEvent.create({ data: { name, eventId, status: "sending" } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { status: "duplicate" as const };
    throw e;
  }
  const finish = (status: "sent" | "failed", error?: string) => db.metaEvent.update({ where: { name_eventId: { name, eventId } }, data: { status, error: error?.slice(0, 500) } });
  try {
    const user_data = {
      client_ip_address: c.ip,
      client_user_agent: c.userAgent,
      fbp: c.fbp,
      fbc: c.fbc,
      ph: c.phone ? [sha256(c.phone)] : undefined,
      external_id: c.externalId ? [sha256(c.externalId)] : undefined,
    };
    const res = await fetch(graph(`${m.pixelId}/events`), {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${m.capiToken}` },
      body: JSON.stringify({
        data: [{ event_name: name, event_time: Math.floor(Date.now() / 1000), event_id: eventId, action_source: "website", event_source_url: c.url, user_data }],
        ...(m.testEventCode && { test_event_code: m.testEventCode }),
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error((await res.json().catch(() => null))?.error?.message ?? `HTTP ${res.status}`);
    await finish("sent");
    return { status: "sent" as const };
  } catch (e) {
    await finish("failed", e instanceof Error ? e.message : String(e));
    return { status: "failed" as const };
  }
}
export const newEventId = () => randomUUID();

export type LeadFields = { name: string; values: string[] }[];
const pick = (f: LeadFields, ...names: string[]) => f.find((x) => names.some((n) => x.name.toLowerCase().replace(/\s+/g, "_").includes(n)))?.values?.[0]?.trim();
/** الاسم الأطول أولاً، وإلا قُرئت «شقة مكتبية» على أنها «شقة» */
const byLabel = <K extends string>(labels: Record<K, string>, v?: string) =>
  v ? ((Object.keys(labels) as K[]).sort((a, b) => labels[b].length - labels[a].length).find((k) => k === v.toLowerCase() || v.includes(labels[k])) ?? null) : null;

/** يحوّل نموذج Lead Ads إلى طلب. الناقص يبقى فارغاً ويكمله المدير بعد الاتصال */
export async function importLead(leadId: string, fields: LeadFields) {
  if (await db.buyerRequest.findUnique({ where: { metaLeadId: leadId } })) return { status: "duplicate" as const };
  const rawPhone = pick(fields, "phone", "هاتف") ?? "";
  const phone = normalizePhone(rawPhone);
  if (!phone) {
    await notify({ type: "meta", title: "عميل من إعلان Meta برقم غير صالح", body: `الرقم كما وصل: ${rawPhone.slice(0, 40) || "فارغ"}. راجعه في مدير الإعلانات.`, href: "/admin/integrations", urgent: true, dedupeKey: `lead:${leadId}` });
    return { status: "invalid_phone" as const };
  }
  const cityName = pick(fields, "city", "مدينة");
  const city = cityName ? await db.city.findFirst({ where: { name: cityName, active: true } }) : null;
  const areaName = pick(fields, "area", "منطقة");
  const area = city && areaName ? await db.area.findFirst({ where: { cityId: city.id, name: areaName } }) : null;
  const budget = Number(toLatinDigits(pick(fields, "budget", "ميزانية") ?? "").replace(/[^\d.]/g, ""));
  const purpose: Purpose = byLabel<Purpose>(PURPOSE, pick(fields, "purpose", "غرض")) ?? "sale";
  const type = byLabel<PropertyType>(TYPE, pick(fields, "type", "نوع")?.replace("حوش", TYPE.house)); // نماذج الإعلانات القديمة تكتب «حوش»
  const known = /name|اسم|phone|هاتف|city|مدينة|area|منطقة|budget|ميزانية|purpose|غرض|type|نوع/i;
  const extra = fields.filter((f) => !known.test(f.name)).map((f) => `${f.name}: ${f.values.join("، ")}`);
  if (cityName && !city) extra.push(`المدينة: ${cityName}`);
  if (areaName && !area) extra.push(`المنطقة: ${areaName}`);
  const category = (["residential", "commercial", "investment"] as const).find((c) => type && (TYPES_BY_CATEGORY[c] as readonly string[]).includes(type)) ?? "residential";
  try {
    const r = await db.$transaction(async (tx) => {
      const buyer = await upsertBuyer(tx, pick(fields, "full_name", "name", "اسم") || "عميل من Meta", phone);
      const r = await tx.buyerRequest.create({
        data: {
          buyerId: buyer.id, trackingCode: newTrackingCode(), trackingToken: newTrackingToken(), source: "meta_lead_ads", metaLeadId: leadId, purpose, category, type,
          cityId: city?.id, areaId: area?.id, budgetMax: Number.isFinite(budget) && budget > 0 && budget < 1e12 ? budget : null, fxRateSnapshot: await rateOf("LYD", tx), notes: extra.join("\n") || null,
        },
      });
      await notify({ type: "request", title: "عميل جديد من إعلان Meta", body: `الطلب ${r.trackingCode}. أكمل بياناته عند الاتصال.`, href: `/admin/requests/${r.id}` }, tx);
      return r;
    });
    return { status: "created" as const, id: r.id };
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { status: "duplicate" as const };
    throw e;
  }
}

export async function fetchLead(leadId: string) {
  const { pageToken } = await getMetaSecrets();
  if (!pageToken) throw new Error("رمز صفحة فيسبوك غير مضبوط");
  const res = await fetch(graph(`${encodeURIComponent(leadId)}?fields=field_data`), { headers: { Authorization: `Bearer ${pageToken}` }, signal: AbortSignal.timeout(15000) });
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error?.message ?? `HTTP ${res.status}`);
  return body.field_data as LeadFields;
}
