import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { staffLogin } from "@/app/actions/public";
import { ActionForm } from "@/components/form";
import { Field, Logo } from "@/components/ui";
import { getStaff } from "@/server/auth";
import { feature } from "@/server/settings";

export const metadata: Metadata = { title: "الدخول", robots: { index: false } };
export default async function Login() {
  const s = await getStaff();
  if (s) redirect(s.role === "admin" ? "/admin" : "/partner");
  return (
    <main className="grid min-h-dvh place-content-center gap-6 bg-warm p-4">
      <Link href="/" className="justify-self-center">
        <Logo />
      </Link>
      <div className="card w-[min(24rem,calc(100vw-2rem))]">
        <h1 className="mb-4 text-xl">{(await feature("partnerPortal")) ? "دخول المكاتب والإدارة" : "دخول الإدارة"}</h1>
        <ActionForm action={staffLogin} submit="دخول" pendingText="جارٍ الدخول…" reset={false}>
          <Field label="البريد الإلكتروني">
            <input type="email" name="email" required dir="ltr" autoComplete="username" className="field" />
          </Field>
          <Field label="كلمة المرور">
            <input type="password" name="password" required dir="ltr" autoComplete="current-password" className="field" />
          </Field>
        </ActionForm>
      </div>
      <Link href="/track" className="link justify-self-center text-sm">
        عميل؟ تابع طلبك من هنا
      </Link>
    </main>
  );
}
