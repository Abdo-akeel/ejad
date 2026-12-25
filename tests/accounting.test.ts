import { beforeAll, beforeEach, expect, test } from "vitest";
import { ACC, createVoucher, issueInvoice, manualEntry, receiveInvoice, reverseEntry, settle, settlementPreview, settleSearchFee, splitShares, trialBalance } from "@/server/accounting";
import { D, db } from "@/server/db";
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
  const raw = (rows: ReturnType<typeof line>[]) => db.journalEntry.create({ data: { date: new Date(today), description: "x", source: "manual", createdById: w.admin.id, lines: { create: rows } } });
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

test("دورة كاملة: رسوم أمانة، عمولة، خصم، ثم 50/50", async () => {
  const r = await addRequest(w);
  const fee = await issueInvoice(w.admin.id, { type: "search_fee", requestId: r.id, amount: "200", currency: "LYD" });
  await receiveInvoice(w.admin.id, { invoiceId: fee.id, amount: "200", cashAccountId: cash, date: today });
  expect(await bal(ACC.searchFees)).toBe(200);
  expect((await settlementPreview(today)).net.toNumber()).toBe(0);

  await expect(issueInvoice(w.admin.id, { type: "commission", requestId: r.id, dealAmount: "300000", pct: "3.5", currency: "LYD" })).rejects.toThrow("بين 1% و3%");
  const com = await issueInvoice(w.admin.id, { type: "commission", requestId: r.id, dealAmount: "300000", pct: "2", currency: "LYD" });
  expect(com.amount.toNumber()).toBe(6000);
  await settleSearchFee(w.admin.id, { invoiceId: fee.id, action: "deducted" });
  await expect(settleSearchFee(w.admin.id, { invoiceId: fee.id, action: "recognized" })).rejects.toThrow("من قبل");
  await expect(receiveInvoice(w.admin.id, { invoiceId: com.id, amount: "5801", cashAccountId: cash, date: today })).rejects.toThrow("أكبر من المتبقي");
  await receiveInvoice(w.admin.id, { invoiceId: com.id, amount: "5800", cashAccountId: cash, date: today });
  expect((await db.invoice.findUniqueOrThrow({ where: { id: com.id } })).status).toBe("paid");
  const rent = (await db.account.findUniqueOrThrow({ where: { code: "5400" } })).id;
  await createVoucher(w.admin.id, { kind: "payment", date: today, party: "المالك", description: "إيجار", amount: "999.999", currency: "LYD", cashAccountId: cash, counterAccountId: rent });
  await balanced();

  const s = await settle(w.admin.id, today);
  expect(s.netBase.toString()).toBe("5000.001");
  const [a, h] = [await bal("3210"), await bal("3220")];
  expect(new D(a).add(h).toString()).toBe("5000.001");
  expect(Math.abs(a - h)).toBeLessThanOrEqual(0.0011);
  expect(await bal("4100")).toBe(0);
  expect(await bal("1200")).toBe(0);
  await balanced();
  await expect(manualEntry(w.admin.id, { date: today, description: "x", lines: [{ code: "5200", debit: "1" }, { code: "1110", credit: "1" }] })).rejects.toThrow("مقفلة");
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
