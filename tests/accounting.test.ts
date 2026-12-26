import { beforeAll, beforeEach, expect, test } from "vitest";
import { ACC, createVoucher, issueInvoice, manualEntry, receiveInvoice, reverseEntry, settle, settlementPreview, settleSearchFee, splitShares, trialBalance } from "@/server/accounting";
import { D, db } from "@/server/db";
import { setSetting } from "@/server/settings";
import { tripoliToday } from "@/lib/format";
import { addRequest, reset, world, type World } from "./fixtures";

let w: World;
let cash: string;
const today = tripoliToday();
const bal = async (code: string) => (await trialBalance()).find((a) => a.code === code)!.balance.toNumber();
async function balanced() {
  const s = await db.journalLine.aggregate({ _sum: { debitBase: true, creditBase: true } });
  expect(String(s._sum.debitBase)).toBe(String(s._sum.creditBase));
}
beforeAll(async () => {});
beforeEach(async () => {
  await reset();
  w = await world();
  cash = (await db.account.findUniqueOrThrow({ where: { code: "1110" } })).id;
});

test("القيد غير المتوازن مرفوض في الكود وفي قاعدة البيانات", async () => {
  const lines = [{ code: "5200", debit: "100" }, { code: "1110", credit: "99.999" }];
  await expect(manualEntry(w.admin.id, { date: today, description: "x", lines })).rejects.toThrow("غير متوازن");
  const acc = (await db.account.findUniqueOrThrow({ where: { code: "5200" } })).id;
  const line = (d: number, c: number) => ({ accountId: d ? acc : cash, currency: "LYD", fxRateSnapshot: 1, debit: d, credit: c, debitBase: d, creditBase: c });
  let next = 9001;
  const raw = (rows: ReturnType<typeof line>[]) => db.journalEntry.create({ data: { number: next++, date: new Date(today), description: "x", source: "manual", createdById: w.admin.id, lines: { create: rows } } });
  await expect(raw([line(100, 0), line(0, 90)])).rejects.toThrow(/UNBALANCED_ENTRY/);
  await expect(raw([])).rejects.toThrow(/UNBALANCED_ENTRY/);
  const ok = await raw([line(100, 0), line(0, 100)]);
  await expect(db.journalLine.deleteMany({ where: { entryId: ok.id } })).rejects.toThrow(/IMMUTABLE_RECORD/);
});

test("كسور التقريب في العملات لا تكسر التوازن", async () => {
  await db.currency.update({ where: { code: "USD" }, data: { rateToBase: "6.123457" } });
  await manualEntry(w.admin.id, { date: today, description: "x", lines: [{ code: "5200", currency: "USD", debit: "33.333" }, { code: "5300", currency: "USD", debit: "33.333" }, { code: "5400", currency: "USD", debit: "33.334" }, { code: "1110", currency: "USD", credit: "100" }] });
  await balanced();
});

test("دورة كاملة: أمانة تُخصم آلياً، ثم احتياطي و50/50 وإقفال", async () => {
  await setSetting("features", { periodClosing: true });
  const r = await addRequest(w);
  const fee = await issueInvoice(w.admin.id, { type: "search_fee", requestId: r.id, amount: "200", currency: "LYD" });
  await receiveInvoice(w.admin.id, { invoiceId: fee.id, amount: "200", cashAccountId: cash, date: today });
  expect(await bal(ACC.searchFees)).toBe(200);
  const before = await settlementPreview(today);
  expect([before.net.toNumber(), before.cash.total.toNumber(), before.cash.available.toNumber()]).toEqual([0, 200, 0]);

  await expect(issueInvoice(w.admin.id, { type: "commission", requestId: r.id, dealAmount: "300000", pct: "3.5", currency: "LYD" })).rejects.toThrow("بين 1% و3%");
  // مثال صاحب المشروع: عمولة 8,400 ناقص دفعة 5,000 ناقص أمانة 200 = 3,200
  const com = await issueInvoice(w.admin.id, { type: "commission", requestId: r.id, dealAmount: "420000", pct: "2", currency: "LYD" });
  expect([com.amount.toNumber(), com.paid.toNumber(), com.status]).toEqual([8400, 200, "partial"]);
  expect(await bal(ACC.searchFees)).toBe(0);
  await expect(settleSearchFee(w.admin.id, { invoiceId: fee.id, action: "recognized" })).rejects.toThrow("من قبل");
  await receiveInvoice(w.admin.id, { invoiceId: com.id, amount: "5000", cashAccountId: cash, date: today });
  expect(await bal(ACC.receivable)).toBe(3200);
  await expect(receiveInvoice(w.admin.id, { invoiceId: com.id, amount: "3201", cashAccountId: cash, date: today })).rejects.toThrow("أكبر من المتبقي");
  await receiveInvoice(w.admin.id, { invoiceId: com.id, amount: "3200", cashAccountId: cash, date: today });
  const rent = (await db.account.findUniqueOrThrow({ where: { code: "5400" } })).id;
  await createVoucher(w.admin.id, { kind: "payment", date: today, party: "المالك", description: "إيجار", amount: "999.999", currency: "LYD", cashAccountId: cash, counterAccountId: rent });
  await balanced();

  // الصافي 7400.001، والاحتياطي 20% منه 1480، والباقي 5920.001
  const s = await settle(w.admin.id, today);
  expect([s.netBase, s.reserveBase, s.distributedBase].map(String)).toEqual(["7400.001", "1480", "5920.001"]);
  const [a, h] = [await bal("3210"), await bal("3220")];
  expect(new D(a).add(h).toString()).toBe("5920.001");
  expect(Math.abs(a - h)).toBeLessThanOrEqual(0.0011);
  expect([await bal(ACC.reserve), await bal(ACC.retained), await bal("4100"), await bal("1200")]).toEqual([1480, 0, 0, 0]);
  await balanced();
  await expect(manualEntry(w.admin.id, { date: today, description: "x", lines: [{ code: "5200", debit: "1" }, { code: "1110", credit: "1" }] })).rejects.toThrow("مقفلة");
});

test("لا يُوزّع أكثر من الكاش الفعلي، والباقي يبقى للتوزيع التالي", async () => {
  await setSetting("finance", { reservePct: "20" });
  const r = await addRequest(w);
  const com = await issueInvoice(w.admin.id, { type: "commission", requestId: r.id, dealAmount: "500000", pct: "2", currency: "LYD" });
  // ربح دفتري 10,000 بلا أي نقد
  let p = await settlementPreview(today);
  expect([p.net, p.reserve, p.pool, p.cash.available].map(Number)).toEqual([10000, 2000, 8000, 0]);
  await expect(settle(w.admin.id, today)).rejects.toThrow("لا يوجد كاش");

  await receiveInvoice(w.admin.id, { invoiceId: com.id, amount: "3000", cashAccountId: cash, date: today });
  // أمانة عميل آخر في الخزينة ليست للشريكين
  const other = await addRequest(w, { phone: "0921234568" });
  const fee = await issueInvoice(w.admin.id, { type: "search_fee", requestId: other.id, amount: "500", currency: "LYD" });
  await receiveInvoice(w.admin.id, { invoiceId: fee.id, amount: "500", cashAccountId: cash, date: today });
  // 3,500 ناقص أمانة 500 ناقص احتياطي هذا التوزيع 2,000
  p = await settlementPreview(today);
  expect([p.cash.total, p.cash.available, p.amount].map(Number)).toEqual([3500, 1000, 1000]);
  await expect(settle(w.admin.id, today, "1000.001")).rejects.toThrow("أكبر من الكاش الفعلي");
  await settle(w.admin.id, today, "600");
  expect([await bal("3210"), await bal("3220"), await bal(ACC.reserve), await bal(ACC.retained)]).toEqual([300, 300, 2000, 7400]);
  await balanced();

  // ما وُزّع ولم يُسحب والاحتياطي محجوزان، فلا يُوزّع الكاش نفسه مرتين: 3,500 ناقص 500 و2,000 و600
  p = await settlementPreview(today);
  expect([p.net, p.pool, p.cash.available].map(Number)).toEqual([0, 7400, 400]);
  await receiveInvoice(w.admin.id, { invoiceId: com.id, amount: "7000", cashAccountId: cash, date: today });
  await settle(w.admin.id, today);
  expect([await bal("3210"), await bal(ACC.retained), await bal(ACC.reserve)]).toEqual([4000, 0, 2000]);
  expect(Number((await settlementPreview(today)).cash.available)).toBe(0);
  await balanced();
  await expect(settle(w.admin.id, today)).rejects.toThrow("لا توجد أرباح");
  // قاعدة البيانات ترفض التجاوز أيضاً
  const s = await db.settlement.findFirstOrThrow();
  await expect(db.settlement.update({ where: { id: s.id }, data: { distributedBase: 999999 } })).rejects.toThrow(/settlements_within_cash/);
});

test("حصة المكتب الشريك تُخصم من العمولة قبل الصافي", async () => {
  const r = await addRequest(w);
  const deal = { type: "commission", requestId: r.id, dealAmount: "400000", pct: "2", currency: "LYD" } as const;
  await expect(issueInvoice(w.admin.id, { ...deal, partnerShare: "8001", partnerOfficeId: w.o1.id })).rejects.toThrow("أكبر من العمولة");
  await expect(issueInvoice(w.admin.id, { ...deal, partnerShare: "3000" })).rejects.toThrow("اختر المكتب");
  const com = await issueInvoice(w.admin.id, { ...deal, partnerShare: "3000", partnerOfficeId: w.o1.id });
  expect(com.partnerAgencyCommissionShare.toNumber()).toBe(3000);
  await receiveInvoice(w.admin.id, { invoiceId: com.id, amount: "8000", cashAccountId: cash, date: today });
  const p = await settlementPreview(today);
  // 8,000 ناقص 3,000 = 5,000، والاحتياطي 1,000، والباقي 4,000 مناصفة
  expect([p.net, p.reserve, p.pool, p.cash.available].map(Number)).toEqual([5000, 1000, 4000, 4000]);
  expect(p.shares.map((s) => s.amount.toNumber())).toEqual([2000, 2000]);
  expect(await bal(ACC.partnerPayable)).toBe(3000);
  await balanced();
});

test("عمولة الإيجار بعدد الأشهر، وعكس الفاتورة يعيد الأمانة", async () => {
  const r = await addRequest(w, { purpose: "rent", budgetMax: "3000" });
  const fee = await issueInvoice(w.admin.id, { type: "search_fee", requestId: r.id, amount: "100", currency: "LYD" });
  await receiveInvoice(w.admin.id, { invoiceId: fee.id, amount: "100", cashAccountId: cash, date: today });
  const com = await issueInvoice(w.admin.id, { type: "commission", requestId: r.id, dealAmount: "3000", months: "0.5", currency: "LYD" });
  expect([com.amount, com.paid].map(Number)).toEqual([1500, 100]);
  await reverseEntry(w.admin.id, com.entryId);
  expect(await db.invoice.findUniqueOrThrow({ where: { id: fee.id } })).toMatchObject({ feeState: "held", appliedToId: null });
  expect((await db.invoice.findUniqueOrThrow({ where: { id: com.id } })).status).toBe("void");
  expect([await bal(ACC.searchFees), await bal(ACC.receivable), await bal(ACC.commission)]).toEqual([100, 0, 0]);
  // فاتورة صحيحة بعدها تخصم الأمانة من جديد
  const again = await issueInvoice(w.admin.id, { type: "commission", requestId: r.id, dealAmount: "2800", months: "1", currency: "LYD" });
  expect([again.amount, again.paid].map(Number)).toEqual([2800, 100]);
  await balanced();
});

test("أمانة اتُفق على عدم خصمها تبقى حتى تُحوّل إلى إيراد رسوم بحث", async () => {
  const r = await addRequest(w);
  const fee = await issueInvoice(w.admin.id, { type: "search_fee", requestId: r.id, amount: "200", currency: "LYD", deductFromCommission: false });
  await receiveInvoice(w.admin.id, { invoiceId: fee.id, amount: "200", cashAccountId: cash, date: today });
  const com = await issueInvoice(w.admin.id, { type: "commission", requestId: r.id, dealAmount: "100000", pct: "2", currency: "LYD" });
  expect(com.paid.toNumber()).toBe(0);
  await settleSearchFee(w.admin.id, { invoiceId: fee.id, action: "recognized" });
  expect([await bal(ACC.searchFees), await bal(ACC.feeRevenue)]).toEqual([0, 200]);
  await balanced();
});

test("الخسارة تُقسم أيضاً على الشريكين", async () => {
  await manualEntry(w.admin.id, { date: today, description: "إعلان", lines: [{ code: "5200", debit: "500" }, { code: "1110", credit: "500" }] });
  await settle(w.admin.id, today);
  expect(await bal("3210")).toBe(-250);
  expect(await bal("3220")).toBe(-250);
});

test("تغير سعر الصرف بين الفاتورة والتحصيل يذهب إلى فروق العملة", async () => {
  const r = await addRequest(w);
  const com = await issueInvoice(w.admin.id, { type: "commission", requestId: r.id, dealAmount: "100000", pct: "1", currency: "USD" });
  await db.currency.update({ where: { code: "USD" }, data: { rateToBase: 7 } });
  await receiveInvoice(w.admin.id, { invoiceId: com.id, amount: "1000", cashAccountId: cash, date: today });
  expect(await bal("1110")).toBe(7000);
  expect(await bal(ACC.receivable)).toBe(0);
  expect(await bal(ACC.fxGain)).toBe(1000);
  expect((await db.invoice.findUniqueOrThrow({ where: { id: com.id } })).fxRateSnapshot.toNumber()).toBe(6);
  await balanced();
});

test("إعادة رسوم البحث وعكس القيود", async () => {
  const r = await addRequest(w);
  const fee = await issueInvoice(w.admin.id, { type: "search_fee", requestId: r.id, amount: "150", currency: "LYD" });
  await expect(settleSearchFee(w.admin.id, { invoiceId: fee.id, action: "refunded", cashAccountId: cash })).rejects.toThrow("حصّل الرسوم");
  const v = await receiveInvoice(w.admin.id, { invoiceId: fee.id, amount: "150", cashAccountId: cash, date: today });
  await expect(reverseEntry(w.admin.id, fee.entryId)).rejects.toThrow("اعكس إيصالات");
  await reverseEntry(w.admin.id, v.entryId);
  await expect(reverseEntry(w.admin.id, v.entryId)).rejects.toThrow("معكوس");
  expect((await db.invoice.findUniqueOrThrow({ where: { id: fee.id } })).status).toBe("issued");
  await receiveInvoice(w.admin.id, { invoiceId: fee.id, amount: "150", cashAccountId: cash, date: today });
  await settleSearchFee(w.admin.id, { invoiceId: fee.id, action: "refunded", cashAccountId: cash });
  expect([await bal("1110"), await bal(ACC.searchFees), await bal(ACC.receivable)]).toEqual([0, 0, 0]);
  await balanced();
});

test("توزيع الحصص يطابق الصافي تماماً", () => {
  const p = [{ id: "a", percent: new D(50) }, { id: "h", percent: new D(50) }];
  for (const n of ["0.001", "1.005", "-7.777", "123456.789"]) expect(splitShares(new D(n), p).reduce((s, x) => s.add(x.amount), new D(0)).toString()).toBe(n);
  expect(() => splitShares(new D(1), [{ id: "a", percent: new D(50) }])).toThrow("100%");
});
