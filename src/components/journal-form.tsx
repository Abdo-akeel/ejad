"use client";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { addEntry } from "@/app/actions/admin";
import { currencyUnit, toLatinDigits } from "@/lib/format";
import type { Refs } from "@/server/refs";
import { CurrencyPick } from "./fields";
import { ActionForm } from "./form";
import { Field, Num, Select } from "./ui";

type Line = { key: number; accountId: string; debit: string; credit: string };
const clean = (s: string) => toLatinDigits(s).replace(/[,،\s]/g, "");
/** جمع بالدرهم كأعداد صحيحة، بلا كسور عائمة */
const mills = (s: string) => {
  const m = /^(\d+)(?:\.(\d{0,3}))?$/.exec(clean(s));
  return m ? BigInt(m[1]) * 1000n + BigInt((m[2] ?? "").padEnd(3, "0")) : 0n;
};
const show = (v: bigint) => `${(v / 1000n).toLocaleString("en-US")}${v % 1000n ? `.${String(v % 1000n).padStart(3, "0")}` : ""}`;
let n = 0;
const blank = (): Line => ({ key: n++, accountId: "", debit: "", credit: "" });

export function JournalForm({ accounts, currencies, today }: { accounts: { value: string; label: string }[]; currencies: Refs["currencies"]; today: string }) {
  const [lines, setLines] = useState<Line[]>(() => [blank(), blank()]);
  const [currency, setCurrency] = useState("LYD");
  const set = (key: number, p: Partial<Line>) => setLines((o) => o.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const debit = lines.reduce((s, l) => s + mills(l.debit), 0n);
  const credit = lines.reduce((s, l) => s + mills(l.credit), 0n);
  const ok = debit === credit && debit > 0n;
  return (
    <ActionForm
      submit="ترحيل القيد"
      confirm="تأكيد: القيد لا يُعدّل بعد ترحيله"
      action={async (fd) => {
        const r = await addEntry({ date: String(fd.get("date")), description: String(fd.get("description")), currency, lines: lines.map(({ accountId, debit, credit }) => ({ accountId, debit: clean(debit), credit: clean(credit) })) });
        if (r.ok) setLines([blank(), blank()]);
        return r;
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="التاريخ">
          <input type="date" name="date" required defaultValue={today} max={today} className="field" />
        </Field>
        <div>
          <span className="label">العملة</span>
          <CurrencyPick currencies={currencies} value={currency} onChange={setCurrency} />
        </div>
      </div>
      <Field label="البيان">
        <input name="description" required className="field" />
      </Field>
      <ul className="grid gap-3">
        {lines.map((l, i) => (
          <li key={l.key} className="grid gap-2 rounded-lg bg-warm p-3">
            <Select aria-label={`حساب السطر ${i + 1}`} options={accounts} empty="اختر الحساب" value={l.accountId} onChange={(e) => set(l.key, { accountId: e.target.value })} />
            <div className="flex gap-2">
              <input aria-label="مدين" placeholder="مدين" inputMode="decimal" className="field" value={l.debit} onChange={(e) => set(l.key, { debit: e.target.value, credit: "" })} />
              <input aria-label="دائن" placeholder="دائن" inputMode="decimal" className="field" value={l.credit} onChange={(e) => set(l.key, { credit: e.target.value, debit: "" })} />
              {lines.length > 2 && (
                <button type="button" aria-label="حذف السطر" className="grid size-11 shrink-0 place-items-center text-alert" onClick={() => setLines(lines.filter((x) => x !== l))}>
                  <Trash2 size={18} />
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn-ghost btn-sm justify-self-start" onClick={() => setLines([...lines, blank()])}>
        <Plus size={16} /> سطر
      </button>
      <p className={`rounded-lg px-3 py-2 text-sm ${ok ? "bg-olive-soft text-olive-deep" : "bg-warm"}`} aria-live="polite">
        مدين <Num>{show(debit)}</Num> {currencyUnit(currency)}، دائن <Num>{show(credit)}</Num> {currencyUnit(currency)}.{" "}
        {ok ? "متوازن." : debit !== credit && <>الفرق <Num>{show(debit > credit ? debit - credit : credit - debit)}</Num> {currencyUnit(currency)}.</>}
      </p>
    </ActionForm>
  );
}
