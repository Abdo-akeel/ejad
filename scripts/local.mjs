// تشغيل محلي بأمر واحد: قاعدة SQLite في ملف، وتأسيس، وبيانات تجريبية، وبناء، ثم فتح المتصفح.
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
if (process.versions.node.localeCompare("22.16", undefined, { numeric: true }) < 0) die(`يحتاج Node.js 22.16 أو أحدث، والموجود ${process.versions.node}. حمّله من nodejs.org`);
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
const cfg = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { key: secret(32), cron: secret(16), abdulrahman: `ejad-${secret(4)}`, haitham: `ejad-${secret(4)}` };
writeFileSync(file, JSON.stringify(cfg, null, 2), { mode: 0o600 });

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
  ...process.env, DATABASE_PATH: join(root, ".local/ejad.db"), APP_URL: site, APP_ENCRYPTION_KEY: cfg.key, CRON_SECRET: cfg.cron, CHROME_PATH: chrome ?? "", STORAGE_DIR: join(root, ".local/storage"),
  SEED_ABDULRAHMAN_EMAIL: "abdulrahman@ejad.local", SEED_ABDULRAHMAN_PASSWORD: cfg.abdulrahman, SEED_HAITHAM_EMAIL: "haitham@ejad.local", SEED_HAITHAM_PASSWORD: cfg.haitham,
};
const tsx = ["node_modules/tsx/dist/cli.mjs", "--conditions=react-server"];
const next = "node_modules/next/dist/bin/next";
const fresh = !existsSync(env.DATABASE_PATH);
const build = ".next/BUILD_ID";
const stale = !existsSync(build) || !existsSync("src/generated/prisma.wasm") || Math.max(...["src/app", "src/components", "src/lib", "src/server", "src/styles", "prisma", "public", "package-lock.json", "next.config.ts"].map(newest)) > statSync(build).mtimeMs;
if (stale) run("تجهيز عميل القاعدة", ["scripts/prisma-client.mjs"], env);
run("بيانات ليبيا وحسابا الشريكين", [...tsx, "prisma/seed.ts"], env);
if (!cfg.ready || fresh) {
  if (!process.argv.includes("--empty")) cfg.demo = run("بيانات تجريبية", [...tsx, "prisma/demo.ts"], env).trim();
  cfg.ready = true;
  writeFileSync(file, JSON.stringify(cfg, null, 2), { mode: 0o600 });
}
if (stale) run("بناء الموقع (دقيقة تقريباً)", [next, "build"], env);

const app = spawn(process.execPath, [next, "start", "-H", "127.0.0.1", "-p", String(port)], { env, stdio: ["ignore", "ignore", "inherit"] });
let closing = false;
const close = () => { if (closing) return; closing = true; app.kill(); process.exit(0); };
for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, close);
app.on("exit", (c) => { if (!closing) process.exit(c ?? 1); });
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
