// بدء التشغيل داخل الحاوية: يجهّز القاعدة عند الحاجة فقط، ثم يشغّل الموقع.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import pg from "pg";

const env = process.env;
env.APP_URL ||= env.RENDER_EXTERNAL_URL;
// منصات الاستضافة تولّد مفاتيح عشوائية بصيغ مختلفة، والتطبيق يريد 64 خانة hex
if (env.APP_ENCRYPTION_KEY && !/^[0-9a-f]{64}$/i.test(env.APP_ENCRYPTION_KEY)) env.APP_ENCRYPTION_KEY = createHash("sha256").update(env.APP_ENCRYPTION_KEY).digest("hex");
for (const k of ["DATABASE_URL", "APP_URL", "APP_ENCRYPTION_KEY"]) if (!env[k]) throw new Error(`${k} غير مضبوط`);

const count = async (sql) => {
  const c = new pg.Client({ connectionString: env.DATABASE_URL });
  await c.connect();
  try {
    return Number((await c.query(sql)).rows[0].n);
  } catch (e) {
    if (e.code === "42P01") return 0; // الجدول لم يُنشأ بعد
    throw e;
  } finally {
    await c.end();
  }
};
const tsx = ["node_modules/tsx/dist/cli.mjs", "--conditions=react-server"];
const run = (args) => {
  if (spawnSync(process.execPath, args, { stdio: "inherit" }).status !== 0) process.exit(1);
};

// الخادم المجاني بطيء وينام عند الخمول، فلا نعيد التجهيز في كل استيقاظ
const wanted = readdirSync("prisma/migrations", { withFileTypes: true }).filter((d) => d.isDirectory()).length;
if ((await count(`select count(*) n from "_prisma_migrations" where finished_at is not null and rolled_back_at is null`)) < wanted) run(["node_modules/prisma/build/index.js", "migrate", "deploy"]);
if ((await count(`select count(*) n from "partners"`)) < 2) run([...tsx, "prisma/seed.ts"]);

const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "0.0.0.0", "-p", env.PORT || "3000"], { stdio: "inherit" });
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => app.kill(s));
app.on("exit", (c) => process.exit(c ?? 0));

if (env.DEMO === "1" && !(await count(`select (select count(*) from "properties") + (select count(*) from "buyer_requests") n`))) spawn(process.execPath, [...tsx, "prisma/demo.ts"], { stdio: "inherit" });
