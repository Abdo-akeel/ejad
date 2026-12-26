"use client";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { submitRequest } from "@/app/actions/public";
import { adminSaveRequest } from "@/app/actions/admin";
import { BUDGET_PERIOD, CATEGORY, FURNISHED, hasDetail, LEASE, LEGAL, options, PURPOSE, RENT_PAYMENT, TYPE, TYPE_HINT, type TypeKey, TYPES_BY_CATEGORY } from "@/lib/labels";
import { normalizePhone, toLatinDigits } from "@/lib/format";
import type { Refs } from "@/server/refs";
import { Choice, CityOptions, CurrencyPick, defaultCity } from "./fields";
import { Step } from "./motion";
import { track } from "./pixel";
import { Field, Num, Select } from "./ui";

type Level = "mandatory" | "preferred";
export type RequestDraft = {
  purpose: string;
  category: string;
  type: string;
  altTypes: string[];
  cityId: string;
  areaId: string;
  altAreaIds: string[];
  budgetMax: string;
  budgetPeriod: string;
  currency: string;
  sizeMin: string;
  sizeMax: string;
  floorMin: string;
  floorMax: string;
  furnished: string;
  rentPayment: string;
  leaseMonths: string;
  legalStatus: string;
  legalLevel: Level;
  amenities: Record<string, Level>;
  notes: string;
  name: string;
  phone: string;
};
const EMPTY: RequestDraft = { purpose: "sale", category: "residential", type: "", altTypes: [], cityId: "", areaId: "", altAreaIds: [], budgetMax: "", budgetPeriod: "monthly", currency: "LYD", sizeMin: "", sizeMax: "", floorMin: "", floorMax: "", furnished: "", rentPayment: "", leaseMonths: "", legalStatus: "", legalLevel: "preferred", amenities: {}, notes: "", name: "", phone: "" };
const STEPS = ["ماذا تبحث؟ وأين؟", "الميزانية والمواصفات", "بيانات التواصل"];

export function RequestForm({ refs, mode, id, initial, commission }: { refs: Refs; mode: "public" | "admin"; id?: string; initial?: RequestDraft; commission?: { sale: string; rent: string } }) {
  const [v, setV] = useState<RequestDraft>(() => initial ?? { ...EMPTY, cityId: defaultCity(refs.cities) });
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  const [link, setLink] = useState("");
  const [pending, start] = useTransition();
  const head = useRef<HTMLHeadingElement>(null);
  const router = useRouter();
  const set = <K extends keyof RequestDraft>(k: K, val: RequestDraft[K]) => setV((o) => ({ ...o, [k]: val }));
  const text = (k: "budgetMax" | "sizeMin" | "sizeMax" | "floorMin" | "floorMax" | "notes" | "name" | "phone") => ({ value: v[k], onChange: (e: { target: { value: string } }) => set(k, e.target.value) });
  const areas = refs.cities.find((c) => c.id === v.cityId)?.areas ?? [];

  const types = [v.type, ...v.altTypes];
  const floors = types.some((t) => hasDetail(t, "floor"));
  const furnishable = types.some((t) => hasDetail(t, "furnished"));
  const typeOptions = options(TYPE, [...new Set([...TYPES_BY_CATEGORY[v.category as keyof typeof TYPES_BY_CATEGORY], ...types.filter(Boolean)])]);

  const problem = (s: number) => {
    if (s === 0) return !v.type ? "اختر نوع العقار." : !v.cityId ? "اختر المدينة." : !v.areaId ? "اختر الحي." : "";
    if (s === 1) return Number(toLatinDigits(v.budgetMax).replace(/[,،\s]/g, "")) > 0 ? "" : "أدخل أقصى ميزانية بالأرقام.";
    return v.name.trim().length < 2 ? "اكتب اسمك." : !normalizePhone(v.phone) ? "رقم الهاتف غير صحيح. مثال: 0912345678" : "";
  };
  function go(to: number) {
    const err = to > step ? problem(step) : "";
    setError(err);
    if (err) return;
    setStep(to);
    setTimeout(() => head.current?.focus(), 300);
  }
  function save() {
    const err = problem(2);
    setError(err);
    if (err) return;
    const input = { ...v, ...(!floors && { floorMin: "", floorMax: "" }), amenities: Object.entries(v.amenities).map(([key, level]) => ({ key, level })) };
    start(async () => {
      try {
        if (mode === "admin") {
          const r = await adminSaveRequest(id ?? null, input);
          if (r.ok) router.push(`/admin/requests/${r.id}`);
          else setError(r.error);
        } else {
          const r = await submitRequest(input);
          if (!r.ok) return setError(r.error);
          track("Lead", r.eventId);
          setCode(r.trackingCode);
          setLink(r.link);
          window.scrollTo({ top: 0 });
        }
      } catch {
        setError("تعذر الاتصال بالخادم. بياناتك باقية في النموذج، حاول مرة أخرى.");
      }
    });
  }

  if (code)
    return (
      <div className="card grid gap-4" role="status">
        <h2 className="text-xl">وصلنا طلبك</h2>
        <p>احتفظ برمز المتابعة. تدخل به مع آخر 4 أرقام من هاتفك لترى العروض التي نرسلها لك.</p>
        <p className="rounded-lg bg-warm py-4 text-center text-2xl font-bold text-olive">
          <Num>{code}</Num>
        </p>
        <p className="text-sm">
          أو احفظ رابطك الخاص. يفتح طلبك مباشرة، فلا ترسله لأحد:
          <bdi dir="ltr" className="mt-1 block break-all text-olive select-all">
            {link}
          </bdi>
        </p>
        <p className="text-muted">الخطوة التالية: نتصل بك لتأكيد التفاصيل ثم نبدأ البحث.</p>
        <a href="/track" className="btn btn-primary justify-self-start">
          صفحة متابعة طلبي
        </a>
      </div>
    );

  return (
    <form
      className="card grid gap-5"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        if (step < 2) go(step + 1);
        else save();
      }}
    >
      <div>
        <div className="mb-3 flex gap-1.5" aria-hidden>
          {STEPS.map((s, i) => (
            <span key={s} className={`h-1.5 flex-1 rounded-full transition-colors ${i <= step ? "bg-olive" : "bg-sand"}`} />
          ))}
        </div>
        <p className="text-sm text-muted">
          الخطوة <Num>{step + 1}</Num> من <Num>3</Num>
        </p>
        <h2 ref={head} tabIndex={-1} className="text-xl outline-none">
          {STEPS[step]}
        </h2>
      </div>

      <Step id={step}>
        {step === 0 && (
          <div className="grid gap-5">
            <Choice legend="الغرض" name="purpose" options={options(PURPOSE)} value={v.purpose} onChange={(x) => set("purpose", x)} />
            <Choice legend="التصنيف" name="category" options={options(CATEGORY)} value={v.category} onChange={(x) => setV((o) => ({ ...o, category: x, type: "", altTypes: [] }))} />
            <Choice legend="نوع العقار" name="type" options={typeOptions} value={v.type} onChange={(x) => setV((o) => ({ ...o, type: x, altTypes: o.altTypes.filter((t) => t !== x) }))} />
            {v.type && <p className="-mt-3 text-sm text-muted">{TYPE_HINT[v.type as TypeKey]}</p>}
            {v.type && (
              <fieldset>
                <legend className="label">
                  أنواع أخرى تقبلها (اختياري، حتى <Num>3</Num>)
                </legend>
                <div className="flex flex-wrap gap-2">
                  {typeOptions
                    .filter((t) => t.value !== v.type)
                    .map((t) => {
                      const on = v.altTypes.includes(t.value);
                      const full = !on && v.altTypes.length >= 3;
                      return (
                        <label key={t.value} className={`chip ${full ? "opacity-45" : ""}`}>
                          <input type="checkbox" name="altTypes" value={t.value} className="sr-only" checked={on} disabled={full} onChange={() => set("altTypes", on ? v.altTypes.filter((x) => x !== t.value) : [...v.altTypes, t.value])} />
                          {t.label}
                        </label>
                      );
                    })}
                </div>
              </fieldset>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="المدينة">
                <select className="field" value={v.cityId} onChange={(e) => setV((o) => ({ ...o, cityId: e.target.value, areaId: "", altAreaIds: [] }))}>
                  {refs.cities.length !== 1 && <option value="">اختر المدينة</option>}
                  <CityOptions cities={refs.cities} />
                </select>
              </Field>
              <Field label="الحي المفضّل">
                <select className="field" disabled={!v.cityId} value={v.areaId} onChange={(e) => setV((o) => ({ ...o, areaId: e.target.value, altAreaIds: o.altAreaIds.filter((a) => a !== e.target.value) }))}>
                  <option value="">{v.cityId ? "اختر الحي" : "اختر المدينة أولاً"}</option>
                  {areas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {v.areaId && areas.length > 1 && (
              <fieldset>
                <legend className="label">
                  أحياء بديلة تقبلها (حتى <Num>5</Num>)
                </legend>
                <div className="flex max-h-60 flex-wrap gap-2 overflow-y-auto p-1">
                  {areas
                    .filter((a) => a.id !== v.areaId)
                    .map((a) => {
                      const on = v.altAreaIds.includes(a.id);
                      return (
                        <label key={a.id} className={`chip ${!on && v.altAreaIds.length >= 5 ? "opacity-45" : ""}`}>
                          <input type="checkbox" className="sr-only" checked={on} disabled={!on && v.altAreaIds.length >= 5} onChange={() => set("altAreaIds", on ? v.altAreaIds.filter((x) => x !== a.id) : [...v.altAreaIds, a.id])} />
                          {a.name}
                        </label>
                      );
                    })}
                </div>
              </fieldset>
            )}
          </div>
        )}

        {step === 1 && (
          <div className="grid gap-5">
            {v.purpose === "rent" && <Choice legend="ميزانية الإيجار" name="budgetPeriod" options={options(BUDGET_PERIOD)} value={v.budgetPeriod} onChange={(x) => set("budgetPeriod", x)} />}
            <Field label={v.purpose === "rent" ? (v.budgetPeriod === "annual" ? "أقصى إيجار سنوي" : "أقصى إيجار شهري") : "أقصى ميزانية"}>
              <span className="flex gap-2">
                <input inputMode="decimal" dir="ltr" className="field text-end" {...text("budgetMax")} />
                <CurrencyPick currencies={refs.currencies} value={v.currency} onChange={(x) => set("currency", x)} />
              </span>
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="أقل مساحة (م²)">
                <input inputMode="numeric" dir="ltr" className="field text-end" {...text("sizeMin")} />
              </Field>
              <Field label="أعلى مساحة (م²)">
                <input inputMode="numeric" dir="ltr" className="field text-end" {...text("sizeMax")} />
              </Field>
              {floors && (
                <>
                  <Field label="من الطابق" hint="الأرضي = 0">
                    <input inputMode="numeric" dir="ltr" className="field text-end" {...text("floorMin")} />
                  </Field>
                  <Field label="إلى الطابق">
                    <input inputMode="numeric" dir="ltr" className="field text-end" {...text("floorMax")} />
                  </Field>
                </>
              )}
            </div>
            {v.purpose === "rent" && (
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="أقصى دفع مقدّم يناسبك">
                  <Select options={options(RENT_PAYMENT)} empty="لا يهم" value={v.rentPayment} onChange={(e) => set("rentPayment", e.target.value)} />
                </Field>
                <Field label="مدة العقد">
                  <Select options={options(LEASE)} empty="لا يهم" value={v.leaseMonths} onChange={(e) => set("leaseMonths", e.target.value)} />
                </Field>
                {furnishable && (
                  <Field label="الفرش">
                    <Select options={options(FURNISHED)} empty="لا يهم" value={v.furnished} onChange={(e) => set("furnished", e.target.value)} />
                  </Field>
                )}
              </div>
            )}
            <div>
              <p className="label">المرافق</p>
              <p className="mb-2 text-sm text-muted">«إلزامي» يستبعد أي عقار لا يوفره. «مفضّل» يرفع ترتيبه فقط.</p>
              <ul className="divide-y divide-sand border-y border-sand">
                {refs.amenities.map((a) => (
                  <Need
                    key={a.key}
                    name={a.name}
                    value={v.amenities[a.key]}
                    onChange={(l) => {
                      const { [a.key]: _x, ...rest } = v.amenities;
                      set("amenities", l ? { ...rest, [a.key]: l } : rest);
                    }}
                  />
                ))}
              </ul>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="الوضع القانوني">
                <Select options={options(LEGAL)} empty="لا يهم" value={v.legalStatus} onChange={(e) => set("legalStatus", e.target.value)} />
              </Field>
              {v.legalStatus && (
                <Field label="أهميته">
                  <Select options={[{ value: "preferred", label: "مفضّل" }, { value: "mandatory", label: "إلزامي" }]} value={v.legalLevel} onChange={(e) => set("legalLevel", e.target.value as Level)} />
                </Field>
              )}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="grid gap-5">
            {!id && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="الاسم">
                  <input autoComplete="name" className="field" {...text("name")} />
                </Field>
                <Field label="رقم الهاتف (واتساب)" hint="مثال: 0912345678">
                  <input type="tel" inputMode="tel" autoComplete="tel" dir="ltr" className="field text-end" {...text("phone")} />
                </Field>
              </div>
            )}
            <Field label="ملاحظات (اختياري)">
              <textarea rows={4} maxLength={1000} className="field" {...text("notes")} />
            </Field>
            {commission && (
              <p className="rounded-lg bg-warm px-3 py-2 text-sm">
                <b>عمولة إيجاد:</b> {v.purpose === "rent" ? commission.rent : commission.sale}
              </p>
            )}
            {mode === "public" && <p className="text-sm text-muted">لا نعرض اسمك أو رقمك على المكاتب العقارية. يستخدمهما فريق إيجاد للتواصل معك بشأن هذا الطلب.</p>}
          </div>
        )}
      </Step>

      {error && (
        <p role="alert" className="rounded-lg bg-alert-soft px-3 py-2 text-sm text-alert">
          {error}
        </p>
      )}
      <div className="flex items-center justify-between gap-2">
        {step > 0 ? (
          <button type="button" className="btn btn-ghost" onClick={() => go(step - 1)}>
            السابق
          </button>
        ) : (
          <span />
        )}
        <button className="btn btn-primary" disabled={pending}>
          {step < 2 ? "التالي" : pending ? "جارٍ الإرسال…" : id ? "حفظ التعديل" : mode === "admin" ? "حفظ الطلب" : "إرسال الطلب"}
        </button>
      </div>
    </form>
  );
}

function Need({ name, value, onChange }: { name: string; value?: Level; onChange: (l: Level | null) => void }) {
  const opts = [
    [null, "لا يهم"],
    ["preferred", "مفضّل"],
    ["mandatory", "إلزامي"],
  ] as const;
  return (
    <li>
      <fieldset className="flex flex-wrap items-center justify-between gap-2 py-2">
        <legend className="float-start me-auto font-medium">{name}</legend>
        <div className="flex overflow-hidden rounded-lg border border-muted/45">
          {opts.map(([l, label]) => (
            <label key={label} className="grid min-h-10 cursor-pointer place-content-center px-3 text-sm has-checked:bg-olive has-checked:text-white has-focus-visible:outline-2 has-focus-visible:-outline-offset-4">
              <input type="radio" className="sr-only" name={`need-${name}`} checked={(value ?? null) === l} onChange={() => onChange(l)} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
    </li>
  );
}
