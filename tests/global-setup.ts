import { rmSync } from "node:fs";

/** كل تشغيل يبدأ من ملف قاعدة جديد، فتُختبر ملفات الترقية أيضاً */
export default function setup() {
  rmSync("/tmp/ejad-test", { recursive: true, force: true });
}
