import Link from "next/link";
import { Mark } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-content-center justify-items-center gap-4 bg-warm p-6 text-center">
      <Mark className="w-20 text-olive" />
      <h1 className="text-2xl">هذه الصفحة غير موجودة</h1>
      <Link href="/" className="btn btn-primary">العودة إلى الرئيسية</Link>
    </main>
  );
}
