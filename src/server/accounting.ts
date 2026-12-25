import "server-only";
import { D, db, UserError, type Dec, type Tx } from "./db";
import { audit } from "./audit";
import { rateOf } from "./settings";
import { tripoliToday } from "@/lib/format";
import type { EntrySource } from "@/generated/prisma/enums";

/** أكواد الحسابات التي يعتمد عليها النظام (الشجرة في prisma/seed.ts) */
export const ACC = { receivable: "1200", searchFees: "2100", commission: "4100", feeRevenue: "4200", fxGain: "4900", fxLoss: "5900" } as const;

export type LineInput = { accountId?: string; code?: string; currency?: string; fx?: Dec | string | number; debit?: Dec | string | number; credit?: Dec | string | number; memo?: string };
type EntryInput = { date: string; description: string; source: EntrySource; userId: string; lines: LineInput[]; reversalOfId?: string };

const ZERO = new D(0);
const r3 = (x: Dec) => x.toDecimalPlaces(3, D.ROUND_HALF_UP);
export const parseAmount = (v: string | number) => {
  let d: Dec;
  try {
    d = new D(v);
  } catch {
    throw new UserError("المبلغ غير صالح.");
  }
  if (!d.isFinite() || d.lte(0)) throw new UserError("المبلغ يجب أن يكون أكبر من صفر.");
  if (d.decimalPlaces() > 3) throw new UserError("المبلغ يقبل ثلاث خانات عشرية على الأكثر.");
  if (d.gte(1e12)) throw new UserError("المبلغ كبير جداً.");
  return d;
};
const day = (s: string) => {
  const d = new Date(`${s}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(d.getTime())) throw new UserError("التاريخ غير صالح.");
  return d;
};

/** يمنع تداخل ترحيل قيد مع إقفال فترة */
const lock = (tx: Tx) => tx.$executeRaw`SELECT pg_advisory_xact_lock(4201)`;
export const inTx = <T>(fn: (tx: Tx) => Promise<T>) => db.$transaction(fn, { timeout: 20000 });

/** المدخل الوحيد لإنشاء القيود. يرفض أي قيد لا يتساوى فيه المدين والدائن */
export async function postEntry(tx: Tx, e: EntryInput) {
  await lock(tx);
  const date = day(e.date);
  if (e.date > tripoliToday()) throw new UserError("لا يمكن ترحيل قيد بتاريخ مستقبلي.");
  const closed = await tx.settlement.findFirst({ orderBy: { periodEnd: "desc" } });
  if (closed && date <= closed.periodEnd) throw new UserError("هذه الفترة مقفلة بعد توزيع أرباحها. استخدم تاريخاً أحدث.");
  if (!e.description.trim()) throw new UserError("اكتب وصف القيد.");

  const lines: { accountId: string; currency: string; fxRateSnapshot: Dec; debit: Dec; credit: Dec; debitBase: Dec; creditBase: Dec; memo?: string }[] = [];
  for (const l of e.lines) {
    const account = await tx.account.findFirst({ where: l.accountId ? { id: l.accountId } : { code: l.code } });
    if (!account?.postable || !account.active) throw new UserError("الحساب غير متاح للترحيل.");
    const currency = l.currency ?? "LYD";
    const fx = l.fx != null ? new D(l.fx) : await rateOf(currency, tx);
    const debit = new D(l.debit ?? 0);
    const credit = new D(l.credit ?? 0);
    if (debit.lt(0) || credit.lt(0) || (debit.gt(0) && credit.gt(0)) || (debit.isZero() && credit.isZero())) throw new UserError("كل سطر يحمل مبلغاً مديناً أو دائناً، لا الاثنين.");
    lines.push({ accountId: account.id, currency, fxRateSnapshot: fx, debit, credit, debitBase: r3(debit.mul(fx)), creditBase: r3(credit.mul(fx)), memo: l.memo });
  }
  if (lines.length < 2) throw new UserError("القيد يحتاج سطرين على الأقل.");

  const sum = (k: "debit" | "credit" | "debitBase" | "creditBase") => lines.reduce((s, l) => s.add(l[k]), ZERO);
  let diff = sum("debitBase").sub(sum("creditBase"));
  // كسور التقريب فقط: القيد متوازن بعملته الأصلية وبسعر واحد، والفرق أجزاء من الدرهم
  const single = lines.every((l) => l.currency === lines[0].currency && l.fxRateSnapshot.eq(lines[0].fxRateSnapshot));
  if (!diff.isZero() && single && sum("debit").eq(sum("credit"))) {
    const side = diff.gt(0) ? "creditBase" : "debitBase";
    const target = lines.filter((l) => l[side].gt(0)).sort((a, b) => b[side].cmp(a[side]))[0];
    target[side] = target[side].add(diff.abs());
    diff = ZERO;
  }
  if (!diff.isZero()) throw new UserError(`القيد غير متوازن: الفرق ${diff.abs()} د.ل بين المدين والدائن.`);

  return tx.journalEntry.create({
    data: { date, description: e.description.trim(), source: e.source, createdById: e.userId, reversalOfId: e.reversalOfId, lines: { create: lines } },
  });
}

/** سطر فرق العملة عندما يختلف سعر الصرف بين الفاتورة والتحصيل */
function fxLine(diff: Dec): LineInput[] {
  if (diff.isZero()) return [];
  return [diff.gt(0) ? { code: ACC.fxGain, credit: diff, memo: "ربح فرق عملة" } : { code: ACC.fxLoss, debit: diff.abs(), memo: "خسارة فرق عملة" }];
}

export const manualEntry = (userId: string, i: { date: string; description: string; lines: LineInput[] }) =>
  inTx(async (tx) => {
    const e = await postEntry(tx, { ...i, source: "manual", userId });
    await audit(userId, "entry.create", "journal_entry", e.id, undefined, tx);
    return e;
  });

export const issueInvoice = (
  userId: string,
  i: { type: "search_fee"; requestId: string; amount: string; currency: string } | { type: "commission"; requestId: string; dealAmount: string; pct: string; currency: string },
) =>
  inTx(async (tx) => {
    const req = await tx.buyerRequest.findUniqueOrThrow({ where: { id: i.requestId }, include: { buyer: true } });
    const fx = await rateOf(i.currency, tx);
    let amount: Dec;
    let dealAmount: Dec | undefined;
    let commissionPct: Dec | undefined;
    if (i.type === "commission") {
      dealAmount = parseAmount(i.dealAmount);
      commissionPct = parseAmount(i.pct);
      if (commissionPct.lt(1) || commissionPct.gt(3)) throw new UserError("العمولة بين 1% و3%.");
      if (await tx.invoice.findFirst({ where: { requestId: req.id, type: "commission", status: { not: "void" } } })) throw new UserError("لهذا الطلب فاتورة عمولة قائمة.");
      amount = r3(dealAmount.mul(commissionPct).div(100));
    } else amount = parseAmount(i.amount);
    const description = i.type === "commission" ? `عمولة ${commissionPct}% عن الطلب ${req.trackingCode}` : `رسوم بحث للطلب ${req.trackingCode}`;
    const entry = await postEntry(tx, {
      date: tripoliToday(),
      description,
      source: "invoice",
      userId,
      lines: [
        { code: ACC.receivable, currency: i.currency, fx, debit: amount },
        { code: i.type === "commission" ? ACC.commission : ACC.searchFees, currency: i.currency, fx, credit: amount },
      ],
    });
    const inv = await tx.invoice.create({
      data: { type: i.type, requestId: req.id, description, dealAmount, commissionPct, amount, currency: i.currency, fxRateSnapshot: fx, feeState: i.type === "search_fee" ? "held" : null, entryId: entry.id },
    });
    await audit(userId, "invoice.issue", "invoice", inv.id, { amount: amount.toString(), currency: i.currency }, tx);
    return inv;
  });

async function lockInvoice(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM invoices WHERE id = ${id} FOR UPDATE`;
  return tx.invoice.findUniqueOrThrow({ where: { id }, include: { request: { include: { buyer: true } } } });
}
const statusFor = (paid: Dec, amount: Dec) => (paid.isZero() ? "issued" : paid.gte(amount) ? "paid" : "partial") as "issued" | "paid" | "partial";

export const receiveInvoice = (userId: string, i: { invoiceId: string; amount: string; cashAccountId: string; date: string }) =>
  inTx(async (tx) => {
    const inv = await lockInvoice(tx, i.invoiceId);
    if (inv.status === "void" || inv.status === "paid") throw new UserError("الفاتورة مدفوعة أو ملغاة.");
    const amount = parseAmount(i.amount);
    if (amount.gt(inv.amount.sub(inv.paid))) throw new UserError("المبلغ أكبر من المتبقي على الفاتورة.");
    const cash = await tx.account.findUniqueOrThrow({ where: { id: i.cashAccountId } });
    if (!cash.isCash) throw new UserError("اختر حساب خزينة أو مصرف.");
    const ar = await tx.account.findUniqueOrThrow({ where: { code: ACC.receivable } });
    const fx = await rateOf(inv.currency, tx);
    const diff = r3(amount.mul(fx)).sub(r3(amount.mul(inv.fxRateSnapshot)));
    const description = `تحصيل فاتورة رقم ${inv.number}: ${inv.description}`;
    const entry = await postEntry(tx, {
      date: i.date,
      description,
      source: "receipt",
      userId,
      lines: [
        { accountId: cash.id, currency: inv.currency, fx, debit: amount },
        { accountId: ar.id, currency: inv.currency, fx: inv.fxRateSnapshot, credit: amount },
        ...fxLine(diff),
      ],
    });
    const paid = inv.paid.add(amount);
    await tx.invoice.update({ where: { id: inv.id }, data: { paid, status: statusFor(paid, inv.amount) } });
    const v = await tx.voucher.create({
      data: { kind: "receipt", date: day(i.date), party: inv.request.buyer.name, description, amount, currency: inv.currency, fxRateSnapshot: fx, cashAccountId: cash.id, counterAccountId: ar.id, invoiceId: inv.id, entryId: entry.id },
    });
    await audit(userId, "voucher.receipt", "voucher", v.id, undefined, tx);
    return v;
  });

/** إيصال قبض أو صرف عام غير مرتبط بفاتورة */
export const createVoucher = (userId: string, i: { kind: "receipt" | "payment"; date: string; party: string; description: string; amount: string; currency: string; cashAccountId: string; counterAccountId: string }) =>
  inTx(async (tx) => {
    const amount = parseAmount(i.amount);
    const fx = await rateOf(i.currency, tx);
    const cash = await tx.account.findUniqueOrThrow({ where: { id: i.cashAccountId } });
    const counter = await tx.account.findUniqueOrThrow({ where: { id: i.counterAccountId } });
    if (!cash.isCash) throw new UserError("اختر حساب خزينة أو مصرف.");
    if (cash.id === counter.id) throw new UserError("اختر حساباً مقابلاً مختلفاً.");
    if (([ACC.receivable, ACC.searchFees] as string[]).includes(counter.code)) throw new UserError("هذا الحساب يتحرك من شاشة الفواتير فقط.");
    if (!i.party.trim()) throw new UserError("اكتب اسم الطرف.");
    const inn = i.kind === "receipt";
    const entry = await postEntry(tx, {
      date: i.date,
      description: i.description,
      source: i.kind,
      userId,
      lines: [
        { accountId: cash.id, currency: i.currency, fx, [inn ? "debit" : "credit"]: amount },
        { accountId: counter.id, currency: i.currency, fx, [inn ? "credit" : "debit"]: amount },
      ],
    });
    const v = await tx.voucher.create({
      data: { kind: i.kind, date: day(i.date), party: i.party.trim(), description: i.description.trim(), amount, currency: i.currency, fxRateSnapshot: fx, cashAccountId: cash.id, counterAccountId: counter.id, entryId: entry.id },
    });
    await audit(userId, `voucher.${i.kind}`, "voucher", v.id, undefined, tx);
    return v;
  });

/** رسوم البحث المدفوعة أمانة: تُخصم من العمولة، أو تُعاد للعميل، أو تُثبّت إيراداً */
export const settleSearchFee = (userId: string, i: { invoiceId: string; action: "deducted" | "refunded" | "recognized"; cashAccountId?: string }) =>
  inTx(async (tx) => {
    const fee = await lockInvoice(tx, i.invoiceId);
    if (fee.type !== "search_fee" || fee.feeState !== "held") throw new UserError("هذه الرسوم سُوّيت من قبل.");
    if (fee.status !== "paid") throw new UserError("حصّل الرسوم كاملة قبل تسويتها.");
    const { amount, currency, fxRateSnapshot: fx0 } = fee;
    const debit: LineInput = { code: ACC.searchFees, currency, fx: fx0, debit: amount };
    const post = (description: string, source: EntrySource, lines: LineInput[]) => postEntry(tx, { date: tripoliToday(), description, source, userId, lines });

    if (i.action === "recognized") await post(`تثبيت رسوم البحث إيراداً: فاتورة ${fee.number}`, "search_fee", [debit, { code: ACC.feeRevenue, currency, fx: fx0, credit: amount }]);
    else if (i.action === "deducted") {
      const com = await tx.invoice.findFirst({ where: { requestId: fee.requestId, type: "commission", status: { in: ["issued", "partial"] } } });
      if (!com) throw new UserError("أصدر فاتورة العمولة أولاً ثم اخصم الرسوم منها.");
      const c = await lockInvoice(tx, com.id);
      if (c.currency !== currency) throw new UserError("عملة العمولة تختلف عن عملة الرسوم. أعد الرسوم للعميل بدلاً من خصمها.");
      if (amount.gt(c.amount.sub(c.paid))) throw new UserError("الرسوم أكبر من المتبقي على العمولة.");
      const diff = r3(amount.mul(fx0)).sub(r3(amount.mul(c.fxRateSnapshot)));
      await post(`خصم رسوم البحث من العمولة: فاتورة ${c.number}`, "search_fee", [debit, { code: ACC.receivable, currency, fx: c.fxRateSnapshot, credit: amount }, ...fxLine(diff)]);
      const paid = c.paid.add(amount);
      await tx.invoice.update({ where: { id: c.id }, data: { paid, status: statusFor(paid, c.amount) } });
    } else {
      const cash = await tx.account.findUnique({ where: { id: i.cashAccountId ?? "" } });
      if (!cash?.isCash) throw new UserError("اختر الخزينة أو المصرف الذي تُعاد منه الرسوم.");
      const fx = await rateOf(currency, tx);
      const diff = r3(amount.mul(fx0)).sub(r3(amount.mul(fx)));
      const description = `إعادة رسوم البحث: فاتورة ${fee.number}`;
      const entry = await post(description, "payment", [debit, { accountId: cash.id, currency, fx, credit: amount }, ...fxLine(diff)]);
      const counter = await tx.account.findUniqueOrThrow({ where: { code: ACC.searchFees } });
      await tx.voucher.create({
        data: { kind: "payment", date: entry.date, party: fee.request.buyer.name, description, amount, currency, fxRateSnapshot: fx, cashAccountId: cash.id, counterAccountId: counter.id, invoiceId: fee.id, entryId: entry.id },
      });
    }
    await tx.invoice.update({ where: { id: fee.id }, data: { feeState: i.action } });
    await audit(userId, `search_fee.${i.action}`, "invoice", fee.id, undefined, tx);
  });

/** القيد لا يُحذف: يُعكس بقيد مقابل، مع إعادة حالة الفاتورة المرتبطة */
export const reverseEntry = (userId: string, entryId: string) =>
  inTx(async (tx) => {
    await lock(tx);
    const e = await tx.journalEntry.findUniqueOrThrow({ where: { id: entryId }, include: { lines: true, reversedBy: true, invoice: true, voucher: { include: { invoice: true } } } });
    if (e.reversedBy || e.source === "reversal") throw new UserError("هذا القيد معكوس من قبل.");
    if (e.source === "settlement" || e.source === "search_fee") throw new UserError("هذا النوع من القيود لا يُعكس. صحّحه بقيد يدوي.");
    if (e.invoice) {
      const inv = await lockInvoice(tx, e.invoice.id);
      if (!inv.paid.isZero()) throw new UserError("اعكس إيصالات الفاتورة أولاً.");
      await tx.invoice.update({ where: { id: inv.id }, data: { status: "void", feeState: null } });
    }
    if (e.voucher?.invoiceId) {
      if (e.voucher.kind === "payment") throw new UserError("إعادة الرسوم لا تُعكس. صحّحها بقيد يدوي.");
      const inv = await lockInvoice(tx, e.voucher.invoiceId);
      if (inv.type === "search_fee" && inv.feeState !== "held") throw new UserError("سُوّيت هذه الرسوم، فلا يمكن عكس تحصيلها.");
      const paid = inv.paid.sub(e.voucher.amount);
      await tx.invoice.update({ where: { id: inv.id }, data: { paid, status: statusFor(paid, inv.amount) } });
    }
    const rev = await postEntry(tx, {
      date: tripoliToday(),
      description: `عكس القيد رقم ${e.number}: ${e.description}`,
      source: "reversal",
      userId,
      reversalOfId: e.id,
      lines: e.lines.map((l) => ({ accountId: l.accountId, currency: l.currency, fx: l.fxRateSnapshot, debit: l.credit, credit: l.debit })),
    });
    await audit(userId, "entry.reverse", "journal_entry", e.id, undefined, tx);
    return rev;
  });

type Sum = { accountId: string; debit: Dec; credit: Dec };
async function plBalances(tx: Tx, until: Date) {
  const g = await tx.journalLine.groupBy({
    by: ["accountId"],
    where: { account: { type: { in: ["revenue", "expense"] } }, entry: { date: { lte: until } } },
    _sum: { debitBase: true, creditBase: true },
  });
  const accounts = await tx.account.findMany({ where: { id: { in: g.map((x) => x.accountId) } } });
  return g
    .map((x): Sum => ({ accountId: x.accountId, debit: x._sum.debitBase ?? ZERO, credit: x._sum.creditBase ?? ZERO }))
    .map((x) => ({ account: accounts.find((a) => a.id === x.accountId)!, balance: x.credit.sub(x.debit) }))
    .filter((x) => !x.balance.isZero())
    .sort((a, b) => a.account.code.localeCompare(b.account.code));
}

/** يقسم الصافي على الشركاء. الشريك الأخير يأخذ فرق التقريب ليبقى المجموع مطابقاً تماماً */
export function splitShares(net: Dec, partners: { id: string; percent: Dec }[]) {
  if (!partners.reduce((s, p) => s.add(p.percent), ZERO).eq(100)) throw new UserError("مجموع نسب الشركاء يجب أن يكون 100%.");
  let left = net;
  return partners.map((p, i) => {
    const amount = i === partners.length - 1 ? left : r3(net.mul(p.percent).div(100));
    left = left.sub(amount);
    return { partnerId: p.id, percent: p.percent, amount };
  });
}

export async function settlementPreview(periodEnd: string, tx: Tx = db) {
  const rows = await plBalances(tx, day(periodEnd));
  const net = rows.reduce((s, r) => s.add(r.balance), ZERO);
  const partners = await tx.partner.findMany({ orderBy: { name: "desc" } });
  const shares = splitShares(net, partners.map((p) => ({ id: p.id, percent: p.sharePercent })));
  return { rows, net, shares: shares.map((s) => ({ ...s, partner: partners.find((p) => p.id === s.partnerId)! })) };
}

export const settle = (userId: string, periodEnd: string) =>
  inTx(async (tx) => {
    await lock(tx);
    const { rows, net, shares } = await settlementPreview(periodEnd, tx);
    if (!rows.length) throw new UserError("لا توجد إيرادات أو مصروفات غير موزعة حتى هذا التاريخ.");
    const side = (accountId: string, v: Dec): LineInput => ({ accountId, currency: "LYD", fx: 1, ...(v.gt(0) ? { debit: v } : { credit: v.abs() }) });
    const lines = [...rows.map((r) => side(r.account.id, r.balance)), ...shares.filter((s) => !s.amount.isZero()).map((s) => side(s.partner.accountId, s.amount.neg()))];
    const entry = await postEntry(tx, { date: periodEnd, description: `توزيع صافي ${net.lt(0) ? "الخسارة" : "الربح"} حتى ${periodEnd}`, source: "settlement", userId, lines });
    const s = await tx.settlement.create({
      data: { periodEnd: day(periodEnd), netBase: net, entryId: entry.id, shares: { create: shares.map(({ partnerId, percent, amount }) => ({ partnerId, percent, amount })) } },
    });
    await audit(userId, "settlement.create", "settlement", s.id, { net: net.toString() }, tx);
    return s;
  });

/** أرصدة كل الحسابات بالدينار */
export async function trialBalance() {
  const [accounts, sums] = await Promise.all([
    db.account.findMany({ orderBy: { code: "asc" } }),
    db.journalLine.groupBy({ by: ["accountId"], _sum: { debitBase: true, creditBase: true } }),
  ]);
  return accounts.map((a) => {
    const s = sums.find((x) => x.accountId === a.id)?._sum;
    const debit = s?.debitBase ?? ZERO;
    const credit = s?.creditBase ?? ZERO;
    const normal = a.type === "asset" || a.type === "expense" ? debit.sub(credit) : credit.sub(debit);
    return { ...a, debit, credit, balance: normal };
  });
}

/** كشف حساب شريك برصيد متحرك */
export async function statement(accountId: string) {
  const lines = await db.journalLine.findMany({ where: { accountId }, include: { entry: true }, orderBy: [{ entry: { date: "asc" } }, { entry: { number: "asc" } }] });
  let balance = ZERO;
  return lines.map((l) => {
    balance = balance.add(l.creditBase).sub(l.debitBase);
    return { id: l.id, date: l.entry.date, number: l.entry.number, description: l.entry.description, debit: l.debitBase, credit: l.creditBase, balance };
  });
}
