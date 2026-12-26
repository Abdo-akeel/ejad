import { migrate, type SqlValue } from "./sqlite";
import type { Host, WasmName } from "./host";

const WASM: Record<WasmName, string> = {
  prisma: "src/generated/prisma.wasm",
  jpegDecode: "node_modules/@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm",
  jpegEncode: "node_modules/@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm",
  webpDecode: "node_modules/@jsquash/webp/codec/dec/webp_dec.wasm",
  png: "node_modules/@jsquash/png/codec/pkg/squoosh_png_bg.wasm",
  resize: "node_modules/@jsquash/resize/lib/resize/pkg/squoosh_resize_bg.wasm",
};

/** تشغيل بلا Cloudflare: ملف SQLite ومجلد للصور وChrome المثبت على الجهاز */
export function nodeHost(): Host {
  // getBuiltinModule بدل import حتى لا تدخل وحدات Node في حزمة Cloudflare
  const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
  const fs = process.getBuiltinModule("node:fs");
  const path = process.getBuiltinModule("node:path");
  const root = process.cwd();
  const file = path.resolve(root, process.env.DATABASE_PATH ?? ".local/ejad.db");
  const storage = path.resolve(root, process.env.STORAGE_DIR ?? ".local/storage");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file, { timeout: 10_000, enableForeignKeyConstraints: true });
  db.exec("PRAGMA journal_mode = WAL");

  const exec = (sql: string, args: SqlValue[]) => {
    if (!args.length && /;\s*\S/.test(sql)) return db.exec(sql), { columns: [], rows: [] };
    const st = db.prepare(sql);
    st.setReturnArrays(true);
    const columns = st.columns().map((c) => c.name);
    if (!columns.length) return st.run(...(args as string[])), { columns: [], rows: [] };
    return { columns, rows: st.all(...(args as string[])) as unknown as SqlValue[][] };
  };
  const end = (how: string) => async () => {
    if (db.isTransaction) db.exec(how);
  };
  migrate({ exec }, (fn) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      fn();
      db.exec("COMMIT");
    } catch (e) {
      if (db.isTransaction) db.exec("ROLLBACK");
      throw e;
    }
  });

  return {
    sql: { exec, begin: async () => (db.exec("BEGIN IMMEDIATE"), { commit: end("COMMIT"), rollback: end("ROLLBACK") }) },
    async put(key, data) {
      const f = path.join(storage, key);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, data);
    },
    get: async (key) => fs.readFileSync(path.join(storage, key)),
    asset: async (p) => fs.readFileSync(path.join(root, "public", p)),
    wasm: (name) => new WebAssembly.Module(fs.readFileSync(path.join(root, WASM[name]))),
    async pdf(html) {
      const executablePath = process.env.CHROME_PATH;
      if (!executablePath) throw new Error("CHROME_PATH غير مضبوط");
      // الاسم في متغير حتى لا تُضم المكتبة إلى حزمة Cloudflare، وحجمها محدود بـ 3 ميغابايت
      const { chrome } = { chrome: "puppeteer-core" };
      const { default: puppeteer }: typeof import("puppeteer-core") = await import(/* turbopackIgnore: true */ chrome);
      const browser = await puppeteer.launch({ executablePath, headless: true, args: ["--disable-dev-shm-usage", "--disable-gpu", ...(process.env.PDF_NO_SANDBOX === "1" ? ["--no-sandbox"] : [])] });
      try {
        const page = await browser.newPage();
        // الملف مكتفٍ بذاته: لا سكربتات ولا طلبات شبكة من داخل المستند
        await page.setJavaScriptEnabled(false);
        await page.setRequestInterception(true);
        page.on("request", (q) => (/^(data|about):/.test(q.url()) ? q.continue() : q.abort()));
        await page.setContent(html, { waitUntil: "load" });
        return await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
      } finally {
        await browser.close();
      }
    },
  };
}
