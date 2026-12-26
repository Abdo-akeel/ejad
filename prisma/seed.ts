import "dotenv/config";
import { seed } from "../src/server/seed";

await seed();
console.log("اكتمل التأسيس");
process.exit(0);
