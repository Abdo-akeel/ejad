import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

export function Mark({ className = "w-8", center = "#D8CEC0" }: { className?: string; center?: string }) {
  return (
    <svg viewBox="0 0 597 552" className={className} fill="currentColor" aria-hidden>
      <path d="M0 219V68A68 68 0 0 1 68 0H229V80H80V219Z" />
      <path d="M597 219V68A68 68 0 0 0 529 0H368V80H517V219Z" />
      <path d="M0 333V484A68 68 0 0 0 68 552H229V472H80V333Z" />
      <path d="M597 333V484A68 68 0 0 1 529 552H368V472H517V333Z" />
      <path fill={center} d="M298.5 178 396 276 298.5 374 201 276Z" />
    </svg>
  );
}
export const Logo = ({ className = "h-28 w-auto" }: { className?: string }) => <Image src="/brand/logo.png" alt="إيجاد للوساطة العقارية" width={640} height={740} className={className} priority unoptimized />;

export function PageHead({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl">{title}</h1>
        {sub && <p className="text-muted">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}
export function Card({ title, action, children, className = "" }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card min-w-0 ${className}`}>
      {(title || action) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
type Tone = "olive" | "sand" | "alert" | "plain";
const TONES: Record<Tone, string> = { olive: "bg-olive-soft text-olive-deep", sand: "bg-warm text-ink border border-sand", alert: "bg-alert-soft text-alert", plain: "border border-muted/40 text-muted" };
export const Badge = ({ children, tone = "sand" }: { children: ReactNode; tone?: Tone }) => <span className={`inline-block rounded-md px-2 py-0.5 text-sm font-medium whitespace-nowrap ${TONES[tone]}`}>{children}</span>;
export const Num = ({ children }: { children: ReactNode }) => <bdi className="num">{children}</bdi>;
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-3 rounded-(--radius-card) bg-warm px-4 py-10 text-center">
      <Mark className="w-12 text-olive" />
      <p className="font-semibold">{title}</p>
      {children && <div className="max-w-md text-muted">{children}</div>}
    </div>
  );
}
export const Scroll = ({ children }: { children: ReactNode }) => <div className="-mx-1 overflow-x-auto px-1">{children}</div>;
export const Field = ({ label, hint, children, className = "" }: { label: string; hint?: string; children: ReactNode; className?: string }) => (
  <label className={`block min-w-0 ${className}`}>
    <span className="label">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-sm text-muted">{hint}</span>}
  </label>
);
export function Select({ options, empty, ...p }: React.ComponentProps<"select"> & { options: { value: string; label: string }[]; empty?: string }) {
  return (
    <select {...p} className={`field ${p.className ?? ""}`}>
      {empty != null && <option value="">{empty}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
export function Specs({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-6 sm:grid-cols-3">
      {rows.map(([k, v]) => (
        <div key={k} className="min-w-0 border-b border-sand py-2">
          <dt className="text-sm text-muted">{k}</dt>
          <dd className="font-medium break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
export const Back = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link href={href} className="link mb-3 inline-block text-sm">
    {children}
  </Link>
);
