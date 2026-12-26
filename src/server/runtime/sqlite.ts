import { ColumnTypeEnum, DriverAdapterError, type ArgType, type ColumnType, type SqlDriverAdapter, type SqlDriverAdapterFactory, type SqlQuery, type SqlQueryable, type SqlResultSet, type Transaction } from "@prisma/driver-adapter-utils";
import { MIGRATIONS } from "../../../prisma/migrations";

export type SqlValue = string | number | null | Uint8Array | ArrayBuffer;
/** ما يحتاجه Prisma من محرك SQLite: كائن Cloudflare الدائم في الموقع الحي، وnode:sqlite في التطوير والاختبار */
export interface SqlEngine {
  exec(sql: string, args: SqlValue[]): { columns: string[]; rows: SqlValue[][] };
  /** يفتح معاملة، ولا يعود إلا بعد أن تصبح مفتوحة */
  begin(): Promise<{ commit(): Promise<void>; rollback(): Promise<void> }>;
}

const toArg = (v: unknown, t: ArgType): SqlValue => {
  if (v == null) return null;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "bigint") return Number(v);
  if (typeof v === "string" && ["int", "bigint", "float", "decimal"].includes(t.scalarType)) return Number(v);
  // صيغة واحدة لكل التواريخ، لأن SQLite يقارنها نصاً
  if (v instanceof Date || (typeof v === "string" && t.scalarType === "datetime")) return new Date(v).toISOString().replace("Z", "+00:00");
  return v as SqlValue;
};

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}\+00:00$/;
/** الأعداد العشرية محفوظة REAL: ‏15 رقماً معنوياً تُستعاد كما أُدخلت، ويسقط معها ضجيج الجمع مثل 0.30000000000000004 */
const clean = (v: SqlValue) => (typeof v === "number" && !Number.isInteger(v) ? Number(v.toPrecision(15)) : v);
function typeOf(rows: SqlValue[][], i: number): ColumnType {
  let type: ColumnType | undefined;
  for (const r of rows) {
    const v = r[i];
    if (v === null) continue;
    if (typeof v === "string") {
      if (!ISO.test(v)) return ColumnTypeEnum.Text;
      type = ColumnTypeEnum.DateTime;
    } else if (typeof v === "number") {
      if (!Number.isInteger(v)) return ColumnTypeEnum.Double;
      type = type === ColumnTypeEnum.Int64 || Math.abs(v) > 0x7fffffff ? ColumnTypeEnum.Int64 : ColumnTypeEnum.Int32;
    } else return ColumnTypeEnum.Bytes;
  }
  return type ?? ColumnTypeEnum.Int32;
}

function fail(e: unknown): never {
  if (!(e instanceof Error)) throw e;
  const message = e.message.replace(/: SQLITE_\w+(?: \(.*\))?$/, "").replace(/^Error: /, "");
  const base = { originalCode: "SQLITE", originalMessage: message };
  const cols = /(UNIQUE|NOT NULL) constraint failed: (.+)$/.exec(message);
  if (cols) {
    const fields = cols[2].split(", ").map((c) => c.split(".").pop()!);
    throw new DriverAdapterError({ ...base, kind: cols[1] === "UNIQUE" ? "UniqueConstraintViolation" : "NullConstraintViolation", constraint: { fields } });
  }
  if (/FOREIGN KEY constraint failed/.test(message)) throw new DriverAdapterError({ ...base, kind: "ForeignKeyConstraintViolation", constraint: { foreignKey: {} } });
  throw new DriverAdapterError({ ...base, kind: "sqlite", extendedCode: 1, message });
}

/** المعاملات بالدور: الاستعلام خارج المعاملة ينتظر انتهاءها، وإلا دخل فيها وأُلغي معها */
class Turn {
  last: Promise<void> = Promise.resolve();
  busy = 0;
  async take() {
    const before = this.last;
    let release!: () => void;
    this.last = new Promise((r) => (release = r));
    this.busy++;
    await before;
    return () => {
      this.busy--;
      release();
    };
  }
}

class Queryable implements SqlQueryable {
  readonly provider = "sqlite" as const;
  readonly adapterName = "ejad-sqlite";
  constructor(protected engine: SqlEngine, protected turn?: Turn) {}
  async queryRaw(q: SqlQuery): Promise<SqlResultSet> {
    while (this.turn?.busy) await this.turn.last;
    const r = this.run(q);
    return { columnNames: r.columns, columnTypes: r.columns.map((_, i) => typeOf(r.rows, i)), rows: r.rows.map((row) => row.map(clean)) };
  }
  async executeRaw(q: SqlQuery) {
    while (this.turn?.busy) await this.turn.last;
    this.run(q);
    return Number(this.engine.exec("SELECT changes()", []).rows[0][0]);
  }
  private run(q: SqlQuery) {
    try {
      return this.engine.exec(q.sql, q.args.map((a, i) => toArg(a, q.argTypes[i])));
    } catch (e) {
      fail(e);
    }
  }
}

class Tx extends Queryable implements Transaction {
  readonly options = { usePhantomQuery: true };
  constructor(engine: SqlEngine, private tx: Awaited<ReturnType<SqlEngine["begin"]>>, private release: () => void) {
    super(engine);
  }
  async commit() {
    try {
      // القاعدة ترفض الإتمام على كل حال، والفحص هنا ليعود سبب مفهوم
      if (this.engine.exec('SELECT 1 FROM "unbalanced_entries" LIMIT 1', []).rows.length) {
        await this.tx.rollback();
        fail(new Error("UNBALANCED_ENTRY"));
      }
      await this.tx.commit().catch(fail);
    } finally {
      this.release();
    }
  }
  async rollback() {
    try {
      await this.tx.rollback();
    } finally {
      this.release();
    }
  }
  async createSavepoint(): Promise<never> {
    throw new Error("المعاملات المتداخلة غير مدعومة");
  }
  rollbackToSavepoint = this.createSavepoint;
  releaseSavepoint = this.createSavepoint;
}

class Adapter extends Queryable implements SqlDriverAdapter {
  constructor(engine: SqlEngine) {
    super(engine, new Turn());
  }
  async startTransaction() {
    const release = await this.turn!.take();
    try {
      return new Tx(this.engine, await this.engine.begin(), release);
    } catch (e) {
      release();
      throw e;
    }
  }
  async executeScript(sql: string) {
    this.engine.exec(sql, []);
  }
  // حد Cloudflare للقيم في الاستعلام الواحد، وPrisma يقسّم القوائم الأطول
  getConnectionInfo = () => ({ maxBindValues: 100, supportsRelationJoins: false });
  async dispose() {}
}

export const adapterFactory = (engine: SqlEngine): SqlDriverAdapterFactory => ({ provider: "sqlite", adapterName: "ejad-sqlite", connect: async () => new Adapter(engine) });

/** يطبّق ما لم يُطبّق. كل ترقية مع تسجيلها في معاملة واحدة */
export function migrate(engine: Pick<SqlEngine, "exec">, atomically: (fn: () => void) => void) {
  engine.exec('CREATE TABLE IF NOT EXISTS "_migrations" ("id" TEXT NOT NULL PRIMARY KEY, "applied_at" TEXT NOT NULL)', []);
  const done = new Set(engine.exec('SELECT "id" FROM "_migrations"', []).rows.map((r) => r[0]));
  for (const m of MIGRATIONS) {
    if (done.has(m.id)) continue;
    atomically(() => {
      engine.exec(m.sql, []);
      engine.exec('INSERT INTO "_migrations" VALUES (?, ?)', [m.id, new Date().toISOString()]);
    });
  }
}
