import Link from "next/link";
import { askOfficeApproval, closeViewing, confirmViewing, notifyOfficeViewing, proposeViewing } from "@/app/actions/admin";
import { ActionForm } from "@/components/form";
import { Badge, Card, Empty, Field, Num, PageHead } from "@/components/ui";
import { requireRole } from "@/server/auth";
import { db } from "@/server/db";
import { waReady } from "@/server/whatsapp";
import { ago, fmtDateTime } from "@/lib/format";
import { VIEWING } from "@/lib/labels";

export default async function Viewings() {
  await requireRole("admin");
  const select = { id: true, status: true, scheduledAt: true, note: true, createdAt: true, requestId: true, propertyId: true, property: { select: { code: true, area: { select: { name: true } }, city: { select: { name: true } }, office: { select: { name: true } } } }, request: { select: { buyer: { select: { name: true, phone: true } } } } } as const;
  const [open, past, waApi] = await Promise.all([
    db.viewing.findMany({ where: { status: { in: ["requested", "awaiting_owner_approval", "confirmed"] } }, orderBy: [{ scheduledAt: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }], select }),
    db.viewing.findMany({ where: { status: { in: ["done", "cancelled"] } }, orderBy: { createdAt: "desc" }, take: 30, select }),
    waReady(),
  ]);
  return (
    <>
      <PageHead title="المعاينات" sub="المواعيد بتوقيت طرابلس." />
      {!open.length && <Empty title="لا معاينات مفتوحة">تظهر هنا حين يطلب عميل معاينة أحد العروض.</Empty>}
      <div className="grid gap-5 lg:grid-cols-2">
        {open.map((v) => (
          <Card
            key={v.id}
            title={
              <Link href={`/admin/requests/${v.requestId}`} className="link">
                {v.request.buyer.name}
              </Link>
            }
            action={<Badge tone={v.status === "confirmed" ? "olive" : "alert"}>{VIEWING[v.status]}</Badge>}
          >
            <p>
              <Link href={`/admin/properties/${v.propertyId}`} className="link">
                <Num>{v.property.code}</Num>
              </Link>
              ، {v.property.city.name}، {v.property.area.name}، {v.property.office?.name ?? "مخزون إيجاد"}
            </p>
            <p>
              <a href={`tel:+${v.request.buyer.phone}`} className="link">
                <Num>+{v.request.buyer.phone}</Num>
              </a>
              {v.scheduledAt ? <b className="block">{fmtDateTime(v.scheduledAt)}</b> : <span className="text-muted">، طُلبت {ago(v.createdAt)}</span>}
            </p>
            {v.note && <p className="text-sm text-muted">{v.note}</p>}
            {v.status === "awaiting_owner_approval" && (
              <div className="mt-3 grid gap-2 rounded-lg bg-warm p-3">
                <p className="text-sm">خذ موافقة {v.property.office ? "المكتب" : "المالك، ورقمه في صفحة العقار"} على الموعد، ثم أكّده للعميل.</p>
                {v.property.office && <ActionForm action={askOfficeApproval.bind(null, v.id)} submit="طلب موافقة المكتب بواتساب" pendingText="…" tone="btn-ghost" small whatsapp={!waApi} className="grid gap-2" />}
                <ActionForm action={confirmViewing.bind(null, v.id)} submit="وافق: أكّد الموعد وأبلغ العميل" pendingText="…" whatsapp={!waApi} className="grid gap-2" />
              </div>
            )}
            <ActionForm action={proposeViewing.bind(null, v.id)} submit={v.status === "requested" ? "حفظ الموعد وطلب الموافقة" : "تغيير الموعد وطلب الموافقة"} tone={v.status === "requested" ? "btn-primary" : "btn-ghost"} className="mt-3 grid gap-3">
              <Field label={v.status === "requested" ? "الموعد المقترح" : "موعد آخر"}>
                <input type="datetime-local" name="at" required className="field" />
              </Field>
              <Field label="ملاحظة داخلية">
                <input name="note" className="field" />
              </Field>
            </ActionForm>
            <div className="mt-3 flex flex-wrap items-start gap-2 border-t border-sand pt-3">
              {v.status === "confirmed" && v.property.office && <ActionForm action={notifyOfficeViewing.bind(null, v.id)} submit="إبلاغ المكتب" pendingText="…" tone="btn-ghost" small whatsapp={!waApi} className="grid gap-2" />}
              {v.status === "confirmed" && <ActionForm action={closeViewing.bind(null, v.id, "done")} submit="تمت المعاينة" pendingText="…" tone="btn-ghost" small className="grid gap-2" />}
              <ActionForm action={closeViewing.bind(null, v.id, "cancelled")} submit="إلغاء المعاينة" confirm="تأكيد الإلغاء" pendingText="…" tone="btn-ghost" small className="grid gap-2" />
            </div>
          </Card>
        ))}
      </div>
      {past.length > 0 && (
        <Card title="السابقة" className="mt-5">
          <ul className="divide-y divide-sand">
            {past.map((v) => (
              <li key={v.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  {v.request.buyer.name}، <Num>{v.property.code}</Num>
                </span>
                <span className="text-sm text-muted">
                  {VIEWING[v.status]}
                  {v.scheduledAt && `، ${fmtDateTime(v.scheduledAt)}`}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
