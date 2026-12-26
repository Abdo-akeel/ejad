"use client";
import { useState, type ReactNode } from "react";
import type { Refs } from "@/server/refs";
import { FURNISHED, LEASE, options, RENT_PAYMENT } from "@/lib/labels";
import { Field, Select } from "./ui";

/** في إطلاق المدينة الواحدة تُختار مسبقاً، فلا يبحث عنها المستخدم */
export const defaultCity = (cities: Refs["cities"]) => (cities.length === 1 ? cities[0].id : "");

/** قائمة المدن مجمّعة حسب مناطق ليبيا */
export function CityOptions({ cities }: { cities: Refs["cities"] }) {
  const regions = [...new Set(cities.map((c) => c.region))];
  return regions.map((r) => (
    <optgroup key={r} label={r}>
      {cities.filter((c) => c.region === r).map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </optgroup>
  ));
}

export function Choice<T extends string>({ legend, name, options, value, onChange }: { legend: string; name: string; options: { value: string; label: string }[]; value?: T | ""; onChange?: (v: T) => void }) {
  return (
    <fieldset className="min-w-0">
      <legend className="label">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.value} className="chip">
            <input type="radio" name={name} value={o.value} className="sr-only" {...(onChange ? { checked: value === o.value, onChange: () => onChange(o.value as T) } : { defaultChecked: value === o.value })} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** المبلغ وعملته. حين تكون عملة واحدة مفعّلة (الدينار) تظهر كنص لا كاختيار */
export function Money({ label, name, currencies, hint, defaultValue, defaultCurrency, required = true }: { label: string; name: string; currencies: Refs["currencies"]; hint?: string; defaultValue?: string; defaultCurrency?: string; required?: boolean }) {
  return (
    <Field label={label} hint={hint}>
      <span className="flex gap-2">
        <input name={name} required={required} inputMode="decimal" dir="ltr" defaultValue={defaultValue} className="field text-end" />
        <CurrencyPick currencies={currencies} defaultValue={defaultCurrency} />
      </span>
    </Field>
  );
}
export function CurrencyPick({ currencies, defaultValue, value, onChange }: { currencies: Refs["currencies"]; defaultValue?: string; value?: string; onChange?: (v: string) => void }) {
  const current = value ?? defaultValue ?? "LYD";
  // العملة المحفوظة قد تكون عُطّلت لاحقاً، فتبقى ظاهرة كما هي
  const list = currencies.some((c) => c.code === current) ? currencies : [...currencies, { code: current, name: current }];
  if (list.length === 1)
    return (
      <span className="grid min-h-11 shrink-0 place-content-center rounded-lg bg-warm px-3 text-sm">
        د.ل
        <input type="hidden" name="currency" value={current} />
      </span>
    );
  return (
    <select name="currency" aria-label="العملة" className="field w-auto! shrink-0" {...(onChange ? { value: current, onChange: (e) => onChange(e.target.value) } : { defaultValue: current })}>
      {list.map((c) => (
        <option key={c.code} value={c.code}>
          {c.name}
        </option>
      ))}
    </select>
  );
}

export function CityArea({ cities, children }: { cities: Refs["cities"]; children?: ReactNode }) {
  const [cityId, setCity] = useState(() => defaultCity(cities));
  const areas = cities.find((c) => c.id === cityId)?.areas ?? [];
  return (
    <>
      <Field label="المدينة">
        <select name="cityId" required className="field" value={cityId} onChange={(e) => setCity(e.target.value)}>
          {cities.length !== 1 && <option value="">اختر المدينة</option>}
          <CityOptions cities={cities} />
        </select>
      </Field>
      <Field label="الحي أو المنطقة">
        <select key={cityId} name="areaId" required disabled={!cityId} className="field" defaultValue="">
          <option value="">{cityId ? "اختر الحي" : "اختر المدينة أولاً"}</option>
          {areas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </Field>
      {children}
    </>
  );
}

/** شروط الإيجار في نموذج العقار، للإضافة والتعديل */
export function RentTerms({ furnishable, values }: { furnishable: boolean; values?: { furnished: string; rentPayment: string; leaseMonths: string } }) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Field label="طريقة الدفع">
        <Select name="rentPayment" empty="غير محدد" options={options(RENT_PAYMENT)} defaultValue={values?.rentPayment} />
      </Field>
      <Field label="أقل مدة عقد">
        <Select name="leaseMonths" empty="غير محدد" options={options(LEASE)} defaultValue={values?.leaseMonths} />
      </Field>
      {furnishable && (
        <Field label="الفرش">
          <Select name="furnished" empty="غير محدد" options={options(FURNISHED)} defaultValue={values?.furnished} />
        </Field>
      )}
    </div>
  );
}

/** نموذج إضافة مكتب: مناطق العمل تتبع المدينة المختارة */
export function OfficeAreas({ cities }: { cities: Refs["cities"] }) {
  const [cityId, setCity] = useState(() => defaultCity(cities));
  const areas = cities.find((c) => c.id === cityId)?.areas ?? [];
  return (
    <>
      <Field label="المدينة">
        <select name="cityId" required className="field" value={cityId} onChange={(e) => setCity(e.target.value)}>
          {cities.length !== 1 && <option value="">اختر المدينة</option>}
          <CityOptions cities={cities} />
        </select>
      </Field>
      {cityId && (
        <fieldset key={cityId}>
          <legend className="label">أحياء العمل</legend>
          <div className="flex max-h-56 flex-wrap gap-2 overflow-y-auto p-1">
            {areas.map((a) => (
              <label key={a.id} className="chip">
                <input type="checkbox" name="areaIds" value={a.id} className="sr-only" />
                {a.name}
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </>
  );
}
