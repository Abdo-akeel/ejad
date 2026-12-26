import { execFileSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vitest";
import { host } from "@/server/runtime";

type Exec = (sql: string) => unknown[][];
/** الجداول والأعمدة والفهارس والمفاتيح الأجنبية، بلا ما نضيفه نحن من قيود ومشغّلات */
function shape(exec: Exec) {
  // وقت الإنشاء يُحفظ بالصيغة التي يكتبها التطبيق نفسه، فيصح الترتيب والمقارنة. الفرق مقصود
  const clock = "strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now')";
  const own = ["_migrations", "always_empty", "unbalanced_entries"];
  const tables = exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite%' ORDER BY name").map(([n]) => String(n)).filter((n) => !own.includes(n));
  return Object.fromEntries(
    tables.map((t) => [
      t,
      {
        columns: exec(`SELECT name, type, "notnull", replace(dflt_value, '${clock.replaceAll("'", "''")}', 'CURRENT_TIMESTAMP'), pk FROM pragma_table_info('${t}') ORDER BY name`),
        foreign: exec(`SELECT "from", "table", "to", on_update, on_delete FROM pragma_foreign_key_list('${t}') ORDER BY "from"`),
        indexes: exec(`SELECT l.name, l."unique", (SELECT group_concat(i.name) FROM pragma_index_info(l.name) i) FROM pragma_index_list('${t}') l WHERE l.origin = 'c' ORDER BY l.name`),
      },
    ]),
  );
}

test("prisma/migrations.ts يطابق schema.prisma", () => {
  const sql = execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "diff", "--from-empty", "--to-schema", "prisma/schema.prisma", "--script"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const wanted = new DatabaseSync(":memory:");
  wanted.exec(sql);
  const want = shape((q) => wanted.prepare(q).all().map((r) => Object.values(r)));
  expect(shape((q) => host().sql.exec(q, []).rows)).toEqual(want);
});
