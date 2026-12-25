"use client";
import { AnimatePresence, motion, MotionConfig, useReducedMotion } from "framer-motion";
import { Menu, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

const ease = [0.22, 0.61, 0.36, 1] as const;

/** الحركة المميزة لإيجاد: زوايا الشعار الأربع تنغلق حول المحتوى، كتحديد موقع العقار */
export function Frame({ children, className = "", inset = 14 }: { children: ReactNode; className?: string; inset?: number }) {
  const still = useReducedMotion();
  const corners = [
    ["top-0 right-0 border-t-[10px] border-r-[10px] rounded-tr-2xl", 1, -1],
    ["top-0 left-0 border-t-[10px] border-l-[10px] rounded-tl-2xl", -1, -1],
    ["bottom-0 right-0 border-b-[10px] border-r-[10px] rounded-br-2xl", 1, 1],
    ["bottom-0 left-0 border-b-[10px] border-l-[10px] rounded-bl-2xl", -1, 1],
  ] as const;
  return (
    <div className={`relative ${className}`} style={{ padding: inset + 10 }}>
      {corners.map(([c, x, y]) => (
        <motion.span key={c} aria-hidden className={`absolute h-1/4 w-1/4 border-olive ${c}`} initial={still ? false : { x: x * 22, y: y * 22, opacity: 0 }} animate={{ x: 0, y: 0, opacity: 1 }} transition={{ duration: 0.9, ease }} />
      ))}
      {children}
    </div>
  );
}

export function Step({ id, children }: { id: string | number; children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={id} initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }} transition={{ duration: 0.25, ease }}>
          {children}
        </motion.div>
      </AnimatePresence>
    </MotionConfig>
  );
}

/** لوح جانبي مبني على dialog الأصلي: حصر التركيز وإغلاق Esc من المتصفح */
export function Drawer({ trigger, title, children, className = "btn btn-ghost btn-sm" }: { trigger: ReactNode; title: string; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const id = useId();
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    const d = ref.current;
    if (open && !d?.open) d?.showModal();
    if (!open && d?.open) d.close();
  }, [open]);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {trigger}
      </button>
      <dialog ref={ref} aria-labelledby={id} onClose={() => setOpen(false)} onClick={(e) => e.target === ref.current && setOpen(false)} className="fixed inset-y-0 right-auto left-0 m-0 h-dvh max-h-none w-full max-w-md bg-transparent p-0 backdrop:bg-ink/45">
        {open && (
          <MotionConfig reducedMotion="user">
            <motion.div initial={{ x: -48, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ duration: 0.3, ease }} className="flex h-full flex-col bg-white text-ink">
              <div className="flex items-center justify-between border-b border-sand px-5 py-3">
                <h2 id={id} className="text-lg">
                  {title}
                </h2>
                <button type="button" onClick={() => setOpen(false)} className="grid size-11 place-items-center rounded-lg hover:bg-warm" aria-label="إغلاق">
                  <X size={20} />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-5">{children}</div>
            </motion.div>
          </MotionConfig>
        )}
      </dialog>
    </>
  );
}
export const MenuDrawer = ({ children }: { children: ReactNode }) => (
  <Drawer trigger={<><Menu size={20} /><span>القائمة</span></>} title="القائمة" className="btn btn-ghost btn-sm lg:hidden">
    {children}
  </Drawer>
);
