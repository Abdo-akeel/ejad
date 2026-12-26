import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { confirmProperty, editProperty, removeImage, reviewProperty, setPropertyStatus } from "@/app/actions/admin";
import { Money, RentTerms } from "@/components/fields";
import { ActionForm } from "@/components/form";
import { Drawer } from "@/components/motion";
import { propertyTitle } from "@/components/property-view";
import { Back, Badge, Card, Field, Num, PageHead, Scroll, Select, Specs } from "@/components/ui";
import { requireRole } from "@/server/auth";
import { adminProperty } from "@/server/dto";
import { refs } from "@/server/refs";
import { getSetting } from "@/server/settings";
import { isStale } from "@/server/sla";
import { ago, fmtDate, money, num } from "@/lib/format";
import { CATEGORY, furnishedKey, hasDetail, LEGAL, options, PROPERTY_STATUS, rentRows, RESPONSE } from "@/lib/labels";

export default async function PropertyDetails({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("admin");
  const { id } = await params;
  const [p, { currencies }, { confirmDays }] = await Promise.all([adminProperty(id), refs(), getSetting("sla")]);
  if (!p) notFound();
  return (
    <>
      <Back href="/admin/properties">العقارات</Back>
      <PageHead title={propertyTitle(p)} sub={<><Num>{p.code}</Num>، {p.city.name}، {p.area.name}</>}>
        <Badge tone={p.status === "public" ? "olive" : "sand"}>{PROPERTY_STATUS[p.status]}</Badge>
      </PageHead>

      {!p.reviewedAt && (
        <div className="mb-5 grid gap-3 rounded-(--radius-card) bg-alert-soft p-5">
          <p>
            <b className="text-alert">راجعه قبل إرساله للعملاء.</b> تأكد أن الصور والوصف لا تكشف العنوان أو اسم المكتب أو رقم هاتف.
          </p>
          <ActionForm action={reviewProperty.bind(null, id)} submit="راجعته، جاهز للإرسال" className="grid gap-2" />
        </div>
      )}

      <div className="grid items-start gap-5 xl:grid-cols-[1.7fr_1fr]">
        <div className="grid min-w-0 gap-5">
          <Card title="الصور">
            {!p.images.length && <p className="text-muted">لا صور لهذا العقار.</p>}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {p.images.map((i, n) => (
                <figure key={i.id}>
                  <a href={`/api/images/${i.id}?original`} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/images/${i.id}`} alt={`صورة ${n + 1}، افتح الأصل`} loading="lazy" className="aspect-4/3 w-full rounded-lg object-cover" />
                  </a>
                  <ActionForm action={removeImage.bind(null, i.id)} submit="حذف" confirm="تأكيد الحذف" pendingText="…" tone="btn-ghost" small className="mt-1 grid gap-1" />
                </figure>
              ))}
            </div>
          </Card>
          <Card title={money(String(p.price), p.currency) + (p.purpose === "rent" ? " شهرياً" : "")}>
            <Specs
              rows={[
                ["المساحة", <><Num>{num(p.size)}</Num> م²</>],
                ["التصنيف", CATEGORY[p.category]],
                ...(p.rooms != null || hasDetail(p.type, "rooms") ? [["الغرف", p.rooms == null ? "غير مسجل" : <Num>{p.rooms}</Num>] as [string, ReactNode]] : []),
                ...(p.bathrooms != null || hasDetail(p.type, "bathrooms") ? [["الحمامات", p.bathrooms == null ? "غير مسجل" : <Num>{p.bathrooms}</Num>] as [string, ReactNode]] : []),
                ...(p.floor != null || hasDetail(p.type, "floor") ? [["الطابق", p.floor == null ? "غير مسجل" : p.floor === 0 ? "أرضي" : <Num>{p.floor}</Num>] as [string, ReactNode]] : []),
                ...rentRows(p),
                ["الوضع القانوني", p.legalStatus ? LEGAL[p.legalStatus] : "غير محدد"],
              ]}
            />
            {p.amenities.length > 0 && <p className="mt-3">{p.amenities.map((a) => a.amenity.name).join("، ")}</p>}
            {p.highlights && <p className="mt-3 font-medium">{p.highlights}</p>}
            {p.description && <p className="mt-1 whitespace-pre-line text-muted">{p.description}</p>}
          </Card>
          <Card title={<>أُرسل <Num>{p._count.items}</Num> مرة</>}>
            {p.items.length ? (
              <Scroll>
                <table className="table">
                  <thead>
                    <tr>
                      <th>العميل</th>
                      <th>التاريخ</th>
                      <th>المطابقة</th>
                      <th>السعر وقتها</th>
                      <th>الرد</th>
                      <th>أرسله</th>
                    </tr>
                  </thead>
                  <tbody>
                    {p.items.map((i) => (
                      <tr key={i.id}>
                        <td>
                          <Link href={`/admin/requests/${i.request.id}`} className="link">
                            {i.request.buyer.name}
                          </Link>
                        </td>
                        <td className="whitespace-nowrap">{fmtDate(i.sentAt)}</td>
                        <td>
                          <Num>{i.matchScore}%</Num>
                        </td>
                        <td className="whitespace-nowrap">{money(String(i.priceSnapshot), i.currency)}</td>
                        <td>
                          {RESPONSE[i.response]}
                          {i.rejectReason && <span className="block text-muted">{i.rejectReason}</span>}
                        </td>
                        <td>{i.batch.sentBy.name}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Scroll>
            ) : (
              <p className="text-muted">لم يُرسل لأي عميل بعد.</p>
            )}
          </Card>
        </div>

        <div className="grid min-w-0 gap-5">
          <Card title="الحالة">
            <ActionForm action={setPropertyStatus.bind(null, id)} submit="تغيير الحالة" reset={false}>
              <Select key={p.status} name="status" aria-label="حالة العقار" defaultValue={p.status} options={options(PROPERTY_STATUS)} />
            </ActionForm>
            <p className={`mt-4 mb-2 border-t border-sand pt-3 text-sm ${isStale(p, confirmDays) ? "font-semibold text-alert" : "text-muted"}`}>
              آخر تأكيد توفر {ago(p.lastAvailabilityConfirmedAt)}، {fmtDate(p.lastAvailabilityConfirmedAt)}.{isStale(p, confirmDays) && " اتصل بصاحبه قبل إرساله لأي عميل."}
            </p>
            <ActionForm action={confirmProperty.bind(null, id)} submit="ما زال متاحاً" pendingText="…" tone="btn-ghost" small className="grid gap-2" />
          </Card>
          <Card title="بيانات سرية" className="bg-warm!">
            <p className="whitespace-pre-line">
              <b>العنوان:</b> {p.exactAddressSecret ?? "غير مسجل"}
            </p>
            <p className="whitespace-pre-line">
              <b>المالك:</b> {p.ownerContactSecret ?? "غير مسجل"}
            </p>
            {p.office && (
              <p>
                <b>المكتب:</b> {p.office.name}، {p.office.contactName}،{" "}
                <a href={`tel:+${p.office.phone}`} className="link">
                  <Num>+{p.office.phone}</Num>
                </a>
              </p>
            )}
          </Card>
          <Drawer trigger={p.purpose === "rent" ? "تعديل السعر وشروط الإيجار" : "تعديل السعر والنصوص"} title={`تعديل ${p.code}`} className="btn btn-ghost">
            <ActionForm action={editProperty.bind(null, id)} submit="حفظ التعديل" reset={false}>
              <Money label="السعر" name="price" currencies={currencies} defaultValue={String(p.price)} defaultCurrency={p.currency} hint="العروض المرسلة سابقاً تبقى بسعرها وقت الإرسال." />
              {p.purpose === "rent" && <RentTerms furnishable={hasDetail(p.type, "furnished")} values={{ furnished: furnishedKey(p.furnished), rentPayment: p.rentPayment ?? "", leaseMonths: String(p.leaseMonths ?? "") }} />}
              <Field label="أبرز ما في العقار">
                <input name="highlights" maxLength={300} defaultValue={p.highlights ?? ""} className="field" />
              </Field>
              <Field label="الوصف" hint="يظهر للعميل.">
                <textarea name="description" rows={5} maxLength={2000} defaultValue={p.description ?? ""} className="field" />
              </Field>
              <Field label="العنوان الدقيق (سري)">
                <textarea name="exactAddressSecret" rows={2} maxLength={500} defaultValue={p.exactAddressSecret ?? ""} className="field" />
              </Field>
              <Field label="المالك ووسيلة التواصل (سري)">
                <textarea name="ownerContactSecret" rows={2} maxLength={500} defaultValue={p.ownerContactSecret ?? ""} className="field" />
              </Field>
            </ActionForm>
          </Drawer>
        </div>
      </div>
    </>
  );
}
