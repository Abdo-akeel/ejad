import type { SqlEngine } from "./sqlite";

export type WasmName = "prisma" | "jpegDecode" | "jpegEncode" | "webpDecode" | "png" | "resize";

/**
 * كل ما يختلف بين Cloudflare وجهاز المطور يمر من هنا: القاعدة والملفات والمتصفح.
 * على Cloudflare يضعه cloudflare/worker.ts في globalThis قبل أول طلب، وغير ذلك يُنشئه node.ts.
 */
export interface Host {
  sql: SqlEngine;
  put(key: string, data: Uint8Array): Promise<void>;
  /** يرمي خطأ إن لم يوجد الملف */
  get(key: string): Promise<Uint8Array>;
  /** ملف من public */
  asset(path: string): Promise<Uint8Array>;
  pdf(html: string): Promise<Uint8Array>;
  wasm(name: WasmName): WebAssembly.Module;
}
declare global {
  var __ejadHost: Host | undefined;
}
