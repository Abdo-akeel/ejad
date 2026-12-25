import "server-only";
import { unstable_rethrow } from "next/navigation";
import { UserError } from "./db";

/** يحوّل الأخطاء المتوقعة إلى رسالة، ويسجل غير المتوقعة دون كشف تفاصيلها */
export async function guard<T extends { ok: boolean }>(fn: () => Promise<T>): Promise<T | { ok: false; error: string }> {
  try {
    return await fn();
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof UserError) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: "حدث خطأ غير متوقع ولم يُحفظ شيء. حاول مرة أخرى." };
  }
}
export const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
