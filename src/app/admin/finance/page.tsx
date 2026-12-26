import { addAccount, toggleAccount } from "@/app/actions/admin";
import { ActionForm } from "@/components/form";
import { Drawer } from "@/components/motion";
import { Badge, Field, Num, PageHead, Select } from "@/components/ui";
import { trialBalance } from "@/server/accounting";
import { requireRole } from "@/server/auth";
import { D, type Dec } from "@/server/db";
import { money } from "@/lib/format";
import { ACCOUNT_TYPE } from "@/lib/labels";

export default async function Accounts() {
  await requireRole("admin");
  const rows = await trialBalance();
  type Row = (typeof rows)[number];
  const kids = (id: string) => rows.filter((r) => r.parentId === id);
  const total = (r: Row): Dec => (r.postable ? r.balance : kids(r.id).reduce((s, k) => s.add(total(k)), new D(0)));
  const list: { r: Row; depth: number }[] = [];
  const walk = (r: Row, depth: number) => (list.push({ r, depth }), kids(r.id).forEach((k) => walk(k, depth + 1)));
  rows.filter((r) => !r.parentId).forEach((r) => walk(r, 0));
  const debit = rows.reduce((s, r) => s.add(r.debit), new D(0));
  const credit = rows.reduce((s, r) => s.add(r.credit), new D(0));
  return (
    <>
      <PageHead title="شجرة الحسابات" sub="الأرصدة بعملة الأساس (د.ل)، محسوبة من القيود المرحّلة.">
        <Drawer trigger="حساب جديد" title="حساب جديد" className="btn btn-primary">
          <ActionForm action={addAccount} submit="إضافة الحساب">
            <Field label="المجموعة">
              <Select name="parentId" required empty="اختر المجموعة" options={rows.filter((r) => !r.postable).map((r) => ({ value: r.id, label: `${r.code} ${r.name}` }))} />
            </Field>
            <Field label="الكود" hint="من 4 إلى 6 أرقام، ويبدأ برقم المجموعة.">
              <input name="code" required inputMode="numeric" dir="ltr" className="field text-end" />
            </Field>
            <Field label="الاسم">
              <input name="name" required className="field" />
            </Field>
          </ActionForm>
        </Drawer>
      </PageHead>
      <ul className="divide-y divide-sand rounded-(--radius-card) border border-sand">
        {list.map(({ r, depth }) => (
          <li key={r.id} className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 pe-4 ${r.postable ? "" : "bg-warm font-bold"} ${r.active ? "" : "opacity-55"}`} style={{ paddingInlineStart: 16 + depth * 18 }}>
            <span>
              <Num>{r.code}</Num> {r.name} {!r.parentId && <span className="text-sm font-normal text-muted">({ACCOUNT_TYPE[r.type]})</span>} {!r.active && <Badge tone="plain">موقوف</Badge>}
            </span>
            <span className="flex items-center gap-3">
              {money(String(total(r)))}
              {!r.system && <ActionForm action={toggleAccount.bind(null, r.id)} submit={r.active ? "إيقاف" : "تفعيل"} pendingText="…" tone="btn-ghost" small className="" />}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-muted">
        ميزان المراجعة: مدين {money(String(debit))}، دائن {money(String(credit))}. {debit.eq(credit) ? "متوازن." : "غير متوازن، راجع القيود."}
      </p>
    </>
  );
}
