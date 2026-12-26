import { saveMeta } from "@/app/actions/admin";
import Link from "next/link";
import { ActionForm } from "@/components/form";
import { Badge, Card, Empty, Field, Num, PageHead, Scroll } from "@/components/ui";
import { requireRole } from "@/server/auth";
import { db } from "@/server/db";
import { getSetting } from "@/server/settings";
import { waConfigured } from "@/server/whatsapp";
import { fmtDateTime } from "@/lib/format";
import { WA_STATUS } from "@/lib/labels";

const EVENT = { sending: "قيد الإرسال", sent: "أُرسل", failed: "فشل" } as Record<string, string>;
export default async function Integrations() {
  await requireRole("admin");
  const [meta, features, messages, events] = await Promise.all([
    getSetting("meta"),
    getSetting("features"),
    db.whatsappMessage.findMany({ orderBy: { createdAt: "desc" }, take: 20 }),
    db.metaEvent.findMany({ orderBy: { createdAt: "desc" }, take: 20 }),
  ]);
  if (!features.whatsappApi && !features.metaPixel)
    return (
      <>
        <PageHead title="التكاملات" />
        <Empty title="التكاملات موقوفة في الإطلاق الأول">
          فعّلها من{" "}
          <Link href="/admin/settings#features" className="link">
            الميزات في الإعدادات
          </Link>
          .
        </Empty>
      </>
    );
  const ready = features.whatsappApi && waConfigured();
  const site = process.env.APP_URL ?? "";
  const on = (ok: boolean) => <Badge tone={ok ? "olive" : "plain"}>{ok ? "مفعّل" : "غير مفعّل"}</Badge>;
  return (
    <>
      <PageHead title="التكاملات" />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        {features.whatsappApi && (
        <Card title="WhatsApp Business API" action={on(ready)}>
          <p>{ready ? "الرسائل تُرسل آلياً بالقوالب المعتمدة. عند أي فشل يظهر زر الإرسال اليدوي." : "الرسائل تُجهّز بنصها ويُرسلها المدير بزر واتساب. للإرسال الآلي اضبط WHATSAPP_TOKEN وWHATSAPP_PHONE_NUMBER_ID على الخادم."}</p>
          <Hook url={`${site}/api/webhooks/whatsapp`} field="messages" />
        </Card>
        )}
        {features.metaPixel && (
        <Card title="Meta Pixel وCAPI وLead Ads" action={on(!!(meta.pixelId && meta.capiToken))} className="lg:col-span-2">
          <ActionForm action={saveMeta} className="grid gap-4 sm:grid-cols-2" reset={false}>
            <Field label="Pixel ID">
              <input name="pixelId" inputMode="numeric" dir="ltr" defaultValue={meta.pixelId} className="field" />
            </Field>
            <Field label="Test Event Code" hint="للتجربة فقط. أفرغه في التشغيل الفعلي.">
              <input name="testEventCode" dir="ltr" defaultValue={meta.testEventCode} className="field" />
            </Field>
            <Field label="CAPI Access Token" hint={meta.capiToken ? "محفوظ ومشفّر. اتركه فارغاً للإبقاء عليه." : "غير محفوظ."}>
              <input name="capiToken" type="password" autoComplete="off" dir="ltr" className="field" />
            </Field>
            <Field label="Page Access Token (Lead Ads)" hint={meta.pageToken ? "محفوظ ومشفّر. اتركه فارغاً للإبقاء عليه." : "غير محفوظ."}>
              <input name="pageToken" type="password" autoComplete="off" dir="ltr" className="field" />
            </Field>
          </ActionForm>
          <Hook url={`${site}/api/webhooks/meta`} field="leadgen" />
        </Card>
        )}
        <Card title="آخر رسائل واتساب">
          {!messages.length && <p className="text-muted">لا رسائل بعد.</p>}
          <ul className="grid gap-2 text-sm">
            {messages.map((m) => (
              <li key={m.id}>
                <Badge tone={m.status === "failed" ? "alert" : "sand"}>{WA_STATUS[m.status]}</Badge> <Num>+{m.phone}</Num> <span className="text-muted">{fmtDateTime(m.createdAt)}</span>
                {m.error && <span className="block text-alert">{m.error}</span>}
              </li>
            ))}
          </ul>
        </Card>
        {features.metaPixel && (
        <Card title="آخر أحداث Meta">
          {!events.length ? (
            <p className="text-muted">لا أحداث بعد.</p>
          ) : (
            <Scroll>
              <table className="table">
                <thead>
                  <tr>
                    <th>الحدث</th>
                    <th>الحالة</th>
                    <th>الوقت</th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((e) => (
                    <tr key={e.id}>
                      <td>
                        <Num>{e.name}</Num>
                      </td>
                      <td>
                        {EVENT[e.status] ?? e.status}
                        {e.error && <span className="block text-alert">{e.error}</span>}
                      </td>
                      <td className="whitespace-nowrap">{fmtDateTime(e.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Scroll>
          )}
        </Card>
        )}
      </div>
    </>
  );
}
function Hook({ url, field }: { url: string; field: string }) {
  return (
    <p className="mt-4 border-t border-sand pt-3 text-sm text-muted">
      رابط Webhook (الحقل <Num>{field}</Num>):
      <bdi dir="ltr" className="block break-all text-ink select-all">
        {url}
      </bdi>
    </p>
  );
}
