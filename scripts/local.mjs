// تشغيل محلي بأمر واحد: قاعدة بيانات مضمّنة، وتأسيس، وبيانات تجريبية، وبناء، ثم فتح المتصفح.
// كل ما ينشئه داخل .local/ ولا يمس .env. للتجربة على جهازك فقط، لا للنشر.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
process.chdir(root);
const win = process.platform === "win32";
const die = (m) => (console.error(`\n${m}\n`), process.exit(1));
if (Number(process.versions.node.split(".")[0]) < 22) die(`يحتاج Node.js 22 أو أحدث، والموجود ${process.versions.node}. حمّله من nodejs.org`);
if (win && /[^\x20-\x7e]/.test(root)) die("انقل المجلد إلى مسار بحروف إنجليزية مثل C:\\ejad ثم أعد التشغيل.");

const run = (what, args, env = process.env) => {
  console.log(`• ${what}`);
  const r = spawnSync(process.execPath, args, { env, encoding: "utf8", maxBuffer: 1 << 26 });
  if (r.status !== 0) die(`${what}: فشلت الخطوة\n${r.stdout ?? ""}${r.stderr ?? ""}`);
  return r.stdout;
};
const newest = (p) => (statSync(p).isDirectory() ? Math.max(0, ...readdirSync(p).map((f) => newest(join(p, f)))) : statSync(p).mtimeMs);

const stamp = "node_modules/.package-lock.json";
if (!existsSync(stamp) || statSync(stamp).mtimeMs < statSync("package-lock.json").mtimeMs) {
  console.log("• تنزيل المكتبات (أول مرة فقط، يحتاج إنترنت)");
  if (spawnSync("npm ci --no-audit --no-fund", { shell: true, stdio: "inherit" }).status !== 0) die("تعذر تنزيل المكتبات. تحقق من الإنترنت وأعد التشغيل.");
}

const freePort = async (from) => {
  for (let p = from; p < from + 50; p++) if (await new Promise((ok) => { const s = createServer().once("error", () => ok(false)).listen(p, "127.0.0.1", () => s.close(() => ok(true))); })) return p;
  die(`لا منفذ متاح بدءاً من ${from}`);
};

mkdirSync(".local", { recursive: true });
const file = ".local/config.json";
const secret = (n) => randomBytes(n).toString("hex");
const cfg = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { db: secret(12), key: secret(32), cron: secret(16), abdulrahman: `ejad-${secret(4)}`, haitham: `ejad-${secret(4)}`, dbPort: 0 };

const { default: Postgres } = await import("embedded-postgres");
const { default: pg } = await import("pg");
const url = (name) => `postgresql://ejad:${cfg.db}@127.0.0.1:${cfg.dbPort}/${name}`;
const reachable = async () => {
  const c = new pg.Client({ connectionString: url("postgres"), connectionTimeoutMillis: 1500 });
  try { await c.connect(); return true; } catch { return false; } finally { await c.end().catch(() => {}); }
};
let database = null;
// تشغيل سابق أُغلق بلا إيقاف قد يترك القاعدة عاملة، فنستعملها كما هي
if (!cfg.dbPort || !(await reachable())) {
  console.log("• تشغيل قاعدة البيانات");
  cfg.dbPort = await freePort(cfg.dbPort || 54320);
  writeFileSync(file, JSON.stringify(cfg, null, 2), { mode: 0o600 });
  const log = [];
  database = new Postgres({ databaseDir: join(root, ".local/pg"), user: "ejad", password: cfg.db, port: cfg.dbPort, persistent: true, initdbFlags: ["--encoding=UTF8", "--locale=C"], onLog: (m) => log.push(m), onError: (m) => log.push(m) });
  try {
    if (!existsSync(".local/pg/PG_VERSION")) await database.initialise();
    await database.start();
  } catch (e) {
    die(`تعذر تشغيل قاعدة البيانات.\n${log.slice(-8).join("\n")}\n${e ?? ""}`);
  }
}
const stop = async (code) => { await database?.stop().catch(() => {}); process.exit(code); };
const admin = new pg.Client({ connectionString: url("postgres") });
await admin.connect();
if (!(await admin.query("select 1 from pg_database where datname = 'ejad'")).rowCount) await admin.query("create database ejad");
await admin.end();

// Edge موجود في كل Windows ويولّد PDF مثل Chrome
const under = (p) => ["PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"].filter((k) => process.env[k]).map((k) => join(process.env[k], p));
const chrome = [
  process.env.CHROME_PATH,
  ...(win ? [...under("Google/Chrome/Application/chrome.exe"), ...under("Microsoft/Edge/Application/msedge.exe")] : []),
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
].find((p) => p && existsSync(p));
if (!chrome) console.log("  تنبيه: لم أجد Chrome أو Edge. الموقع يعمل، لكن بلا ملفات PDF.");

const port = await freePort(3000);
const site = `http://localhost:${port}`;
const env = {
  ...process.env, DATABASE_URL: url("ejad"), APP_URL: site, APP_ENCRYPTION_KEY: cfg.key, CRON_SECRET: cfg.cron, CHROME_PATH: chrome ?? "", STORAGE_DIR: join(root, ".local/storage"),
  SEED_ABDULRAHMAN_EMAIL: "abdulrahman@ejad.local", SEED_ABDULRAHMAN_PASSWORD: cfg.abdulrahman, SEED_HAITHAM_EMAIL: "haitham@ejad.local", SEED_HAITHAM_PASSWORD: cfg.haitham,
};
const tsx = ["node_modules/tsx/dist/cli.mjs", "--conditions=react-server"];
const next = "node_modules/next/dist/bin/next";
try {
  const build = ".next/BUILD_ID";
  const stale = !existsSync(build) || !existsSync("src/generated/prisma") || Math.max(...["src/app", "src/components", "src/lib", "src/server", "src/styles", "prisma", "public", "package-lock.json", "next.config.ts"].map(newest)) > statSync(build).mtimeMs;
  if (stale) run("تجهيز عميل القاعدة", ["node_modules/prisma/build/index.js", "generate"], env);
  run("تحديث جداول القاعدة", ["node_modules/prisma/build/index.js", "migrate", "deploy"], env);
  run("بيانات ليبيا وحسابا الشريكين", [...tsx, "prisma/seed.ts"], env);
  if (!cfg.ready) {
    if (!process.argv.includes("--empty")) cfg.demo = run("بيانات تجريبية", [...tsx, "prisma/demo.ts"], env).trim();
    cfg.ready = true;
    writeFileSync(file, JSON.stringify(cfg, null, 2), { mode: 0o600 });
  }
  if (stale) run("بناء الموقع (دقيقة تقريباً)", [next, "build"], env);
} catch (e) {
  console.error(e);
  await stop(1);
}

const app = spawn(process.execPath, [next, "start", "-H", "127.0.0.1", "-p", String(port)], { env, stdio: ["ignore", "ignore", "inherit"] });
let closing = false;
const close = () => { if (closing) return; closing = true; app.kill(); void stop(0); };
for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, close);
app.on("exit", (c) => { if (!closing) { closing = true; void stop(c ?? 1); } });
for (let i = 0; i < 150 && !(await fetch(`${site}/login`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 200));

console.log(`
الموقع يعمل:  ${site}
دخول الإدارة: ${site}/login
  abdulrahman@ejad.local  |  ${cfg.abdulrahman}
  haitham@ejad.local      |  ${cfg.haitham}
${cfg.demo ? `\n${cfg.demo}\n` : ""}
للإيقاف اضغط Ctrl+C. بياناتك محفوظة في المجلد .local
`);
if (!process.argv.includes("--no-open")) spawn(...(win ? ["cmd", ["/c", "start", "", site]] : [process.platform === "darwin" ? "open" : "xdg-open", [site]]), { stdio: "ignore", detached: true }).on("error", () => {}).unref();
