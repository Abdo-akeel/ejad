import Link from "next/link";
import { Num } from "./ui";

export const PAGE = 40;
export type Query = Record<string, string | string[] | undefined>;
export const one = (q: Query, k: string) => (typeof q[k] === "string" ? (q[k] as string).trim() : "");
export const pageOf = (q: Query) => Math.max(1, Math.min(10000, Math.trunc(Number(one(q, "page"))) || 1));

export function Pager({ q, page, total }: { q: Query; page: number; total: number }) {
  const pages = Math.ceil(total / PAGE);
  if (pages <= 1) return null;
  const href = (n: number) => `?${new URLSearchParams([...Object.entries(q).flatMap(([k, v]) => (typeof v === "string" && k !== "page" ? [[k, v]] : [])), ["page", String(n)]])}`;
  return (
    <nav className="mt-5 flex items-center justify-between" aria-label="الصفحات">
      {page > 1 ? <Link className="btn btn-ghost btn-sm" href={href(page - 1)}>السابق</Link> : <span />}
      <span className="text-sm text-muted">
        صفحة <Num>{page}</Num> من <Num>{pages}</Num>
      </span>
      {page < pages ? <Link className="btn btn-ghost btn-sm" href={href(page + 1)}>التالي</Link> : <span />}
    </nav>
  );
}
