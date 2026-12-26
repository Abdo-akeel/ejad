"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { respondToOffer } from "@/app/actions/public";
import { REJECT_REASONS } from "@/lib/labels";
import { track } from "./pixel";

type R = "interested" | "viewing_requested" | "rejected";
export function OfferResponse({ itemId, response }: { itemId: string; response: R | "pending" }) {
  const [asking, setAsking] = useState(false);
  const [other, setOther] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const send = (r: R, reason?: string) =>
    start(async () => {
      setError("");
      try {
        const x = await respondToOffer(itemId, r, reason);
        if (!x.ok) return setError(x.error);
        if (x.eventId) track("Schedule", x.eventId);
        setAsking(false);
        router.refresh();
      } catch {
        setError("تعذر الاتصال بالخادم. حاول مرة أخرى.");
      }
    });
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        {response !== "viewing_requested" && (
          <button type="button" disabled={pending} className="btn btn-primary" onClick={() => send("viewing_requested")}>
            أريد معاينته
          </button>
        )}
        {response !== "interested" && response !== "viewing_requested" && (
          <button type="button" disabled={pending} className="btn btn-ghost" onClick={() => send("interested")}>
            مهتم
          </button>
        )}
        {response !== "rejected" && (
          <button type="button" disabled={pending} aria-expanded={asking} className="btn btn-ghost" onClick={() => setAsking(!asking)}>
            لا يناسبني
          </button>
        )}
      </div>
      {asking && (
        <fieldset className="rounded-lg bg-warm p-3">
          <legend className="sr-only">سبب عدم المناسبة</legend>
          <p className="mb-2 text-sm font-semibold">ما السبب؟ نستخدمه لتحسين العروض القادمة.</p>
          <div className="flex flex-wrap gap-2">
            {REJECT_REASONS.map((x) => (
              <button key={x} type="button" disabled={pending} aria-pressed={x === "أخرى" ? other != null : undefined} className="chip" onClick={() => (x === "أخرى" ? setOther(other ?? "") : send("rejected", x))}>
                {x}
              </button>
            ))}
          </div>
          {other != null && (
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <label className="min-w-0 flex-1">
                <span className="label">ما السبب الآخر؟ (اختياري)</span>
                <input className="field" maxLength={200} value={other} onChange={(e) => setOther(e.target.value)} />
              </label>
              <button type="button" disabled={pending} className="btn btn-primary" onClick={() => send("rejected", other.trim() ? `أخرى: ${other.trim()}` : "أخرى")}>
                إرسال
              </button>
            </div>
          )}
        </fieldset>
      )}
      {error && (
        <p role="alert" className="text-sm text-alert">
          {error}
        </p>
      )}
    </div>
  );
}
