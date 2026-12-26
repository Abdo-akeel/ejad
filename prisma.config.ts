import { defineConfig } from "prisma/config";

// الترقيات في prisma/migrations.ts وتُنفَّذ عند بدء التشغيل. الرابط شكلي يطلبه Prisma، ولا يُفتح
export default defineConfig({ schema: "prisma/schema.prisma", datasource: { url: "file:unused.db" } });
