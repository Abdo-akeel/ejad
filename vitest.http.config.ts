import base from "./vitest.config";

// يشغّل البناء الجاهز (.next) على قاعدة الاختبار، لذلك يحتاج npm run build قبله
export default { ...base, test: { ...base.test, exclude: [], include: ["tests/http.test.ts"] } };
