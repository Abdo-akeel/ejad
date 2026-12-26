import "server-only";
import type { Host } from "./host";
import { nodeHost } from "./node";

/** يُطلب عند الاستعمال لا عند التحميل، حتى لا يحتاج البناء إلى قاعدة بيانات */
export const host = (): Host => (globalThis.__ejadHost ??= nodeHost());
