import { addVoucher } from "@/app/actions/admin";
import { Choice, Money } from "@/components/fields";
import { ActionForm } from "@/components/form";
import { Drawer } from "@/components/motion";
import { PAGE, Pager, pageOf, type Query } from "@/components/pager";
import { Badge, Empty, Field, Num, PageHead, Select } from "@/components/ui";
import { ACC } from "@/server/accounting";
import { requireRole } from "@/server/auth";
import { db } from "@/server/db";
import { refs } from "@/server/refs";
import { fmtDate, money, tripoliToday } from "@/lib/format";

const KIND = [
  { value: "payment", label: "صرف" },
  { value: "receipt", label: "قبض" },
];
export default async function Vouchers({ searchParams }: { searchParams: Promise<Query> }) {
  await requireRole("admin");
  const q = await searchParams;
  const page = pageOf(q);
  const [rows, total, accounts, { currencies }] = await Promise.all([
    db.voucher.findMany({ orderBy: { number: "desc" }, skip: (page - 1) * PAGE, take: PAGE, include: { cashAccount: { select: { name: true } }, counterAccount: { select: { name: true } }, entry: { select: { number: true, reversedBy: { select: { number: true } } } } } }),
    db.voucher.count(),
    db.account.findMany({ where: { postable: true, active: true }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true, isCash: true } }),
    refs(),
  ]);
  const blocked: string[] = [ACC.receivable, ACC.searchFees];
  return (
    <>
      <PageHead title="إيصالات القبض والصرف" sub="مصروفات وإيرادات لا ترتبط بفاتورة. تحصيل الفواتير يصدر إيصاله تلقائياً.">
        <Drawer trigger="إيصال جديد" title="إيصال جديد" className="btn btn-primary">
          <ActionForm action={addVoucher} submit="إصدار الإيصال" pendingText="جارٍ الإصدار…">
            <Choice legend="النوع" name="kind" options={KIND} value="payment" />
            <Money label="المبلغ" name="amount" currencies={currencies} />
            <Field label="الطرف" hint="من دفع أو من استلم.">
              <input name="party" required className="field" />
            </Field>
            <Field label="البيان">
              <input name="description" required className="field" />
            </Field>
            <Field label="الخزينة أو المصرف">
              <Select name="cashAccountId" required options={accounts.filter((a) => a.isCash).map((a) => ({ value: a.id, label: a.name }))} />
            </Field>
            <Field label="الحساب المقابل">
              <Select name="counterAccountId" required empty="اختر الحساب" options={accounts.filter((a) => !blocked.includes(a.code)).map((a) => ({ value: a.id, label: `${a.code} ${a.name}` }))} />
            </Field>
            <Field label="التاريخ">
              <input type="date" name="date" required defaultValue={tripoliToday()} max={tripoliToday()} className="field" />
            </Field>
          </ActionForm>
        </Drawer>
      </PageHead>
      {!rows.length && <Empty title="لا إيصالات بعد" />}
      <ul className="divide-y divide-sand rounded-(--radius-card) border border-sand empty:hidden">
        {rows.map((v) => (
          <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <b>
                <Num>#{v.number}</Num> {v.party}
              </b>
              <p>{v.description}</p>
              <p className="text-sm text-muted">
                {fmtDate(v.date)}، {v.cashAccount.name} مقابل {v.counterAccount.name}، قيد <Num>#{v.entry.number}</Num>
              </p>
            </div>
            <div className="flex items-center gap-2">
              {v.entry.reversedBy && <Badge tone="plain">معكوس</Badge>}
              <Badge tone={v.kind === "receipt" ? "olive" : "sand"}>{v.kind === "receipt" ? "قبض" : "صرف"}</Badge>
              <b>{money(String(v.amount), v.currency)}</b>
            </div>
          </li>
        ))}
      </ul>
      <Pager q={q} page={page} total={total} />
    </>
  );
}
