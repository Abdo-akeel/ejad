import { undoEntry } from "@/app/actions/admin";
import { ActionForm } from "@/components/form";
import { JournalForm } from "@/components/journal-form";
import { Drawer } from "@/components/motion";
import { PAGE, Pager, pageOf, type Query } from "@/components/pager";
import { Badge, Empty, Num, PageHead } from "@/components/ui";
import { requireRole } from "@/server/auth";
import { db } from "@/server/db";
import { refs } from "@/server/refs";
import { fmtDate, money, tripoliToday } from "@/lib/format";
import { ENTRY_SOURCE } from "@/lib/labels";

export default async function Journal({ searchParams }: { searchParams: Promise<Query> }) {
  await requireRole("admin");
  const q = await searchParams;
  const page = pageOf(q);
  const [rows, total, accounts, { currencies }] = await Promise.all([
    db.journalEntry.findMany({ orderBy: { number: "desc" }, skip: (page - 1) * PAGE, take: PAGE, include: { createdBy: { select: { name: true } }, reversedBy: { select: { number: true } }, lines: { include: { account: { select: { code: true, name: true } } }, orderBy: { debitBase: "desc" } } } }),
    db.journalEntry.count(),
    db.account.findMany({ where: { postable: true, active: true }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
    refs(),
  ]);
  const fixed = ["reversal", "settlement", "search_fee"];
  return (
    <>
      <PageHead title="القيود" sub="القيد لا يُعدّل ولا يُحذف. التصحيح بقيد عكسي.">
        <Drawer trigger="قيد يدوي" title="قيد يدوي" className="btn btn-primary">
          <JournalForm accounts={accounts.map((a) => ({ value: a.id, label: `${a.code} ${a.name}` }))} currencies={currencies} today={tripoliToday()} />
        </Drawer>
      </PageHead>
      {!rows.length && <Empty title="لا قيود بعد">الفواتير والإيصالات تُنشئ قيودها تلقائياً.</Empty>}
      <ul className="grid gap-4">
        {rows.map((e) => (
          <li key={e.id} className="card p-4!">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <b>
                  <Num>#{e.number}</Num> {e.description}
                </b>
                <p className="text-sm text-muted">
                  {fmtDate(e.date)}، {ENTRY_SOURCE[e.source]}، {e.createdBy.name}
                </p>
              </div>
              {e.reversedBy ? (
                <Badge tone="plain">
                  عُكس بالقيد <Num>#{e.reversedBy.number}</Num>
                </Badge>
              ) : (
                !fixed.includes(e.source) && <ActionForm action={undoEntry.bind(null, e.id)} submit="عكس القيد" confirm="تأكيد العكس" pendingText="…" tone="btn-ghost" small className="grid gap-2" />
              )}
            </div>
            <ul className="mt-2 grid gap-1 border-t border-sand pt-2 text-sm">
              {e.lines.map((l) => {
                const debit = l.debitBase.gt(0);
                const amount = String(debit ? l.debit : l.credit);
                const base = String(debit ? l.debitBase : l.creditBase);
                return (
                  <li key={l.id} className={`flex flex-wrap justify-between gap-x-3 ${debit ? "" : "ps-6"}`}>
                    <span>
                      {debit ? "من" : "إلى"} <Num>{l.account.code}</Num> {l.account.name}
                    </span>
                    <span>
                      {money(amount, l.currency)}
                      {l.currency !== "LYD" && <span className="text-muted"> = {money(base)}</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>
      <Pager q={q} page={page} total={total} />
    </>
  );
}
