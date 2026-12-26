import Link from "next/link";
import { checkSlaNow } from "@/app/actions/admin";
import { ActionForm } from "@/components/form";
import { Badge, Card, Num, PageHead } from "@/components/ui";
import { requireRole } from "@/server/auth";
import { db } from "@/server/db";
import { overdue } from "@/server/sla";
import { ago, fmtDateTime } from "@/lib/format";
import { PURPOSE, RESPONSE, TYPE, VIEWING, wantedLabel } from "@/lib/labels";

export default async function AdminHome() {
  const s = await requireRole("admin");
  const now = new Date();
  const [late, open, fresh, review, viewings, replies] = await Promise.all([
    overdue(now),
    db.buyerRequest.count({ where: { status: { notIn: ["won", "lost"] } } }),
    db.buyerRequest.findMany({ where: { status: "new" }, orderBy: { createdAt: "asc" }, take: 6, select: { id: true, trackingCode: true, purpose: true, type: true, altTypes: true, category: true, createdAt: true, buyer: { select: { name: true } }, city: { select: { name: true } } } }),
    db.property.findMany({ where: { reviewedAt: null, status: "internal_matching" }, orderBy: { createdAt: "asc" }, take: 6, select: { id: true, code: true, type: true, createdAt: true, office: { select: { name: true } } } }),
    db.viewing.findMany({ where: { OR: [{ status: { in: ["requested", "awaiting_owner_approval"] } }, { status: "confirmed", scheduledAt: { gte: new Date(now.getTime() - 6 * 3600e3) } }] }, orderBy: [{ scheduledAt: { sort: "asc", nulls: "first" } }], take: 6, select: { id: true, status: true, scheduledAt: true, property: { select: { code: true } }, request: { select: { buyer: { select: { name: true } } } } } }),
    db.dispatchItem.findMany({ where: { respondedAt: { not: null } }, orderBy: { respondedAt: "desc" }, take: 6, select: { id: true, response: true, respondedAt: true, requestId: true, property: { select: { code: true } }, request: { select: { buyer: { select: { name: true } } } } } }),
  ]);
  return (
    <>
      <PageHead title={`أهلاً ${s.name}`} sub={<><Num>{open}</Num> طلب مفتوح الآن.</>}>
        <Link href="/admin/requests/new" className="btn btn-primary">
          طلب جديد
        </Link>
        <Link href="/admin/properties/new" className="btn btn-ghost">
          عقار جديد
        </Link>
      </PageHead>

      <section className={`mb-5 rounded-(--radius-card) p-5 ${late.length ? "bg-alert-soft" : "bg-olive-soft"}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className={`text-lg ${late.length ? "text-alert" : "text-olive-deep"}`}>
            {late.length ? (
              <>
                متأخر عن المهلة: <Num>{late.length}</Num>
              </>
            ) : (
              "لا شيء متأخر عن المهلة"
            )}
          </h2>
          <ActionForm action={checkSlaNow} submit="فحص الآن" pendingText="جارٍ الفحص…" tone="btn-ghost" small className="grid gap-2" />
        </div>
        {late.length > 0 && (
          <ul className="mt-2 grid gap-1">
            {late.slice(0, 8).map((l) => (
              <li key={l.key}>
                <Link href={`/admin/requests/${l.id}`} className="link">
                  {l.name}
                </Link>
                : {l.text} ({ago(l.since)})
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="طلبات تنتظر أول اتصال" href="/admin/requests?status=new" empty="لا طلبات جديدة.">
          {fresh.map((r) => (
            <Row key={r.id} href={`/admin/requests/${r.id}`} main={r.buyer.name} sub={[`${PURPOSE[r.purpose]} ${r.type ? wantedLabel(r) : "غير محدد النوع"}`, r.city?.name].filter(Boolean).join("، ")} end={ago(r.createdAt)} />
          ))}
        </Panel>
        <Panel title="عقارات تنتظر المراجعة" href="/admin/properties?review=1" empty="لا عقارات تنتظر المراجعة.">
          {review.map((p) => (
            <Row key={p.id} href={`/admin/properties/${p.id}`} main={<Num>{p.code}</Num>} sub={`${TYPE[p.type]}، ${p.office?.name ?? "مخزون إيجاد"}`} end={ago(p.createdAt)} />
          ))}
        </Panel>
        <Panel title="معاينات قادمة" href="/admin/viewings" empty="لا معاينات قادمة.">
          {viewings.map((v) => (
            <Row key={v.id} href="/admin/viewings" main={v.request.buyer.name} sub={<Num>{v.property.code}</Num>} end={v.status === "requested" ? <Badge tone="alert">حدد الموعد</Badge> : v.status === "awaiting_owner_approval" ? <Badge tone="alert">{VIEWING.awaiting_owner_approval}</Badge> : fmtDateTime(v.scheduledAt!)} />
          ))}
        </Panel>
        <Panel title="آخر ردود العملاء" href="/admin/requests" empty="لا ردود بعد.">
          {replies.map((r) => (
            <Row key={r.id} href={`/admin/requests/${r.requestId}`} main={r.request.buyer.name} sub={<Num>{r.property.code}</Num>} end={RESPONSE[r.response]} />
          ))}
        </Panel>
      </div>
    </>
  );
}

function Panel({ title, href, empty, children }: { title: string; href: string; empty: string; children: React.ReactNode[] }) {
  return (
    <Card title={title} action={<Link href={href} className="link text-sm">الكل</Link>}>
      {children.length ? <ul className="divide-y divide-sand">{children}</ul> : <p className="text-muted">{empty}</p>}
    </Card>
  );
}
function Row({ href, main, sub, end }: { href: string; main: React.ReactNode; sub: React.ReactNode; end: React.ReactNode }) {
  return (
    <li>
      <Link href={href} className="flex items-center justify-between gap-3 py-2.5 hover:text-olive">
        <span className="min-w-0">
          <b className="block truncate">{main}</b>
          <span className="text-sm text-muted">{sub}</span>
        </span>
        <span className="shrink-0 text-sm text-muted">{end}</span>
      </Link>
    </li>
  );
}
