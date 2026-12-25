"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavItem = { href: string; label: string; count?: number };
export function Nav({ items, dark = false }: { items: NavItem[]; dark?: boolean }) {
  const path = usePathname();
  // الأطول أولاً، حتى لا يبقى «الرئيسية» مفعّلاً في كل صفحة
  const active = [...items].sort((a, b) => b.href.length - a.href.length).find((i) => path === i.href || path.startsWith(`${i.href}/`))?.href;
  return (
    <nav className="grid gap-1" aria-label="أقسام اللوحة">
      {items.map((i) => {
        const on = i.href === active;
        return (
          <Link key={i.href} href={i.href} aria-current={on ? "page" : undefined} className={`flex min-h-11 items-center justify-between rounded-lg px-3 font-medium ${on ? (dark ? "bg-white text-olive-deep" : "bg-olive text-white") : dark ? "text-white hover:bg-olive-deep" : "hover:bg-warm"}`}>
            {i.label}
            {!!i.count && <span className={`num rounded-md px-1.5 text-sm ${on ? "" : dark ? "bg-white/20" : "bg-sand"}`}>{i.count}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
