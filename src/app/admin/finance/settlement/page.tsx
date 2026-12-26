import { Fragment, type ReactNode } from "react";
import { runSettlement } from "@/app/actions/admin";
import { ActionForm } from "@/components/form";
import { one, type Query } from "@/components/pager";
import { Card, Field, Num, PageHead, Scroll } from "@/components/ui";
import { ACC, settlementPreview, statement } from "@/server/accounting";
import { requireRole } from "@/server/auth";
import { db, type Dec } from "@/server/db";
import { feature } from "@/server/settings";
import { fmtDate, money, tripoliToday } from "@/lib/format";

export default async function Settlement({ searchParams }: { searchParams: Promise<Query> }) {
  await requireRole("admin");
  const today = tripoliToday();
  const closing = await feature("periodClosing");
  const asked = closing ? one(await searchParams, "until") : "";
  const until = /^\d{4}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(Date.parse(asked)) && asked <= today ? asked : today;
  const [preview, history, partners] = await Promise.all([
    settlementPreview(until),
    db.settlement.findMany({ orderBy: { periodEnd: "desc" }, include: { shares: { include: { partner: { select: { name: true } } } } } }),
    db.partner.findMany({ orderBy: { name: "desc" } }),
  ]);
  const statements = await Promise.all(partners.map((p) => statement(p.accountId)));
  const { net, cash, pool, reserve, reservePct, retained } = preview;
  const loss = pool.lt(0);
  const nothing = !preview.rows.length && retained.isZero();
  const row = (label: ReactNode, value: Dec, minus = false) => (
    <li className="flex justify-between gap-3">
      <span>{label}</span>
      <span className="whitespace-nowrap">{money(String(minus ? value.neg() : value))}</span>
    </li>
  );
  return (
    <>
      <PageHead title="توزيع الأرباح" sub="الربح الدفتري يشمل فواتير لم تُحصّل بعد، والتوزيع لا يتجاوز الكاش الموجود فعلاً." />
      <div className="mb-5 grid gap-4 sm:grid-cols-2">
        <section className="rounded-(--radius-card) border border-sand p-5">
          <h2 className="text-base">{net.lt(0) ? "صافي الخسارة الدفترية" : "صافي الربح الدفتري"}</h2>
          <p className="text-2xl font-bold">{money(String(net))}</p>
          <p className="text-sm text-muted">إيرادات ناقص مصروفات لم تُوزّع، بعد حصص المكاتب الشريكة.</p>
        </section>
        <section className="rounded-(--radius-card) bg-olive p-5 text-white">
          <h2 className="text-base">الكاش الفعلي المتاح للتوزيع</h2>
          <p className="text-2xl font-bold">{money(String(cash.available))}</p>
          <p className="text-sm">من {money(String(cash.total))} في الخزينة والمصرف، بعد طرح ما ليس للشريكين أو محجوز.</p>
        </section>
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card title="معاينة قبل التوزيع">
          {closing && (
            <form className="mb-4 flex items-end gap-2">
              <Field label="حتى تاريخ" className="flex-1">
                <input type="date" name="until" defaultValue={until} max={today} className="field" />
              </Field>
              <button className="btn btn-ghost">معاينة</button>
            </form>
          )}
          {nothing ? (
            <p className="text-muted">لا أرباح أو خسائر غير موزعة{closing && " حتى هذا التاريخ"}.</p>
          ) : (
            <>
              <ul className="grid gap-1">
                {preview.rows.map((r) => (
                  <Fragment key={r.account.id}>{row(<><Num>{r.account.code}</Num> {r.account.name}</>, r.balance)}</Fragment>
                ))}
              </ul>
              <ul className="mt-2 grid gap-1 border-t border-sand pt-2">
                {row(<b>{net.lt(0) ? "صافي الخسارة" : "صافي الربح"}</b>, net)}
                {!reserve.isZero() && row(<>احتياطي التشغيل والإعلانات <Num>{String(reservePct)}%</Num></>, reserve, true)}
                {!retained.isZero() && row("أرباح سابقة لم تُوزّع", retained)}
              </ul>
              <p className="mt-2 flex justify-between border-t border-sand pt-2 text-lg font-bold">
                <span>{loss ? "خسارة على الشريكين" : "الربح القابل للتوزيع"}</span>
                <span>{money(String(pool))}</span>
              </p>
              {pool.gt(0) && cash.available.lte(0) ? (
                <p className="mt-3 rounded-lg bg-alert-soft px-3 py-2 text-sm text-alert">لا يوجد كاش متاح للتوزيع الآن. حصّل الفواتير المفتوحة أولاً.</p>
              ) : pool.isZero() ? null : (
                <>
                  {pool.gt(cash.available) && !loss && <p className="mt-3 rounded-lg bg-warm px-3 py-2 text-sm">الكاش لا يكفي لتوزيع كل الربح. الباقي {money(String(pool.sub(preview.amount)))} يبقى «أرباحاً غير موزعة» إلى التوزيع التالي.</p>}
                  <p className="mt-3 text-sm text-muted">نصيب كل شريك من {money(String(preview.amount))}:</p>
                  <ul className="mt-1 mb-3 grid grid-cols-2 gap-3">
                    {preview.shares.map((s) => (
                      <li key={s.partnerId} className="rounded-lg bg-warm p-3">
                        {s.partner.name} <Num>{String(s.percent)}%</Num>
                        <b className="block text-lg text-olive">{money(String(s.amount))}</b>
                      </li>
                    ))}
                  </ul>
                  <ActionForm key={String(preview.amount)} action={runSettlement.bind(null, until)} submit={closing ? "توزيع وإقفال الفترة" : loss ? "تحميل الخسارة على الشريكين" : "تنفيذ التوزيع"} confirm={closing ? `تأكيد الإقفال حتى ${until}` : "تأكيد: قيد التوزيع لا يُعكس"} pendingText="جارٍ التوزيع…" reset={false}>
                    {!loss && (
                      <Field label="المبلغ الموزع (د.ل)" hint={`الأقصى الآن ${money(String(preview.amount))}. يمكنك توزيع أقل منه.`}>
                        <input name="amount" required inputMode="decimal" dir="ltr" defaultValue={String(preview.amount)} className="field text-end" />
                      </Field>
                    )}
                  </ActionForm>
                </>
              )}
              {closing && <p className="mt-2 text-sm text-muted">بعد الإقفال لا يُقبل أي قيد بتاريخ {fmtDate(until)} أو قبله.</p>}
            </>
          )}
        </Card>
        <Card title="كيف حُسب الكاش المتاح">
          <ul className="grid gap-1">
            {cash.cash.map((c) => (
              <Fragment key={c.id}>{row(c.name, c.balance)}</Fragment>
            ))}
          </ul>
          <ul className="mt-2 grid gap-1 border-t border-sand pt-2">
            {cash.holds.map((h) => (
              <Fragment key={h.name}>{row(h.name, h.amount, true)}</Fragment>
            ))}
          </ul>
          <p className="mt-2 flex justify-between border-t border-sand pt-2 text-lg font-bold">
            <span>المتاح للتوزيع</span>
            <span>{money(String(cash.available))}</span>
          </p>
          <p className="mt-3 text-sm text-muted">
            لاستعمال الاحتياطي رحّل قيداً يدوياً من حساب <Num>{ACC.reserve}</Num> إلى <Num>{ACC.retained}</Num> بالمبلغ الذي صرفته. وحين يسحب شريك نصيبه أصدر إيصال صرف على حسابه الجاري.
          </p>
        </Card>
        <Card title="التوزيعات السابقة">
          {!history.length && <p className="text-muted">لم يُنفّذ أي توزيع بعد.</p>}
          <ul className="divide-y divide-sand">
            {history.map((h) => (
              <li key={h.id} className="py-2">
                <b>
                  {fmtDate(h.periodEnd)}: {h.distributedBase.lt(0) ? "خسارة" : "وُزّع"} {money(String(h.distributedBase))}
                </b>
                <p className="text-sm text-muted">
                  صافي الفترة {money(String(h.netBase))}
                  {!h.reserveBase.isZero() && `، احتياطي ${money(String(h.reserveBase))}`}
                </p>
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
