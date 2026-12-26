import Link from "next/link";
import { payInvoice, settleFee } from "@/app/actions/admin";
import { ActionForm } from "@/components/form";
import { Drawer } from "@/components/motion";
import { PAGE, Pager, pageOf, type Query } from "@/components/pager";
import { Badge, Empty, Field, Num, PageHead, Select } from "@/components/ui";
import { requireRole } from "@/server/auth";
import { D, db } from "@/server/db";
import { fmtDate, money, tripoliToday } from "@/lib/format";
import { FEE_STATE, INVOICE_STATUS, INVOICE_TYPE, RENT_MONTHS } from "@/lib/labels";

export default async function Invoices({ searchParams }: { searchParams: Promise<Query> }) {
  await requireRole("admin");
  const q = await searchParams;
  const page = pageOf(q);
  const [rows, total, cash] = await Promise.all([
    db.invoice.findMany({ orderBy: { number: "desc" }, skip: (page - 1) * PAGE, take: PAGE, include: { partnerOffice: { select: { name: true } }, appliedFees: { select: { amount: true } }, request: { select: { id: true, buyer: { select: { name: true } } } } } }),
    db.invoice.count(),
    db.account.findMany({ where: { isCash: true, active: true }, orderBy: { code: "asc" }, select: { id: true, name: true } }),
  ]);
  const cashOptions = cash.map((c) => ({ value: c.id, label: c.name }));
  return (
    <>
      <PageHead title="الفواتير" sub="تصدر الفاتورة من صفحة الطلب، وتُحصّل من هنا." />
      {!rows.length && (
        <Empty title="لا فواتير بعد">
          <Link href="/admin/requests" className="link">
            افتح طلباً لإصدار فاتورته
          </Link>
        </Empty>
      )}
      <ul className="divide-y divide-sand rounded-(--radius-card) border border-sand empty:hidden">
        {rows.map((i) => {
          const left = i.amount.sub(i.paid);
          const fees = i.appliedFees.reduce((s, f) => s.add(f.amount), new D(0));
          const cash = i.paid.sub(fees);
          const share = i.partnerAgencyCommissionShare;
          return (
            <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div>
                <b>
                  <Num>#{i.number}</Num> {INVOICE_TYPE[i.type]}: {money(String(i.amount), i.currency)}
                </b>
                <p className="text-sm text-muted">
                  <Link href={`/admin/requests/${i.request.id}`} className="link">
                    {i.request.buyer.name}
                  </Link>
                  ، {fmtDate(i.issuedAt)}
                  {i.commissionPct && (
                    <>
                      ، <Num>{String(i.commissionPct)}%</Num> من {money(String(i.dealAmount), i.currency)}
                    </>
                  )}
                  {i.commissionMonths && `، ${RENT_MONTHS[String(i.commissionMonths) as keyof typeof RENT_MONTHS] ?? "عمولة إيجار"} من ${money(String(i.dealAmount), i.currency)} شهرياً`}
                </p>
                {i.status !== "void" && !i.paid.isZero() && (
                  <p className="text-sm">
                    {money(String(i.amount), i.currency)}
                    {!cash.isZero() && ` ناقص دفعات ${money(String(cash), i.currency)}`}
                    {!fees.isZero() && ` ناقص أمانة ${money(String(fees), i.currency)}`}
                    {" = "}
                    <b>متبقي {money(String(left), i.currency)}</b>
                  </p>
                )}
                {!share.isZero() && (
                  <p className="text-sm text-muted">
                    حصة {i.partnerOffice?.name ?? "المكتب الشريك"} {money(String(share), i.currency)}، وصافي إيجاد {money(String(i.amount.sub(share)), i.currency)}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={i.status === "paid" ? "olive" : i.status === "void" ? "plain" : "sand"}>{INVOICE_STATUS[i.status]}</Badge>
                {i.feeState && i.status === "paid" && <Badge>{FEE_STATE[i.feeState]}</Badge>}
                {(i.status === "issued" || i.status === "partial") && (
                  <Drawer trigger="تحصيل" title={`تحصيل الفاتورة ${i.number}`} className="btn btn-primary btn-sm">
                    <ActionForm action={payInvoice.bind(null, i.id)} submit="تسجيل القبض" pendingText="جارٍ التسجيل…">
                      <Field label="المبلغ" hint={`المتبقي ${money(String(left), i.currency)}`}>
                        <input name="amount" required inputMode="decimal" dir="ltr" defaultValue={String(left)} className="field text-end" />
                      </Field>
                      <Field label="إلى حساب">
                        <Select name="cashAccountId" required options={cashOptions} />
                      </Field>
                      <Field label="التاريخ">
                        <input type="date" name="date" required defaultValue={tripoliToday()} max={tripoliToday()} className="field" />
                      </Field>
                    </ActionForm>
                  </Drawer>
                )}
                {i.type === "search_fee" && i.status === "paid" && i.feeState === "held" && (
                  <Drawer trigger="تسوية الرسوم" title={`تسوية رسوم الفاتورة ${i.number}`}>
                    <ActionForm action={settleFee.bind(null, i.id)} submit="تنفيذ التسوية" confirm="تأكيد: لا يمكن التراجع عنها">
                      <Field label="الطريقة">
                        <Select name="action" required empty="اختر الطريقة" options={[{ value: "deducted", label: "خصمها من فاتورة العمولة" }, { value: "refunded", label: "إعادتها للعميل" }, { value: "recognized", label: "تحويلها إلى إيراد رسوم بحث" }]} />
                      </Field>
                      <Field label="تُعاد من حساب" hint="عند الإعادة للعميل فقط.">
                        <Select name="cashAccountId" options={cashOptions} />
                      </Field>
                    </ActionForm>
                  </Drawer>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <Pager q={q} page={page} total={total} />
    </>
  );
}
