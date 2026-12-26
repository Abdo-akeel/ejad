import { FileText, Pencil } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { addInvoice, changeStatus, rebuildPdf, saveNotes, sendBatchWhatsapp, sendReceivedWhatsapp } from "@/app/actions/admin";
import { Money } from "@/components/fields";
import { ActionForm } from "@/components/form";
import { MatchPanel, type MatchRow } from "@/components/match-panel";
import { Drawer } from "@/components/motion";
import { propertyTitle } from "@/components/property-view";
import { Back, Badge, Card, Field, Num, PageHead, Specs } from "@/components/ui";
import { requireRole } from "@/server/auth";
import { adminRequest, matchesFor } from "@/server/dto";
import { refs } from "@/server/refs";
import { nextStatuses } from "@/server/requests";
import { ago, fmtDate, fmtDateTime, money } from "@/lib/format";
import { CATEGORY, INVOICE_STATUS, INVOICE_TYPE, LEGAL, PURPOSE, rentRows, REQUEST_STATUS, RESPONSE, SOURCE, TYPE, VIEWING, WA_STATUS, wantedLabel } from "@/lib/labels";

const GO = { searching: "بدء البحث", offers_sent: "أُرسلت عروض", viewing: "نقل إلى المعاينة", negotiating: "نقل إلى التفاوض", won: "تمت الصفقة", new: "", lost: "" } as const;
const MATCHABLE = ["searching", "offers_sent", "viewing", "negotiating"];

export default async function RequestDetails({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("admin");
  const { id } = await params;
  const [r, { currencies }] = await Promise.all([adminRequest(id), refs()]);
  if (!r) notFound();
  const closed = r.status === "won" || r.status === "lost";
  const complete = !!(r.type && r.cityId && r.budgetMax);
  const canSend = MATCHABLE.includes(r.status);
  const rows: MatchRow[] =
    closed || !complete
      ? []
      : (await matchesFor(id)).map((m) => ({
          id: m.property.id,
          code: m.property.code,
          title: propertyTitle(m.property),
          place: m.property.area,
          price: money(m.property.price, m.property.currency),
          office: m.property.office,
          reviewed: m.property.reviewed,
          confirmed: ago(m.property.lastConfirmedAt),
          score: m.result.score,
          eligible: m.result.eligible,
          blockers: m.result.blockers,
          notes: m.result.notes,
          sentCount: m.sentCount,
          sentToClient: m.sentToClientAt && fmtDate(m.sentToClientAt),
          suggested: m.suggested,
        }));
  const next = nextStatuses(r.status);
  const range = (a: number | null, b: number | null) => (a == null && b == null ? "لا يهم" : <>{a != null && <>من <Num>{a}</Num> </>}{b != null && <>إلى <Num>{b}</Num></>}</>);

  return (
    <>
      <Back href="/admin/requests">الطلبات</Back>
      <PageHead
        title={r.buyer.name}
        sub={
          <>
            <a className="link" href={`tel:+${r.buyer.phone}`}>
              <Num>+{r.buyer.phone}</Num>
            </a>
            ، رمز المتابعة <Num>{r.trackingCode}</Num>
          </>
        }
      >
        <Badge tone={r.status === "new" ? "alert" : closed ? "plain" : "olive"}>{REQUEST_STATUS[r.status]}</Badge>
      </PageHead>

      <div className="grid items-start gap-5 xl:grid-cols-[1.7fr_1fr]">
        <div className="grid min-w-0 gap-5">
          <Card
            title="المطلوب"
            action={
              <Link href={`/admin/requests/${id}/edit`} className="btn btn-ghost btn-sm">
                <Pencil size={15} /> تعديل
              </Link>
            }
          >
            {!complete && <p className="mb-3 rounded-lg bg-alert-soft px-3 py-2 text-sm text-alert">الطلب ناقص. أكمل النوع والمدينة والميزانية قبل بدء البحث.</p>}
            <Specs
              rows={[
                ["الغرض", PURPOSE[r.purpose]],
                ["النوع", r.type ? wantedLabel(r) : "ناقص"],
                ["التصنيف", CATEGORY[r.category]],
                ["المكان", [r.city?.name, r.area?.name].filter(Boolean).join("، ") || "ناقص"],
                ["أحياء بديلة", r.altAreas.map((a) => a.area.name).join("، ") || "لا يوجد"],
                ["الميزانية", r.budgetMax ? `حتى ${money(String(r.budgetMax), r.currency)}` : "ناقصة"],
                ["المساحة م²", range(r.sizeMin, r.sizeMax)],
                ["الطابق", range(r.floorMin, r.floorMax)],
                ...rentRows(r, "مدة العقد"),
                ["الوضع القانوني", r.legalStatus ? `${LEGAL[r.legalStatus]} (${r.legalLevel === "mandatory" ? "إلزامي" : "مفضّل"})` : "لا يهم"],
              ]}
            />
            {r.amenities.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {r.amenities.map((a) => (
                  <Badge key={a.amenityKey} tone={a.level === "mandatory" ? "olive" : "sand"}>
                    {a.amenity.name}: {a.level === "mandatory" ? "إلزامي" : "مفضّل"}
                  </Badge>
                ))}
              </div>
            )}
            {r.notes && <p className="mt-3 whitespace-pre-line">{r.notes}</p>}
            <p className="mt-3 text-sm text-muted">
              {SOURCE[r.source]}، {fmtDateTime(r.createdAt)}
            </p>
          </Card>

          {!closed && complete && (
            <Card title="العقارات المطابقة">
              <MatchPanel requestId={id} rows={rows} canSend={canSend} why="اتصل بالعميل ثم اضغط «بدء البحث» حتى تتمكن من الإرسال." />
            </Card>
          )}

          <Card title="سجل الإرسال">
            {!r.batches.length && <p className="text-muted">لم يُرسل أي عرض بعد.</p>}
            <ul className="grid gap-4">
              {r.batches.map((b) => (
                <li key={b.id} className="border-t border-sand pt-3 first:border-0 first:pt-0">
                  <p className="font-semibold">
                    {fmtDateTime(b.sentAt)} <span className="font-normal text-muted">بواسطة {b.sentBy.name}</span>
                  </p>
                  {b.note && <p className="text-sm text-muted">{b.note}</p>}
                  <ul className="my-2 grid gap-1 text-sm">
                    {b.items.map((i) => (
                      <li key={i.id}>
                        <Link href={`/admin/properties/${i.property.id}`} className="link">
                          <Num>{i.property.code}</Num>
                        </Link>{" "}
                        {TYPE[i.property.type]}، {i.property.area.name}، {money(String(i.priceSnapshot), i.currency)}، مطابقة <Num>{i.matchScore}%</Num>
                        {i.isRepeat && "، مكرر"}. <b>{RESPONSE[i.response]}</b>
                        {i.rejectReason && ` (${i.rejectReason})`}
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap items-start gap-2">
                    {b.pdfPath && (
                      <a href={`/api/batches/${b.id}/pdf`} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">
                        <FileText size={15} /> ملف PDF
                      </a>
                    )}
                    <ActionForm action={sendBatchWhatsapp.bind(null, b.id)} submit="إبلاغ العميل بواتساب" pendingText="جارٍ الإرسال…" small className="grid gap-2" />
                    <ActionForm action={rebuildPdf.bind(null, b.id)} submit={b.pdfPath ? "إعادة توليد الملف" : "توليد ملف PDF"} pendingText="جارٍ التوليد…" tone="btn-ghost" small className="grid gap-2" />
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <div className="grid min-w-0 gap-5">
          <Card title="الخطوة التالية">
            <div className="grid gap-3">
              {next.filter((s) => s !== "lost").map((s) => (
                <ActionForm key={s} action={changeStatus.bind(null, id, s)} submit={r.status === "won" ? "إعادة إلى التفاوض" : r.status === "lost" ? "إعادة فتح الطلب" : GO[s]} pendingText="…" confirm={s === "won" ? "تأكيد إتمام الصفقة" : undefined} tone={s === "searching" ? "btn-primary" : "btn-ghost"} className="grid gap-2" />
              ))}
              {next.includes("lost") && (
                <Drawer trigger="إغلاق دون صفقة" title="إغلاق الطلب" className="btn btn-danger justify-self-start">
                  <ActionForm action={changeStatus.bind(null, id, "lost")} submit="إغلاق الطلب" tone="btn-danger">
                    <Field label="السبب">
                      <input name="reason" required className="field" />
                    </Field>
                  </ActionForm>
                </Drawer>
              )}
              {r.lostReason && <p className="text-sm">سبب الإغلاق: {r.lostReason}</p>}
              {r.status === "new" && <ActionForm action={sendReceivedWhatsapp.bind(null, id)} submit="تأكيد الاستلام بواتساب" pendingText="جارٍ الإرسال…" tone="btn-ghost" className="grid gap-2" />}
            </div>
          </Card>

          {r.suggestions.length > 0 && (
            <Card title="ترشيحات المكاتب">
              <ul className="grid gap-1">
                {r.suggestions.map((s) => (
                  <li key={s.id}>
                    <Link href={`/admin/properties/${s.property.id}`} className="link">
                      <Num>{s.property.code}</Num>
                    </Link>{" "}
                    من {s.office.name}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {r.viewings.length > 0 && (
            <Card title="المعاينات" action={<Link href="/admin/viewings" className="link text-sm">إدارة</Link>}>
              <ul className="grid gap-1">
                {r.viewings.map((v) => (
                  <li key={v.id}>
                    <Num>{v.property.code}</Num>: {VIEWING[v.status]}
                    {v.scheduledAt && `، ${fmtDateTime(v.scheduledAt)}`}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card title="الفواتير" action={<Link href="/admin/finance/invoices" className="link text-sm">التحصيل</Link>}>
            <ul className="mb-3 grid gap-1">
              {r.invoices.map((i) => (
                <li key={i.id}>
                  <Num>#{i.number}</Num> {INVOICE_TYPE[i.type]}: {money(String(i.amount), i.currency)}، {INVOICE_STATUS[i.status]}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <Drawer trigger="رسوم بحث" title="فاتورة رسوم بحث">
                <ActionForm action={addInvoice.bind(null, id, "search_fee")} submit="إصدار الفاتورة" pendingText="جارٍ الإصدار…">
                  <Money label="المبلغ" name="amount" currencies={currencies} hint="تُسجل أمانة للعميل حتى تُخصم أو تُعاد أو تُثبّت إيراداً." />
                </ActionForm>
              </Drawer>
              <Drawer trigger="عمولة" title="فاتورة عمولة">
                <ActionForm action={addInvoice.bind(null, id, "commission")} submit="إصدار الفاتورة" pendingText="جارٍ الإصدار…">
                  <Money label="قيمة الصفقة" name="dealAmount" currencies={currencies} />
                  <Field label="نسبة العمولة %" hint="بين 1 و3.">
                    <input name="pct" required inputMode="decimal" dir="ltr" defaultValue="2" className="field text-end" />
                  </Field>
                </ActionForm>
              </Drawer>
            </div>
          </Card>

          <Card title="ملاحظات داخلية">
            <ActionForm action={saveNotes.bind(null, id)} submit="حفظ" tone="btn-ghost" small reset={false}>
              <textarea key={r.adminNotes} name="adminNotes" aria-label="ملاحظات داخلية" rows={4} defaultValue={r.adminNotes ?? ""} className="field" />
            </ActionForm>
          </Card>

          {r.messages.length > 0 && (
            <Card title="رسائل واتساب">
              <ul className="grid gap-3 text-sm">
                {r.messages.map((m) => (
                  <li key={m.id}>
                    <Badge tone={m.status === "failed" ? "alert" : "sand"}>{WA_STATUS[m.status]}</Badge> <span className="text-muted">{fmtDateTime(m.createdAt)}</span>
                    <p className="break-words">{m.body}</p>
                    {m.error && <p className="text-alert">{m.error}</p>}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
