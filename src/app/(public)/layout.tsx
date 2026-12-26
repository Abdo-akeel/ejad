import Link from "next/link";
import { MenuDrawer } from "@/components/motion";
import { Pixel } from "@/components/pixel";
import { Mark } from "@/components/ui";
import { getSetting } from "@/server/settings";
import { waLink } from "@/lib/format";

export const dynamic = "force-dynamic";

const LINKS = [
  ["/listings", "العقارات المعروضة"],
  ["/track", "متابعة طلبي"],
] as const;

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const [brand, meta, features] = await Promise.all([getSetting("brand"), getSetting("meta"), getSetting("features")]);
  const login = features.partnerPortal ? "دخول المكاتب والإدارة" : "دخول الإدارة";
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-sand">
        <div className="shell flex min-h-16 items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5 text-olive" aria-label="إيجاد، الصفحة الرئيسية">
            <Mark className="w-9" />
            <span className="text-xl font-bold text-ink">إيجاد</span>
          </Link>
          <nav className="hidden items-center gap-6 lg:flex" aria-label="الرئيسية">
            {LINKS.map(([h, l]) => (
              <Link key={h} href={h} className="font-medium hover:text-olive">
                {l}
              </Link>
            ))}
            <Link href="/request" className="btn btn-primary">
              اطلب عقارك
            </Link>
          </nav>
          <MenuDrawer>
            <nav className="grid gap-2" aria-label="القائمة">
              {[...LINKS, ["/login", login] as const].map(([h, l]) => (
                <Link key={h} href={h} className="rounded-lg px-3 py-3 text-lg font-medium hover:bg-warm">
                  {l}
                </Link>
              ))}
              <Link href="/request" className="btn btn-primary mt-2">
                اطلب عقارك
              </Link>
            </nav>
          </MenuDrawer>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="mt-16 bg-olive text-white">
        <div className="shell flex flex-wrap items-center justify-between gap-6 py-8">
          <div className="flex items-center gap-3">
            <Mark className="w-10" />
            <div>
              <p className="font-bold">إيجاد للوساطة العقارية</p>
              <p className="text-sm">بحث منظم | وساطة واضحة</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {brand.whatsapp && (
              <a href={waLink(brand.whatsapp, "السلام عليكم، لدي استفسار عن خدمة إيجاد.")} target="_blank" rel="noreferrer" className="underline underline-offset-4">
                تواصل عبر واتساب
              </a>
            )}
            <Link href="/login" className="underline underline-offset-4">
              {login}
            </Link>
          </div>
        </div>
      </footer>
      {features.metaPixel && meta.pixelId && <Pixel id={meta.pixelId} />}
    </div>
  );
}
