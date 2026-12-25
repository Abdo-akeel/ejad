import "dotenv/config";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.APP_ENCRYPTION_KEY = "ab".repeat(32);
process.env.STORAGE_DIR = "/tmp/ejad-test-storage";
delete process.env.WHATSAPP_TOKEN;
