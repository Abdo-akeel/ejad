"use client";
import { AlertTriangle, Check, Minus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { sendOffers } from "@/app/actions/admin";
import { Badge, Empty, Num } from "./ui";

/** نسخة مختصرة من نتيجة matchesFor، بلا أي حقل سري */
export type MatchRow = {
  id: string;
  code: string;
  title: string;
  place: string;
  price: string;
  office: string | null;
  reviewed: boolean;
  confirmed: string;
  stale: boolean;
  score: number;
  eligible: boolean;
  blockers: string[];
  notes: { ok: boolean; text: string }[];
  sentCount: number;
  sentToClient: string | null;
  suggested: boolean;
};

export function MatchPanel({ requestId, rows, canSend, why }: { requestId: string; rows: MatchRow[]; canSend: boolean; why?: string }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [repeats, setRepeats] = useState<{ code: string; date: string }[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const fit = rows.filter((r) => r.eligible);
  const out = rows.filter((r) => !r.eligible);

  function send(allowRepeat: boolean) {
    setMsg(null);
    start(async () => {
      try {
        const r = await sendOffers(requestId, picked, note, allowRepeat);
        if (r.ok) {
          setPicked([]);
          setNote("");
          setRepeats([]);
          setMsg({ ok: true, text: `سُجّل الإرسال وظهرت العروض في صفحة العميل.${r.pdf ? " ملف PDF جاهز." : " تعذر توليد ملف PDF، أعد توليده من سجل الإرسال."} أبلغ العميل من سجل الإرسال.` });
          router.refresh();
        } else if ("repeats" in r && r.repeats) setRepeats(r.repeats);
        else setMsg({ ok: false, text: r.error ?? "تعذر الإرسال." });
      } catch {
        setMsg({ ok: false, text: "تعذر الاتصال بالخادم. راجع سجل الإرسال قبل أن تعيد المحاولة." });
      }
    });
  }

  return (
    <div className="grid gap-4">
      {!fit.length && <Empty title="لا يوجد عقار مطابق الآن">{out.length ? "راجع أسباب الاستبعاد بالأسفل، فقد يكفي تخفيف شرط واحد بعد الاتفاق مع العميل." : "لا عقارات متاحة بهذا النوع في هذه المدينة."}</Empty>}
      <ul className="grid gap-3">
        {fit.map((r) => {
          const on = picked.includes(r.id);
          return (
            <li key={r.id} className={`rounded-lg border p-3 ${on ? "border-olive bg-olive-soft/50" : "border-sand"}`}>
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  aria-label={`اختيار ${r.code}`}
                  className="mt-1.5 size-5 shrink-0 accent-olive"
                  checked={on}
                  disabled={!canSend || !r.reviewed || (!on && picked.length >= 8)}
                  onChange={() => (setPicked(on ? picked.filter((x) => x !== r.id) : [...picked, r.id]), setRepeats([]))}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-x-3">
                    <Link href={`/admin/properties/${r.id}`} className="link">
                      <Num>{r.code}</Num>
                    </Link>
                    <b className="text-xl text-olive">
                      <Num>{r.score}%</Num>
                    </b>
                  </div>
                  <p>
                    {r.title}، {r.place}. <b>{r.price}</b>
                  </p>
                  <p className="text-sm text-muted">
                    {r.office ?? "مخزون إيجاد"}. أُرسل <Num>{r.sentCount}</Num> مرة لكل العملاء.{!r.stale && ` آخر تأكيد توفر ${r.confirmed}.`}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {r.sentToClient && (
                      <Badge tone="alert">
                        <AlertTriangle size={14} className="me-1 inline" />
                        سبق إرساله لهذا العميل: {r.sentToClient}
                      </Badge>
                    )}
                    {r.stale && <Badge tone="alert">أكّد التوفر: آخر تأكيد {r.confirmed}</Badge>}
                    {r.suggested && <Badge tone="olive">رشّحه المكتب</Badge>}
                    {!r.reviewed && (
                      <Link href={`/admin/properties/${r.id}`}>
                        <Badge tone="alert">راجعه قبل إرساله</Badge>
                      </Link>
                    )}
                  </div>
                  <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-0.5 text-sm">
                    {r.notes.map((n) => (
                      <li key={n.text} className={n.ok ? "" : "text-muted"}>
                        {n.ok ? <Check size={14} className="me-1 inline text-olive" /> : <Minus size={14} className="me-1 inline" />}
                        {n.text}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {fit.length > 0 && !canSend && <p className="rounded-lg bg-warm px-3 py-2 text-sm">{why}</p>}
      {canSend && picked.length > 0 && (
        <div className="grid gap-3 rounded-lg border border-olive p-3">
          <label>
            <span className="label">رسالة للعميل على غلاف الملف (اختياري)</span>
            <input className="field" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          {repeats.length > 0 && (
            <div role="alert" className="rounded-lg bg-alert-soft px-3 py-2 text-sm text-alert">
              <p className="font-semibold">سبق إرسال هذه العقارات للعميل نفسه:</p>
              <ul>
                {repeats.map((r) => (
                  <li key={r.code}>
                    <Num>{r.code}</Num> بتاريخ {r.date}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={pending} className={`btn ${repeats.length ? "btn-danger" : "btn-primary"}`} onClick={() => send(repeats.length > 0)}>
              {pending ? "جارٍ الإرسال وتجهيز الملف…" : repeats.length ? "إرسال مكرر رغم التنبيه" : `إرسال المحدد (${picked.length})`}
            </button>
            <button type="button" disabled={pending} className="btn btn-ghost" onClick={() => (setPicked([]), setRepeats([]))}>
              إلغاء
            </button>
          </div>
        </div>
      )}
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={`rounded-lg px-3 py-2 text-sm ${msg.ok ? "bg-olive-soft text-olive-deep" : "bg-alert-soft text-alert"}`}>
          {msg.text}
        </p>
      )}
      {out.length > 0 && (
        <details>
          <summary className="link text-sm">
            عقارات مستبعدة (<Num>{out.length}</Num>) وأسبابها
          </summary>
          <ul className="mt-2 grid gap-1 text-sm">
            {out.map((r) => (
              <li key={r.id}>
                <Link href={`/admin/properties/${r.id}`} className="link">
                  <Num>{r.code}</Num>
                </Link>{" "}
                {r.blockers.join("، ")}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
