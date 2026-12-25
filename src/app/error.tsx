"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="grid min-h-dvh place-content-center justify-items-center gap-4 bg-warm p-6 text-center">
      <h1 className="text-2xl">تعذر فتح الصفحة</h1>
      <p className="text-muted">حدث خلل مؤقت. أعد المحاولة بعد لحظات.</p>
      <button className="btn btn-primary" onClick={reset}>إعادة المحاولة</button>
    </main>
  );
}
