import "dotenv/config";
import { execSync } from "node:child_process";

/** الاختبارات تمسح الجداول، لذلك تعمل على قاعدة منفصلة ينتهي اسمها بـ _test فقط */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "";
  if (!/_test(\?|$)/.test(url)) throw new Error("اضبط TEST_DATABASE_URL على قاعدة ينتهي اسمها بـ _test");
  const env = { ...process.env, DATABASE_URL: url };
  if (!process.env.TEST_SKIP_MIGRATE) execSync("npx prisma migrate deploy", { env, stdio: "inherit" });
}
