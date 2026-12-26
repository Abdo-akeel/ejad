import path from "node:path";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve("src"), "server-only": path.resolve("tests/empty.ts") } },
  test: { globalSetup: "tests/global-setup.ts", setupFiles: "tests/setup.ts", exclude: [...configDefaults.exclude, "tests/http.test.ts", "tests/cf.test.ts"], fileParallelism: false, testTimeout: 60000, hookTimeout: 60000 },
});
