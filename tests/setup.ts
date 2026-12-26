import "dotenv/config";

// ملف مستقل عن بيانات التطوير: الاختبارات تمسح كل ما فيه
process.env.DATABASE_PATH = "/tmp/ejad-test/ejad.db";
process.env.APP_ENCRYPTION_KEY = "ab".repeat(32);
process.env.STORAGE_DIR = "/tmp/ejad-test/storage";
delete process.env.WHATSAPP_TOKEN;
