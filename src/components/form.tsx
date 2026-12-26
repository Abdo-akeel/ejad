"use client";
import { ExternalLink } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import type { Result } from "@/lib/result";

export function Notice({ r }: { r: Result | null }) {
  if (!r) return null;
  if (!r.ok) return <p role="alert" className="rounded-lg bg-alert-soft px-3 py-2 text-sm text-alert">{r.error}</p>;
  if (!r.message && !r.link) return null;
  return (
    <div role="status" className="grid gap-2 rounded-lg bg-olive-soft px-3 py-2 text-sm text-olive-deep">
      {r.message && <p className="break-words whitespace-pre-line">{r.message}</p>}
      {r.link && (
        <a className="btn btn-primary btn-sm justify-self-start" href={r.link} target="_blank" rel="noreferrer">
          افتح الرسالة في واتساب <ExternalLink size={16} />
        </a>
      )}
    </div>
  );
}

/** نموذج موحد: يبقي ما كتبه المستخدم عند الخطأ، ويمنع الإرسال المزدوج */
export function ActionForm({ action, children, submit = "حفظ", pendingText = "جارٍ الحفظ…", confirm, className = "grid gap-4", tone = "btn-primary", reset = true, small, whatsapp }: {
  action: (fd: FormData) => Promise<Result>;
  children?: ReactNode;
  submit?: string;
  pendingText?: string;
  confirm?: string;
  className?: string;
  tone?: string;
  reset?: boolean;
  small?: boolean;
  /** يفتح رابط wa.me العائد من الخادم مباشرة، بعد أن يُسجَّل الإرسال */
  whatsapp?: boolean;
}) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<Result | null>(null);
  const [armed, setArmed] = useState(false);
  const router = useRouter();
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    if (confirm && !armed) return setArmed(true);
    const form = e.currentTarget;
    const fd = new FormData(form);
    setResult(null);
    // النافذة تُفتح مع الضغطة نفسها، وإلا منعها المتصفح بعد انتظار الخادم
    const tab = whatsapp ? window.open("", "_blank") : null;
    if (tab) tab.opener = null;
    start(async () => {
      let r: Result;
      try {
        r = await action(fd);
      } catch (err) {
        if ((err as { digest?: string })?.digest?.startsWith("NEXT_REDIRECT")) {
          tab?.close();
          throw err;
        }
        r = { ok: false, error: "تعذر الاتصال بالخادم. تحقق من الإنترنت وحاول مرة أخرى." };
      }
      if (r?.ok && r.link) tab?.location.replace(r.link);
      else tab?.close();
      setResult(r);
      setArmed(false);
      if (r?.ok) {
        if (reset) form.reset();
        router.refresh();
      }
    });
  }
  return (
    <form onSubmit={onSubmit} className={className}>
      {children}
      <div className="flex flex-wrap items-center gap-2">
        <button disabled={pending} className={`btn ${armed ? "btn-danger" : tone} ${small ? "btn-sm" : ""}`}>
          {pending ? pendingText : armed ? confirm : submit}
        </button>
        {armed && !pending && (
          <button type="button" className={`btn btn-ghost ${small ? "btn-sm" : ""}`} onClick={() => setArmed(false)}>
            تراجع
          </button>
        )}
      </div>
      <Notice r={result} />
    </form>
  );
}
