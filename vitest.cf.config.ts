import base from "./vitest.config";

// الدورة الكاملة على محاكي Cloudflare بالحزمة نفسها التي تُنشر، لذلك يحتاج npm run cf:build قبله
export default { ...base, test: { ...base.test, globalSetup: [], setupFiles: [], exclude: [], include: ["tests/cf.test.ts"], testTimeout: 180000, hookTimeout: 90000 } };
