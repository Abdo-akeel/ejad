// الموقع كاملاً داخل كائن دائم واحد (Ejad) قاعدته SQLite مدمجة فيه، والملفات في كائنات Files.
// السبب: Worker العادي في الخطة المجانية محدود بـ 10 مللي ثانية معالجة، والكائن الدائم بـ 30 ثانية.
import { DurableObject } from "cloudflare:workers";
import jpegDecode from "../node_modules/@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm";
import jpegEncode from "../node_modules/@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm";
// @ts-expect-error ملف الأنواع المرفق يصف الدوال، وWrangler يعطي الوحدة نفسها
import png from "../node_modules/@jsquash/png/codec/pkg/squoosh_png_bg.wasm";
// @ts-expect-error كذلك
import resize from "../node_modules/@jsquash/resize/lib/resize/pkg/squoosh_resize_bg.wasm";
import webpDecode from "../node_modules/@jsquash/webp/codec/dec/webp_dec.wasm";
import prisma from "../src/generated/prisma.wasm";
import type { Host } from "../src/server/runtime/host";
import { migrate, type SqlValue } from "../src/server/runtime/sqlite";
import site from "../.open-next/worker.js";

interface Env {
  EJAD: DurableObjectNamespace<Ejad>;
  FILES: DurableObjectNamespace<Files>;
  ASSETS: Fetcher;
  BROWSER: { quickAction(action: "pdf", options: object): Promise<Response> };
  APP_URL: string;
  APP_ENCRYPTION_KEY?: string;
  CRON_SECRET?: string;
  SEED_ABDULRAHMAN_PASSWORD?: string;
  SEED_HAITHAM_PASSWORD?: string;
}
const wasm = { prisma, jpegDecode, jpegEncode, webpDecode, png, resize };
// أقرب مواقع Cloudflare إلى ليبيا المتاحة للتلميح
const NEAR = { locationHint: "weur" } as const;
const notReady = (why: string) => {
  console.error("الموقع غير جاهز:", why);
  return new Response("الموقع قيد التجهيز.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } });
};
const missing = (env: Env, keys: (keyof Env)[]) => keys.filter((k) => !env[k]).join(", ");

/** حد الكائن الواحد 1 غيغابايت، فتتوزع الملفات على 16 كائناً حسب أول خانة من معرّفها */
const shard = (env: Env, key: string) => env.FILES.get(env.FILES.idFromName(key.split("/")[1][0]), NEAR);
const PART = 1 << 20;

export class Files extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS files (key TEXT NOT NULL, part INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (key, part))");
  }
  put(key: string, data: Uint8Array) {
    this.ctx.storage.transactionSync(() => {
      this.ctx.storage.sql.exec("DELETE FROM files WHERE key = ?", key);
      for (let i = 0; i * PART < data.length; i++) this.ctx.storage.sql.exec("INSERT INTO files VALUES (?, ?, ?)", key, i, data.slice(i * PART, (i + 1) * PART));
    });
  }
  get(key: string) {
    const parts = this.ctx.storage.sql.exec<{ data: ArrayBuffer }>("SELECT data FROM files WHERE key = ? ORDER BY part", key).toArray();
    const out = new Uint8Array(parts.reduce((n, p) => n + p.data.byteLength, 0));
    let at = 0;
    for (const { data } of parts) {
      out.set(new Uint8Array(data), at);
      at += data.byteLength;
    }
    return parts.length ? out : null;
  }
}

export class Ejad extends DurableObject<Env> {
  private ready?: Promise<string | null>;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const exec: Host["sql"]["exec"] = (sql, args) => {
      const c = ctx.storage.sql.exec(sql, ...args);
      return { columns: c.columnNames, rows: [...c.raw()] as SqlValue[][] };
    };
    const begin: Host["sql"]["begin"] = () =>
      new Promise((started, failed) => {
        let end!: (keep: boolean) => void;
        const decided = new Promise<boolean>((r) => (end = r));
        const done = ctx.storage.transaction(async (txn) => {
          started({
            commit: () => (end(true), done),
            rollback: () => (end(false), done),
          });
          if (!(await decided)) txn.rollback();
        });
        // يكمل المعاملة ولو أغلق الزائر الصفحة في منتصفها، فلا تبقى معلّقة أمام غيره
        ctx.waitUntil(done.catch(failed));
      });
    migrate({ exec }, (fn) => ctx.storage.transactionSync(fn));
    // النسخة السابقة من الكائن قد تكون تركت عميل قاعدة مربوطاً بتخزينها
    Object.assign(globalThis, {
      ejadDb: undefined,
      __ejadHost: {
        sql: { exec, begin },
        put: async (key, data) => void (await shard(env, key).put(key, data)),
        async get(key) {
          const data = await shard(env, key).get(key);
          if (!data) throw new Error(`ملف غير موجود: ${key}`);
          return data;
        },
        async asset(path) {
          const r = await env.ASSETS.fetch(`https://assets.local/${path}`);
          if (!r.ok) throw new Error(`ملف غير موجود: ${path}`);
          return new Uint8Array(await r.arrayBuffer());
        },
        async pdf(html) {
          // الملف مكتفٍ بذاته: لا سكربتات ولا طلبات شبكة من داخل المستند
          const r = await env.BROWSER.quickAction("pdf", { html, gotoOptions: { waitUntil: "load" }, setJavaScriptEnabled: false, allowRequestPattern: ["/^(data|about):/"], pdfOptions: { format: "a4", printBackground: true, preferCSSPageSize: true } });
          if (!r.ok) throw new Error(`browser ${r.status}: ${(await r.text()).slice(0, 300)}`);
          return new Uint8Array(await r.arrayBuffer());
        },
        wasm: (name) => wasm[name],
      } satisfies Host,
    });
  }

  /** أول تشغيل: المدن والحسابات والشريكان. يعيد سبب التعذر إن وُجد */
  private async setup() {
    const { sql } = this.ctx.storage;
    if (sql.exec("SELECT 1 FROM partners").toArray().length >= 2) return null;
    const lack = missing(this.env, ["SEED_ABDULRAHMAN_PASSWORD", "SEED_HAITHAM_PASSWORD"]);
    if (lack) return lack;
    const r = await site.fetch(new Request(`${this.env.APP_URL}/api/cron/setup`, { method: "POST", headers: { authorization: `Bearer ${this.env.CRON_SECRET}` } }), this.env, this.ctx);
    return r.ok ? null : `setup ${r.status}`;
  }

  async fetch(request: Request) {
    const why = await (this.ready ??= this.setup());
    if (why) {
      this.ready = undefined;
      return notReady(why);
    }
    return site.fetch(request, this.env, this.ctx);
  }
}

const app = (env: Env) => env.EJAD.get(env.EJAD.idFromName("main"), NEAR);

export default {
  async fetch(request, env) {
    const lack = missing(env, ["APP_ENCRYPTION_KEY", "CRON_SECRET"]);
    if (lack) return notReady(lack);
    const url = new URL(request.url);
    const local = url.hostname === "localhost";
    if (url.protocol === "http:" && !local) return Response.redirect(request.url.replace("http:", "https:"), 301);
    const headers = new Headers(request.headers);
    // استبدال لا إضافة: حد المحاولات يعتمد على هذه القيمة، والزائر يستطيع تزوير ما يرسله هو
    headers.set("x-forwarded-for", request.headers.get("cf-connecting-ip") ?? "unknown");
    headers.delete("x-real-ip");
    headers.set("x-forwarded-proto", local ? "http" : "https");
    headers.set("x-forwarded-host", url.host);
    return app(env).fetch(new Request(request, { headers, redirect: "manual" }));
  },
  async scheduled(_event, env) {
    if (missing(env, ["APP_ENCRYPTION_KEY", "CRON_SECRET"])) return;
    const res = await app(env).fetch(`${env.APP_URL}/api/cron/sla`, { headers: { authorization: `Bearer ${env.CRON_SECRET}` } });
    // قبل ضبط كلمتي المرور يعود 503، وهذا ليس خطأ
    if (!res.ok && res.status !== 503) throw new Error(`sla ${res.status}`);
  },
} satisfies ExportedHandler<Env>;
