import { runSettlement } from "@/app/actions/admin";
import { ActionForm } from "@/components/form";
import { one, type Query } from "@/components/pager";
import { Card, Field, Num, PageHead, Scroll } from "@/components/ui";
import { settlementPreview, statement } from "@/server/accounting";
import { requireRole } from "@/server/auth";
import { db } from "@/server/db";
import { fmtDate, money, tripoliToday } from "@/lib/format";

export default async function Settlement({ searchParams }: { searchParams: Promise<Query> }) {
  await requireRole("admin");
  const today = tripoliToday();
  const asked = one(await searchParams, "until");
  const until = /^\d{4}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(Date.parse(asked)) && asked <= today ? asked : today;
  const [preview, history, partners] = await Promise.all([
    settlementPreview(until),
    db.settlement.findMany({ orderBy: { periodEnd: "desc" }, include: { shares: { include: { partner: { select: { name: true } } } } } }),
    db.partner.findMany({ orderBy: { name: "desc" } }),
  ]);
  const statements = await Promise.all(partners.map((p) => statement(p.accountId)));
  const loss = preview.net.lt(0);
  return (
    <>
      <PageHead title="توزيع الأرباح" sub="يوزّع صافي الإيرادات والمصروفات غير الموزعة على الشريكين ويقفل الفترة." />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card title="معاينة قبل التوزيع">
          <form className="mb-4 flex items-end gap-2">
            <Field label="حتى تاريخ" className="flex-1">
              <input type="date" name="until" defaultValue={until} max={today} className="field" />
            </Field>
            <button className="btn btn-ghost">معاينة</button>
          </form>
          {!preview.rows.length ? (
            <p className="text-muted">لا إيرادات أو مصروفات غير موزعة حتى هذا التاريخ.</p>
          ) : (
            <>
              <ul className="grid gap-1">
                {preview.rows.map((r) => (
                  <li key={r.account.id} className="flex justify-between gap-3">
                    <span>
                      <Num>{r.account.code}</Num> {r.account.name}
                    </span>
                    <span>{money(String(r.balance))}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 flex justify-between border-t border-sand pt-2 text-lg font-bold">
                <span>{loss ? "صافي الخسارة" : "صافي الربح"}</span>
                <span>{money(String(preview.net))}</span>
              </p>
              <ul className="my-3 grid grid-cols-2 gap-3">
                {preview.shares.map((s) => (
                  <li key={s.partnerId} className="rounded-lg bg-warm p-3">
                    {s.partner.name} <Num>{String(s.percent)}%</Num>
                    <b className="block text-lg text-olive">{money(String(s.amount))}</b>
                  </li>
                ))}
              </ul>
              <ActionForm action={runSettlement.bind(null, until)} submit="توزيع وإقفال الفترة" confirm={`تأكيد الإقفال حتى ${until}`} pendingText="جارٍ التوزيع…" />
              <p className="mt-2 text-sm text-muted">بعد الإقفال لا يُقبل أي قيد بتاريخ {fmtDate(until)} أو قبله.</p>
            </>
          )}
        </Card>
        <Card title="التوزيعات السابقة">
          {!history.length && <p className="text-muted">لم تُوزّع أي فترة بعد.</p>}
          <ul className="divide-y divide-sand">
            {history.map((h) => (
              <li key={h.id} className="py-2">
                <b>
                  حتى {fmtDate(h.periodEnd)}: {money(String(h.netBase))}
                </b>
                <p className="text-sm text-muted">{h.shares.map((s) => `${s.partner.name} ${money(String(s.amount))}`).join("، ")}</p>
              </li>
            ))}
          </ul>
        </Card>
        {partners.map((p, i) => (
          <Card key={p.id} title={`كشف حساب ${p.name}`} action={<b className="text-olive">{money(String(statements[i].at(-1)?.balance ?? 0))}</b>}>
            {!statements[i].length ? (
              <p className="text-muted">لا حركات بعد.</p>
            ) : (
              <Scroll>
                <table className="table">
                  <thead>
                    <tr>
                      <th>التاريخ</th>
                      <th>البيان</th>
                      <th>له</th>
                      <th>عليه</th>
                      <th>الرصيد</th>
                    </tr>
                  </thead>
                  <tbody>
                    {statements[i].map((l) => (
                      <tr key={l.id}>
                        <td className="whitespace-nowrap">{fmtDate(l.date)}</td>
                        <td>{l.description}</td>
                        <td className="whitespace-nowrap">{l.credit.isZero() ? "" : money(String(l.credit))}</td>
                        <td className="whitespace-nowrap">{l.debit.isZero() ? "" : money(String(l.debit))}</td>
                        <td className="whitespace-nowrap">{money(String(l.balance))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Scroll>
            )}
          </Card>
        ))}
      </div>
    </>
  );
}
