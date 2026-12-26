"use client";
import { ImagePlus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Result, Upload } from "@/lib/result";
import { CATEGORY, hasDetail, LEGAL, options, PURPOSE_OFFER, TYPE, TYPES_BY_CATEGORY } from "@/lib/labels";
import type { Refs } from "@/server/refs";
import { Choice, CityArea, Money, RentTerms } from "./fields";
import { ActionForm, Notice } from "./form";
import { Field, Num, Select } from "./ui";

const MAX_IMAGES = 12;
type Photo = { file: File; url: string; photo?: string };
/** يصغّر الصورة قبل الرفع: صور الهاتف كبيرة على اتصال ضعيف. عند التعذر تُرفع كما هي */
async function shrink(f: File): Promise<File> {
  try {
    const bmp = await createImageBitmap(f, { imageOrientation: "from-image" });
    const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    [c.width, c.height] = [Math.round(bmp.width * k), Math.round(bmp.height * k)];
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.86));
    return blob && (k < 1 || blob.size < f.size) ? new File([blob], "image.jpg", { type: "image/jpeg" }) : f;
  } catch {
    return f;
  }
}

export function PropertyForm(props: { refs: Refs; action: (fd: FormData) => Promise<Result>; upload: (fd: FormData) => Promise<Upload>; offices?: { value: string; label: string }[] }) {
  const [done, setDone] = useState<Result | null>(null);
  const [round, setRound] = useState(0);
  if (done)
    return (
      <div className="card grid gap-4">
        <Notice r={done} />
        <button type="button" className="btn btn-primary justify-self-start" onClick={() => (setDone(null), setRound(round + 1))}>
          إضافة عقار آخر
        </button>
      </div>
    );
  return <Inner key={round} {...props} onDone={setDone} />;
}

function Inner({ refs, action, upload, offices, onDone }: { refs: Refs; action: (fd: FormData) => Promise<Result>; upload: (fd: FormData) => Promise<Upload>; offices?: { value: string; label: string }[]; onDone: (r: Result) => void }) {
  const [purpose, setPurpose] = useState("sale");
  const [category, setCategory] = useState("residential");
  const [type, setType] = useState("");
  const [images, setImages] = useState<Photo[]>([]);
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(0);
  const live = useRef(images);
  live.current = images;
  useEffect(() => () => live.current.forEach((i) => URL.revokeObjectURL(i.url)), []);

  async function pick(list: FileList | null) {
    const files = [...(list ?? [])].slice(0, MAX_IMAGES - images.length);
    setBusy(true);
    for (const f of files) {
      const file = await shrink(f);
      setImages((o) => [...o, { file, url: URL.createObjectURL(file) }]);
    }
    setBusy(false);
  }
  const details = ([["rooms", "الغرف"], ["bathrooms", "الحمامات"], ["floor", "الطابق"]] as const).filter(([n]) => hasDetail(type, n));
  async function submit(fd: FormData) {
    if (busy) return { ok: false as const, error: "انتظر حتى تجهز الصور." };
    // صورة في كل طلب. ما رُفع لا يُعاد رفعه إن انقطع الاتصال وأعاد المستخدم الحفظ
    for (const [n, i] of images.entries()) {
      if (!i.photo) {
        setSending(n + 1);
        const one = new FormData();
        one.set("photo", i.file);
        const r = await upload(one);
        if (!r.ok) return { ok: false as const, error: `الصورة ${n + 1}: ${r.error}` };
        i.photo = r.photo;
      }
      fd.append("photos", i.photo);
    }
    setSending(0);
    const r = await action(fd);
    if (r?.ok) onDone(r);
    return r;
  }

  return (
    <ActionForm action={submit} submit="حفظ العقار" pendingText={sending ? `جارٍ رفع الصورة ${sending} من ${images.length}…` : "جارٍ حفظ العقار…"} reset={false} className="card grid gap-6">
      {offices && (
        <Field label="المكتب المالك للعرض" hint="اتركه فارغاً إن كان العقار من مخزون إيجاد مباشرة.">
          <Select name="officeId" options={offices} empty="مخزون إيجاد" />
        </Field>
      )}
      <Choice legend="الغرض" name="purpose" options={options(PURPOSE_OFFER)} value={purpose} onChange={setPurpose} />
      <Choice legend="التصنيف" name="category" options={options(CATEGORY)} value={category} onChange={(x) => (setCategory(x), setType(""))} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="نوع العقار">
          <Select name="type" required value={type} onChange={(e) => setType(e.target.value)} empty="اختر النوع" options={options(TYPE, TYPES_BY_CATEGORY[category as keyof typeof TYPES_BY_CATEGORY])} />
        </Field>
        <Money label={purpose === "rent" ? "الإيجار الشهري" : "السعر"} name="price" currencies={refs.currencies} />
        <CityArea cities={refs.cities} />
        <Field label="المساحة (م²)">
          <input name="size" required inputMode="numeric" dir="ltr" className="field text-end" />
        </Field>
        <Field label="الوضع القانوني">
          <Select name="legalStatus" empty="غير محدد" options={options(LEGAL)} />
        </Field>
      </div>
      {details.length > 0 && (
        <div className="grid grid-cols-3 gap-3">
          {details.map(([n, l]) => (
            <Field key={n} label={l} hint={n === "floor" ? "الأرضي = 0" : undefined}>
              <input name={n} inputMode="numeric" dir="ltr" className="field text-end" />
            </Field>
          ))}
        </div>
      )}
      {purpose === "rent" && <RentTerms furnishable={hasDetail(type, "furnished")} />}
      <fieldset>
        <legend className="label">المرافق المتوفرة</legend>
        <div className="flex flex-wrap gap-2">
          {refs.amenities.map((a) => (
            <label key={a.key} className="chip">
              <input type="checkbox" name="amenities" value={a.key} className="sr-only" />
              {a.name}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="أبرز ما في العقار" hint="سطر واحد يظهر للعميل.">
        <input name="highlights" maxLength={300} className="field" />
      </Field>
      <Field label="الوصف" hint="يظهر للعميل. لا تكتب فيه العنوان الدقيق ولا رقم هاتف.">
        <textarea name="description" rows={4} maxLength={2000} className="field" />
      </Field>

      <div>
        <p className="label">
          الصور (<Num>{`${images.length}/${MAX_IMAGES}`}</Num>)
        </p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {images.map((i, n) => (
            <div key={i.url} className="relative aspect-square overflow-hidden rounded-lg bg-warm">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={i.url} alt={`صورة ${n + 1}`} className="size-full object-cover" />
              <button type="button" aria-label={`حذف الصورة ${n + 1}`} className="absolute top-1 left-1 grid size-9 place-items-center rounded-lg bg-white/90 text-alert" onClick={() => (URL.revokeObjectURL(i.url), setImages(images.filter((x) => x !== i)))}>
                <X size={18} />
              </button>
            </div>
          ))}
          {images.length < MAX_IMAGES && (
            <label className="grid aspect-square cursor-pointer place-content-center justify-items-center gap-1 rounded-lg border border-dashed border-muted/60 text-center text-sm text-muted hover:bg-warm has-focus-visible:outline-2 has-focus-visible:outline-olive">
              <ImagePlus size={24} />
              {busy ? "جارٍ التجهيز…" : "أضف صوراً"}
              <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => (pick(e.target.files), (e.target.value = ""))} />
            </label>
          )}
        </div>
        <p className="mt-1 text-sm text-muted">الصورة الأولى هي الغلاف. نضيف علامة إيجاد المائية تلقائياً.</p>
      </div>

      <fieldset className="grid gap-4 rounded-lg border border-sand bg-warm p-4">
        <legend className="rounded-md bg-olive px-2 text-sm font-semibold text-white">بيانات سرية</legend>
        <p className="text-sm">لا تظهر لأي عميل ولا لأي مكتب آخر.</p>
        <Field label="العنوان الدقيق">
          <textarea name="exactAddressSecret" rows={2} maxLength={500} className="field" />
        </Field>
        <Field label="المالك ووسيلة التواصل معه">
          <textarea name="ownerContactSecret" rows={2} maxLength={500} className="field" />
        </Field>
      </fieldset>
    </ActionForm>
  );
}
